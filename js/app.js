/**
 * app.js
 * Controlador principal del Wizard experimental de la Tarea de Selección de Wason (UNED).
 * Implementa el flujo unidireccional (sin retroceso), medición de tiempo de reacción (ms),
 * tarjetas 3D interactivas, entrevista dirigida y cierre pedagógico.
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  /**
   * Estado de la sesión experimental actual.
   */
  const state = {
    currentView: "setup",
    session: null,
    currentBlockIndex: 0,
    currentConditionId: null,
    currentCardsOrder: [], // Array de definiciones de las 4 tarjetas en el orden presentado
    selectedRoles: new Set(),
    selectionStartMs: 0,
    currentReactionTimeMs: 0,
    exampleFlippedOnce: false,
    feedbackFlipTimers: []
  };

  /* =========================================================================
     Utilidades de DOM y renderizado de tarjetas
     ========================================================================= */

  function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function generateUuid() {
    return "wason-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  }

  /**
   * Construye el HTML interior de una cara de tarjeta (abstracta o facilitadora).
   * @param {{ label: string, icon?: string, type: string }} faceData
   * @returns {string}
   */
  function buildCardFaceInnerHtml(faceData) {
    if (faceData.type === "abstract") {
      return `<div class="card-symbol-abstract">${escapeHtml(faceData.label)}</div>`;
    }
    const svgHtml = faceData.icon ? WasonApp.getSvg(faceData.icon) : "";
    return `
      <div class="card-facilitative-content">
        <div class="card-svg-wrap">${svgHtml}</div>
        <div class="card-label-facilitative">${escapeHtml(faceData.label)}</div>
      </div>
    `;
  }

  /**
   * Crea un elemento DOM de tarjeta Wason con soporte para volteo 3D o selección.
   * @param {Object} opts
   * @returns {HTMLButtonElement}
   */
  function createWasonCardElement(opts) {
    const {
      front,
      back,
      interactiveMode, // "flip" | "select" | "static"
      isSelected = false,
      ariaLabel = "",
      frontTag = "",
      backTag = "Reverso",
      showFlipCue = false
    } = opts;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wason-card";
    if (interactiveMode === "static") {
      btn.classList.add("is-static");
      btn.disabled = true;
    }
    if (isSelected) {
      btn.classList.add("is-selected");
    }
    if (ariaLabel) {
      btn.setAttribute("aria-label", ariaLabel);
    }
    if (interactiveMode === "select") {
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    }

    const flipCueHtml = showFlipCue
      ? `<span class="card-flip-cue">${WasonApp.getSvg("flipCue")} Voltear</span>`
      : "";

    btn.innerHTML = `
      <div class="wason-card-face wason-card-front">
        ${frontTag ? `<span class="card-face-tag">${escapeHtml(frontTag)}</span>` : ""}
        <span class="card-select-badge">Seleccionada</span>
        ${buildCardFaceInnerHtml(front)}
        ${flipCueHtml}
      </div>
      <div class="wason-card-face wason-card-back">
        <span class="card-face-tag">${escapeHtml(backTag)}</span>
        ${back ? buildCardFaceInnerHtml(back) : ""}
        ${flipCueHtml}
      </div>
    `;

    return btn;
  }

  /* =========================================================================
     Modal de confirmación reutilizable
     ========================================================================= */

  let activeConfirmCallback = null;

  function openConfirmModal(options) {
    const modal = document.getElementById("confirm-modal");
    const titleEl = document.getElementById("confirm-modal-title");
    const msgEl = document.getElementById("confirm-modal-message");
    const acceptBtn = document.getElementById("btn-confirm-accept");

    titleEl.textContent = options.title || "Confirmar acción";
    msgEl.textContent = options.message || "";
    acceptBtn.textContent = options.acceptLabel || "Confirmar";
    acceptBtn.className = options.isDanger ? "btn btn-danger btn-sm" : "btn btn-primary btn-sm";

    activeConfirmCallback = options.onAccept || null;
    modal.classList.remove("hidden");
  }

  function closeConfirmModal() {
    const modal = document.getElementById("confirm-modal");
    modal.classList.add("hidden");
    activeConfirmCallback = null;
  }

  function initConfirmModal() {
    const cancelBtn = document.getElementById("btn-confirm-cancel");
    const acceptBtn = document.getElementById("btn-confirm-accept");
    const modal = document.getElementById("confirm-modal");

    cancelBtn.addEventListener("click", closeConfirmModal);
    acceptBtn.addEventListener("click", function () {
      const cb = activeConfirmCallback;
      closeConfirmModal();
      if (typeof cb === "function") cb();
    });
    modal.addEventListener("click", function (ev) {
      if (ev.target === modal) closeConfirmModal();
    });
  }

  /* =========================================================================
     Modal de Regla Condicional (obligatorio pulsar Aceptar antes de elegir)
     ========================================================================= */

  let activeRuleAcceptCallback = null;

  function openRuleModal(ruleText, onAccept) {
    const modal = document.getElementById("rule-modal");
    const quoteEl = document.getElementById("rule-modal-quote");
    const acceptBtn = document.getElementById("btn-rule-modal-accept");
    if (!modal || !quoteEl || !acceptBtn) {
      if (typeof onAccept === "function") onAccept();
      return;
    }

    quoteEl.textContent = `«${ruleText}»`;
    activeRuleAcceptCallback = onAccept || null;
    modal.classList.remove("hidden");
    acceptBtn.focus();
  }

  function closeRuleModal() {
    const modal = document.getElementById("rule-modal");
    if (modal) modal.classList.add("hidden");
    const cb = activeRuleAcceptCallback;
    activeRuleAcceptCallback = null;
    if (typeof cb === "function") cb();
  }

  function initRuleModal() {
    const acceptBtn = document.getElementById("btn-rule-modal-accept");
    if (acceptBtn) {
      acceptBtn.addEventListener("click", closeRuleModal);
    }
  }

  /* =========================================================================
     Navegación unidireccional entre vistas y barra de progreso
     ========================================================================= */

  const STEP_ORDER = ["familiarization", "selection", "justification", "feedback"];
  const STEP_LABELS = {
    familiarization: "Fase de familiarización",
    selection: "Selección de tarjetas",
    justification: "Justificación (entrevista)",
    feedback: "Comprobación pedagógica"
  };

  function showView(viewKey) {
    state.currentView = viewKey;
    document.querySelectorAll(".view-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === "view-" + viewKey);
    });

    const progressNav = document.getElementById("wizard-progress");
    const badgeEl = document.getElementById("header-participant-badge");

    if (viewKey === "setup" || viewKey === "complete") {
      progressNav.classList.add("hidden");
    } else {
      progressNav.classList.remove("hidden");
      updateProgressBar(viewKey);
    }

    if (state.session && viewKey !== "setup") {
      badgeEl.textContent = `Participante: ${state.session.participantId}`;
      badgeEl.classList.remove("hidden");
    } else {
      badgeEl.classList.add("hidden");
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateProgressBar(activeStep) {
    const totalBlocks = state.session ? state.session.blockSequence.length : 1;
    const blockNum = state.currentBlockIndex + 1;
    const cond = WasonApp.CONDITIONS[state.currentConditionId];

    const blockLabel = document.getElementById("progress-block-label");
    const stepLabel = document.getElementById("progress-step-label");
    blockLabel.textContent = `Bloque ${blockNum} de ${totalBlocks} · ${cond ? cond.shortName : ""}`;
    stepLabel.textContent = STEP_LABELS[activeStep] || "";

    const activeIdx = STEP_ORDER.indexOf(activeStep);
    document.querySelectorAll("#progress-steps-list li").forEach((li) => {
      const step = li.getAttribute("data-step");
      const idx = STEP_ORDER.indexOf(step);
      li.classList.remove("is-active", "is-done");
      if (idx < activeIdx) {
        li.classList.add("is-done");
      } else if (idx === activeIdx) {
        li.classList.add("is-active");
      }
    });
  }

  /* =========================================================================
     FASE 1: CONFIGURACIÓN Y REGISTRO SOCIODEMOGRÁFICO
     ========================================================================= */

  function setSetupExportStatus(message, type) {
    const box = document.getElementById("setup-export-status");
    if (!box) return;
    if (!message) {
      box.className = "inline-notice hidden";
      box.textContent = "";
      return;
    }
    box.className = "inline-notice" + (type ? " is-" + type : "");
    box.textContent = message;
  }

  function refreshSetupSavedDataBanner() {
    const banner = document.getElementById("setup-saved-data-banner");
    const countEl = document.getElementById("setup-saved-data-count");
    if (!banner || !countEl) return;

    const records = WasonApp.Storage.getRecords();
    if (records.length > 0) {
      countEl.textContent =
        records.length === 1
          ? "Hay 1 resultado guardado en este dispositivo. Puedes crear y descargar el Excel ahora mismo; recuerda enviárselo por WhatsApp o correo a la persona que te pasó este enlace."
          : `Hay ${records.length} resultados guardados en este dispositivo. Puedes crear y descargar el Excel unificado ahora mismo; recuerda enviárselo por WhatsApp o correo a la persona que te pasó este enlace.`;
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
      setSetupExportStatus("", "");
    }
  }

  function refreshSetupDefaults() {
    const idInput = document.getElementById("input-participant-id");
    if (idInput) {
      idInput.value = WasonApp.Storage.getNextParticipantId();
    }
    refreshSetupSavedDataBanner();
  }

  function resolveBlockSequence(designMode) {
    switch (designMode) {
      case "auto_counterbalanced": {
        const next = WasonApp.Storage.peekNextCounterbalancedOrder();
        WasonApp.Storage.advanceCounterbalanceIndex();
        return {
          sequence: next.sequence,
          designLabel: `Automático (Contrabalanceado → Orden ${next.orderCode})`
        };
      }
      case "intra_A":
        return {
          sequence: ["abstract", "facilitative"],
          designLabel: WasonApp.DESIGN_LABELS.intra_A
        };
      case "intra_B":
        return {
          sequence: ["facilitative", "abstract"],
          designLabel: WasonApp.DESIGN_LABELS.intra_B
        };
      case "inter_abstract":
        return {
          sequence: ["abstract"],
          designLabel: WasonApp.DESIGN_LABELS.inter_abstract
        };
      case "inter_facilitative":
        return {
          sequence: ["facilitative"],
          designLabel: WasonApp.DESIGN_LABELS.inter_facilitative
        };
      default:
        return {
          sequence: ["abstract", "facilitative"],
          designLabel: WasonApp.DESIGN_LABELS.intra_A
        };
    }
  }

  function handleSetupSubmit(ev) {
    ev.preventDefault();
    const errorBox = document.getElementById("setup-error");
    errorBox.classList.add("hidden");

    const participantId = document.getElementById("input-participant-id").value.trim();
    const ageRaw = document.getElementById("input-age").value.trim();
    const age = parseInt(ageRaw, 10);
    const sex = document.getElementById("input-sex").value;
    const education = document.getElementById("input-education").value;
    const designMode = "auto_counterbalanced";
    const cardOrderMode = "fixed";

    // Validación rigurosa de campos obligatorios
    const errors = [];
    if (!participantId) errors.push("Introduzca un Código / ID de participante.");
    if (!ageRaw || Number.isNaN(age) || age < 6 || age > 120) {
      errors.push("Introduzca una edad válida (entre 6 y 120 años).");
    }
    if (!sex) errors.push("Seleccione el sexo del participante.");
    if (!education) errors.push("Seleccione el nivel educativo.");

    if (errors.length > 0) {
      errorBox.textContent = errors.join(" ");
      errorBox.classList.remove("hidden");
      return;
    }

    const resolved = resolveBlockSequence(designMode);

    state.session = {
      sessionUuid: generateUuid(),
      participantId: participantId,
      createdAt: new Date().toISOString(),
      demographics: { age, sex, education },
      designMode: designMode,
      designLabel: resolved.designLabel,
      blockSequence: resolved.sequence,
      cardOrderMode: cardOrderMode,
      blocks: {}
    };

    state.currentBlockIndex = 0;
    startCurrentBlock();
  }

  function startCurrentBlock() {
    state.currentConditionId = state.session.blockSequence[state.currentBlockIndex];
    enterFamiliarizationPhase();
  }

  /* =========================================================================
     FASE 2: FAMILIARIZACIÓN (TARJETA DE EJEMPLO 3D)
     ========================================================================= */

  function enterFamiliarizationPhase() {
    const cond = WasonApp.CONDITIONS[state.currentConditionId];
    const isOptionalTutorial = state.currentBlockIndex > 0;
    state.exampleFlippedOnce = false;

    document.getElementById("fam-eyebrow").textContent = isOptionalTutorial
      ? `Fase de Familiarización (Opcional) · ${cond.name}`
      : `Fase de Familiarización · ${cond.name}`;
    document.getElementById("fam-instruction").textContent = cond.example.instruction;

    const btnContinue = document.getElementById("btn-continue-to-test");
    const statusEl = document.getElementById("fam-flip-status");
    btnContinue.disabled = !isOptionalTutorial;
    statusEl.textContent = isOptionalTutorial
      ? "Opcional: puede voltear la tarjeta de ejemplo para ver ambas caras de este bloque o continuar directamente a la prueba."
      : "Haga clic sobre la tarjeta de ejemplo para voltearla y observar ambas caras.";
    statusEl.classList.toggle("is-ready", isOptionalTutorial);

    const mount = document.getElementById("example-card-mount");
    mount.innerHTML = "";

    const scene = document.createElement("div");
    scene.className = "wason-card-scene";

    const cardEl = createWasonCardElement({
      front: cond.example.front,
      back: cond.example.back,
      interactiveMode: "flip",
      ariaLabel: `Tarjeta de ejemplo: ${cond.example.front.label}. Pulse para voltear.`,
      frontTag: cond.example.front.faceTag || "Anverso",
      backTag: cond.example.back.faceTag || "Reverso",
      showFlipCue: true
    });

    cardEl.addEventListener("click", function () {
      cardEl.classList.toggle("is-flipped");
      if (!state.exampleFlippedOnce) {
        state.exampleFlippedOnce = true;
        btnContinue.disabled = false;
        statusEl.textContent = "¡Correcto! Ha comprobado ambas caras. Ya puede continuar a la prueba.";
        statusEl.classList.add("is-ready");
      }
    });

    scene.appendChild(cardEl);
    mount.appendChild(scene);

    showView("familiarization");
  }

  /* =========================================================================
     FASE 3: SELECCIÓN EXPERIMENTAL DE TARJETAS
     ========================================================================= */

  const MAX_SELECTED_CARDS = 2;

  function enterSelectionPhase() {
    const cond = WasonApp.CONDITIONS[state.currentConditionId];
    state.selectedRoles = new Set();

    // Determinar orden de presentación (fijo o aleatorizado)
    state.currentCardsOrder =
      state.session.cardOrderMode === "random"
        ? WasonApp.shuffleArray(cond.cards)
        : cond.cards.slice();

    document.getElementById("sel-rule-text").textContent = `«${cond.rule}»`;

    const grid = document.getElementById("selection-cards-grid");
    grid.innerHTML = "";

    state.currentCardsOrder.forEach((cardDef) => {
      const slot = document.createElement("div");
      slot.className = "wason-card-slot";

      const scene = document.createElement("div");
      scene.className = "wason-card-scene";

      // REGLA CRÍTICA: En esta fase la tarjeta NO se voltea; solo se selecciona/deselecciona (máximo 2)
      const cardEl = createWasonCardElement({
        front: cardDef.front,
        back: null,
        interactiveMode: "select",
        isSelected: false,
        ariaLabel: `Tarjeta ${cardDef.front.label}. Pulse para seleccionar o deseleccionar.`
      });
      cardEl.setAttribute("data-role", cardDef.role);

      cardEl.addEventListener("click", function () {
        if (state.selectedRoles.has(cardDef.role)) {
          state.selectedRoles.delete(cardDef.role);
          cardEl.classList.remove("is-selected");
          cardEl.setAttribute("aria-pressed", "false");
        } else if (state.selectedRoles.size < MAX_SELECTED_CARDS) {
          state.selectedRoles.add(cardDef.role);
          cardEl.classList.add("is-selected");
          cardEl.setAttribute("aria-pressed", "true");
        }
        updateSelectionCounter();
      });

      scene.appendChild(cardEl);
      slot.appendChild(scene);
      grid.appendChild(slot);
    });

    updateSelectionCounter();
    showView("selection");

    // Registrar marca temporal inicial y reiniciarla al pulsar Aceptar en el modal de la regla
    state.selectionStartMs = performance.now();
    openRuleModal(cond.rule, function () {
      state.selectionStartMs = performance.now();
    });
  }

  function updateSelectionCounter() {
    const count = state.selectedRoles.size;
    const counterEl = document.getElementById("selection-counter");
    const btnConfirm = document.getElementById("btn-confirm-selection");

    if (count === 0) {
      counterEl.textContent = `0 de ${MAX_SELECTED_CARDS} tarjetas seleccionadas (elige 2 tarjetas para continuar)`;
    } else if (count === 1) {
      counterEl.textContent = `1 de ${MAX_SELECTED_CARDS} tarjetas seleccionadas (elige 1 tarjeta más)`;
    } else {
      counterEl.textContent = `${count} de ${MAX_SELECTED_CARDS} tarjetas seleccionadas — listo para confirmar (desmarca una si quieres cambiar)`;
    }

    if (btnConfirm) {
      btnConfirm.disabled = count < MAX_SELECTED_CARDS;
    }

    const limitReached = count >= MAX_SELECTED_CARDS;
    document.querySelectorAll("#selection-cards-grid .wason-card").forEach((el) => {
      const role = el.getAttribute("data-role");
      const isSelected = state.selectedRoles.has(role);
      const shouldDisable = limitReached && !isSelected;
      el.classList.toggle("is-limit-disabled", shouldDisable);
      el.disabled = shouldDisable;
    });
  }

  function handleConfirmSelection() {
    if (state.selectedRoles.size < MAX_SELECTED_CARDS) {
      return;
    }

    const rtMs = Math.max(0, Math.round(performance.now() - state.selectionStartMs));
    state.currentReactionTimeMs = rtMs;
    enterJustificationPhase();
  }

  /* =========================================================================
     FASE 4: JUSTIFICACIÓN (ENTREVISTA DIRIGIDA)
     ========================================================================= */

  function enterJustificationPhase() {
    const cond = WasonApp.CONDITIONS[state.currentConditionId];
    document.getElementById("just-rule-text").textContent = `«${cond.rule}»`;

    const errorBox = document.getElementById("justification-error");
    errorBox.classList.add("hidden");

    // 1. Mini tarjetas estáticas visibles con su estado (Seleccionada / Descartada)
    const summaryGrid = document.getElementById("justification-cards-summary");
    summaryGrid.innerHTML = "";

    // 2. Cuatro campos de texto (uno por tarjeta en el orden presentado)
    const fieldsGrid = document.getElementById("justification-fields");
    fieldsGrid.innerHTML = "";

    state.currentCardsOrder.forEach((cardDef) => {
      const isSelected = state.selectedRoles.has(cardDef.role);

      // Mini tarjeta
      const slot = document.createElement("div");
      slot.className = "wason-card-slot";

      const scene = document.createElement("div");
      scene.className = "wason-card-scene";

      const cardEl = createWasonCardElement({
        front: cardDef.front,
        back: null,
        interactiveMode: "static",
        isSelected: isSelected,
        ariaLabel: `Tarjeta ${cardDef.front.label}, ${isSelected ? "seleccionada" : "descartada"}`
      });

      const pill = document.createElement("span");
      pill.className = "card-status-pill " + (isSelected ? "selected" : "discarded");
      pill.textContent = isSelected ? "Seleccionada" : "Descartada";

      scene.appendChild(cardEl);
      slot.appendChild(scene);
      slot.appendChild(pill);
      summaryGrid.appendChild(slot);

      // Campo de texto de justificación
      const fieldBox = document.createElement("div");
      fieldBox.className = "justification-item " + (isSelected ? "was-selected" : "was-discarded");

      const promptAction = isSelected
        ? "¿Por qué decidió levantar esta tarjeta y qué esperaría encontrar detrás?"
        : "¿Por qué decidió NO levantar esta tarjeta en función de lo que podría haber detrás?";
      const reqMark = isSelected ? ' <span class="req">*</span>' : "";
      const reqAttr = isSelected ? "required" : "";
      const suffix = isSelected ? " (Obligatorio)" : " (Opcional)";

      fieldBox.innerHTML = `
        <div class="justification-item-header">
          <label class="justification-item-title" for="just-input-${escapeHtml(cardDef.role)}">
            Tarjeta «${escapeHtml(cardDef.front.label)}»${reqMark}
          </label>
          <span class="card-status-pill ${isSelected ? "selected" : "discarded"}">
            ${isSelected ? "Seleccionada" : "Descartada"}
          </span>
        </div>
        <textarea
          id="just-input-${escapeHtml(cardDef.role)}"
          data-role="${escapeHtml(cardDef.role)}"
          ${reqAttr}
          placeholder="${escapeHtml(promptAction + suffix)}"
        ></textarea>
      `;

      const textareaEl = fieldBox.querySelector("textarea");
      if (textareaEl) {
        textareaEl.addEventListener("input", function () {
          if (textareaEl.value.trim().length > 0) {
            fieldBox.classList.remove("is-invalid");
          }
        });
      }

      fieldsGrid.appendChild(fieldBox);
    });

    showView("justification");
  }

  function handleJustificationSubmit(ev) {
    ev.preventDefault();
    const errorBox = document.getElementById("justification-error");
    errorBox.classList.add("hidden");

    const justifications = {};
    const missingLabels = [];
    let firstMissingTextarea = null;

    state.currentCardsOrder.forEach((cardDef) => {
      const textarea = document.getElementById("just-input-" + cardDef.role);
      const val = textarea ? textarea.value.trim() : "";
      const fieldBox = textarea ? textarea.closest(".justification-item") : null;
      const isRequired = state.selectedRoles.has(cardDef.role);

      if (isRequired && !val) {
        missingLabels.push(cardDef.front.label);
        if (fieldBox) fieldBox.classList.add("is-invalid");
        if (!firstMissingTextarea && textarea) firstMissingTextarea = textarea;
      } else if (fieldBox) {
        fieldBox.classList.remove("is-invalid");
      }
      justifications[cardDef.role] = val;
    });

    if (missingLabels.length > 0) {
      errorBox.textContent =
        "Por favor, explique por qué seleccionó cada tarjeta marcada antes de continuar. Falta justificar: «" +
        missingLabels.join("», «") +
        "».";
      errorBox.classList.remove("hidden");
      if (firstMissingTextarea) {
        firstMissingTextarea.focus();
        firstMissingTextarea.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    // Consolidar datos del bloque actual y guardar en localStorage
    const cond = WasonApp.CONDITIONS[state.currentConditionId];
    const selectedRolesArr = cond.cards
      .filter((c) => state.selectedRoles.has(c.role))
      .map((c) => c.role);
    const selectedLabelsArr = cond.cards
      .filter((c) => state.selectedRoles.has(c.role))
      .map((c) => c.front.label);

    const pattern = WasonApp.classifyPattern(selectedRolesArr);

    state.session.blocks[state.currentConditionId] = {
      conditionId: state.currentConditionId,
      conditionName: cond.name,
      blockPosition: state.currentBlockIndex + 1,
      cardPresentationOrder: state.currentCardsOrder.map((c) => `${c.front.label} (${c.role})`),
      selectedRoles: selectedRolesArr,
      selectedLabels: selectedLabelsArr,
      patternCode: pattern.code,
      patternLabel: pattern.label,
      patternTagClass: pattern.tagClass,
      isLogicalCorrect: pattern.isLogicalCorrect,
      reactionTimeMs: state.currentReactionTimeMs,
      justifications: justifications,
      completedAt: new Date().toISOString()
    };

    WasonApp.Storage.upsertRecord(state.session);
    WasonApp.ResearcherPanel.updateHeaderCount();

    enterFeedbackPhase();
  }

  /* =========================================================================
     FASE 5: RETROALIMENTACIÓN / COMPROBACIÓN PEDAGÓGICA
     ========================================================================= */

  function clearFeedbackFlipTimers() {
    state.feedbackFlipTimers.forEach((id) => clearTimeout(id));
    state.feedbackFlipTimers = [];
  }

  function enterFeedbackPhase() {
    clearFeedbackFlipTimers();
    const cond = WasonApp.CONDITIONS[state.currentConditionId];
    const blockData = state.session.blocks[state.currentConditionId];

    document.getElementById("fb-rule-text").textContent = `«${cond.rule}»`;

    const grid = document.getElementById("feedback-cards-grid");
    grid.innerHTML = "";

    const feedbackCardEls = [];
    const selectedCardEls = [];

    state.currentCardsOrder.forEach((cardDef) => {
      const wasSelected = state.selectedRoles.has(cardDef.role);

      const slot = document.createElement("div");
      slot.className = "wason-card-slot";

      const scene = document.createElement("div");
      scene.className = "wason-card-scene";

      const cardEl = createWasonCardElement({
        front: cardDef.front,
        back: cardDef.back,
        interactiveMode: "flip",
        isSelected: wasSelected,
        ariaLabel: `Tarjeta ${cardDef.front.label}. Pulse para voltear y ver el reverso.`,
        frontTag: cardDef.shouldSelect ? "Clave" : "No necesaria",
        backTag: "Cara oculta",
        showFlipCue: true
      });

      cardEl.addEventListener("click", function () {
        cardEl.classList.toggle("is-flipped");
      });

      feedbackCardEls.push(cardEl);
      if (wasSelected) selectedCardEls.push(cardEl);

      const choicePill = document.createElement("span");
      choicePill.className = "card-status-pill " + (wasSelected ? "selected" : "discarded");
      choicePill.textContent = wasSelected ? "Tu elección: Levantada" : "Tu elección: No levantada";

      const isCardCorrect = wasSelected === cardDef.shouldSelect;

      const verdictPill = document.createElement("span");
      verdictPill.className =
        "card-verdict-pill " +
        (isCardCorrect ? (cardDef.shouldSelect ? "is-correct" : "unnecessary") : "is-incorrect");
      verdictPill.textContent = cardDef.verdictText;

      scene.appendChild(cardEl);
      slot.appendChild(scene);
      slot.appendChild(choicePill);
      slot.appendChild(verdictPill);
      grid.appendChild(slot);
    });

    // Botón auxiliar para voltear todas a la vez
    const btnFlipAll = document.getElementById("btn-flip-all-feedback");
    btnFlipAll.onclick = function () {
      const allFlipped = feedbackCardEls.every((el) => el.classList.contains("is-flipped"));
      feedbackCardEls.forEach((el) => {
        el.classList.toggle("is-flipped", !allFlipped);
      });
    };

    // Explicación pedagógica detallada y accesible
    const analysisEl = document.getElementById("feedback-analysis");
    const selectedText =
      blockData.selectedLabels.length > 0 ? blockData.selectedLabels.join(" + ") : "Ninguna tarjeta";
    const patternInfo = WasonApp.classifyPattern(blockData.selectedRoles);
    const patternDesc = (cond.patternFeedback && cond.patternFeedback[blockData.patternCode]) || "";
    const simpleSummary = cond.simpleSummary || "";

    const explanationsHtml = cond.cards
      .map((c) => {
        const wasSelected = state.selectedRoles.has(c.role);
        const isCardCorrect = wasSelected === c.shouldSelect;
        const cls = isCardCorrect ? (c.shouldSelect ? "is-correct" : "") : "is-incorrect";
        const statusBadge = isCardCorrect
          ? c.shouldSelect
            ? '<span class="explanation-status is-correct">✓ Acertaste</span>'
            : '<span class="explanation-status is-neutral">✓ Bien descartada</span>'
          : '<span class="explanation-status is-incorrect">✗ Fallo aquí</span>';

        return `
          <div class="explanation-box ${cls}">
            <h4>
              <span>Tarjeta «${escapeHtml(c.front.label)}» → Detrás había «${escapeHtml(c.back.label)}»</span>
              ${statusBadge}
            </h4>
            <p>${escapeHtml(c.explanation)}</p>
          </div>
        `;
      })
      .join("");

    analysisEl.innerHTML = `
      <div class="feedback-banner">
        <div>
          <strong>Tu selección:</strong> ${escapeHtml(selectedText)}
          <span class="field-hint" style="margin-left:0.5rem;">
            (Tiempo de reacción: ${(blockData.reactionTimeMs / 1000).toFixed(2)} s)
          </span>
        </div>
        <span class="feedback-pattern-badge ${blockData.isLogicalCorrect ? "is-correct" : "is-incorrect"}">
          ${escapeHtml(patternInfo.friendlyLabel)}
        </span>
      </div>
      <div class="feedback-callout ${blockData.isLogicalCorrect ? "is-correct" : "is-incorrect"}">
        <p class="feedback-callout-text">${escapeHtml(patternDesc)}</p>
        <p class="feedback-callout-tip"><strong>¿Cuál es el truco fácil?</strong> ${escapeHtml(simpleSummary)}</p>
      </div>
      <div class="feedback-explanation-grid">${explanationsHtml}</div>
    `;

    // Configurar botón siguiente (segundo bloque vs. pantalla final)
    const hasMoreBlocks = state.currentBlockIndex + 1 < state.session.blockSequence.length;
    const nextBtnLabel = document.getElementById("btn-next-after-feedback-label");
    nextBtnLabel.textContent = hasMoreBlocks ? "Pasar a la segunda tarea" : "Finalizar experimento";

    showView("feedback");

    // Voltear automáticamente las tarjetas seleccionadas para mostrar qué había detrás
    selectedCardEls.forEach((el, idx) => {
      const timerId = setTimeout(function () {
        el.classList.add("is-flipped");
      }, 280 + idx * 220);
      state.feedbackFlipTimers.push(timerId);
    });
  }

  function handleNextAfterFeedback() {
    clearFeedbackFlipTimers();
    if (state.currentBlockIndex + 1 < state.session.blockSequence.length) {
      state.currentBlockIndex++;
      startCurrentBlock();
    } else {
      enterCompletePhase();
    }
  }

  /* =========================================================================
     PANTALLA FINAL
     ========================================================================= */

  function setCompleteExportStatus(message, type) {
    const box = document.getElementById("complete-export-status");
    if (!box) return;
    if (!message) {
      box.className = "inline-notice hidden";
      box.textContent = "";
      return;
    }
    box.className = "inline-notice" + (type ? " is-" + type : "");
    box.textContent = message;
  }

  function enterCompletePhase() {
    const summaryEl = document.getElementById("complete-summary");
    const rec = state.session;

    const rows = [
      { key: "Código de participante", val: rec.participantId },
      { key: "Diseño experimental", val: rec.designLabel }
    ];

    rec.blockSequence.forEach((condId, idx) => {
      const b = rec.blocks[condId];
      if (!b) return;
      const sel = b.selectedLabels.length > 0 ? b.selectedLabels.join(" + ") : "Ninguna";
      const friendlyPattern = WasonApp.classifyPattern(b.selectedRoles).friendlyLabel;
      rows.push({
        key: `Bloque ${idx + 1} (${b.conditionName})`,
        val: `${sel} — ${friendlyPattern} (${(b.reactionTimeMs / 1000).toFixed(2)} s)`
      });
    });

    summaryEl.innerHTML = rows
      .map(
        (r) => `
        <div class="summary-row">
          <span class="summary-key">${escapeHtml(r.key)}</span>
          <span class="summary-val">${escapeHtml(r.val)}</span>
        </div>
      `
      )
      .join("");

    setCompleteExportStatus("", "");
    showView("complete");
  }

  function resetForNewParticipant() {
    clearFeedbackFlipTimers();
    state.session = null;
    state.currentBlockIndex = 0;
    state.currentConditionId = null;
    state.currentCardsOrder = [];
    state.selectedRoles = new Set();

    const setupForm = document.getElementById("setup-form");
    if (setupForm) setupForm.reset();

    refreshSetupDefaults();
    showView("setup");
  }

  /* =========================================================================
     Gestión de tema (Modo Claro / Modo Oscuro con persistencia)
     ========================================================================= */

  const THEME_STORAGE_KEY = "uned_wason_theme_v1";

  function applyTheme(theme) {
    const normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    const labelEl = document.getElementById("theme-toggle-label");
    if (labelEl) {
      labelEl.textContent = normalized === "dark" ? "Modo claro" : "Modo oscuro";
    }
    try {
      global.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch (_e) {
      // Ignorar si el navegador restringe localStorage
    }
  }

  function initThemeToggle() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current);

    const btn = document.getElementById("btn-toggle-theme");
    if (btn) {
      btn.addEventListener("click", function () {
        const now = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(now);
      });
    }
  }

  /* =========================================================================
     Inicialización de la aplicación
     ========================================================================= */

  function bootstrap() {
    initThemeToggle();
    initConfirmModal();
    initRuleModal();

    WasonApp.ResearcherPanel.init(openConfirmModal, function onDatabaseCleared() {
      // Si el usuario está en la pantalla inicial, refrescar ID sugerido y contrabalanceo
      if (state.currentView === "setup") {
        refreshSetupDefaults();
      }
    });

    refreshSetupDefaults();

    document.getElementById("setup-form").addEventListener("submit", handleSetupSubmit);
    document.getElementById("btn-continue-to-test").addEventListener("click", enterSelectionPhase);
    document.getElementById("btn-confirm-selection").addEventListener("click", handleConfirmSelection);
    document.getElementById("justification-form").addEventListener("submit", handleJustificationSubmit);
    document.getElementById("btn-next-after-feedback").addEventListener("click", handleNextAfterFeedback);
    document.getElementById("btn-new-participant").addEventListener("click", resetForNewParticipant);

    // Botones rápidos de Excel en pantalla de inicio cuando hay datos en localStorage
    const btnSetupShareXlsx = document.getElementById("btn-setup-share-xlsx");
    if (btnSetupShareXlsx) {
      btnSetupShareXlsx.addEventListener("click", async function () {
        const records = WasonApp.Storage.getRecords();
        if (records.length === 0) return;
        btnSetupShareXlsx.disabled = true;
        try {
          const res = await WasonApp.Excel.shareOrDownloadWorkbook(records);
          if (res.method === "shared") {
            setSetupExportStatus(`✓ Archivo Excel (${res.filename}) compartido correctamente.`, "success");
          } else if (res.method === "downloaded") {
            setSetupExportStatus(
              `✓ Archivo Excel (${res.filename}) descargado. Recuerda enviárselo por WhatsApp o correo a la persona que te pasó este enlace.`,
              "success"
            );
          } else {
            setSetupExportStatus("Envío cancelado. Puedes volver a pulsar el botón cuando quieras.", "warning");
          }
        } catch (_err) {
          setSetupExportStatus("No se pudo generar el archivo Excel (.xlsx).", "error");
        } finally {
          btnSetupShareXlsx.disabled = false;
        }
      });
    }

    const btnSetupDownloadXlsx = document.getElementById("btn-setup-download-xlsx");
    if (btnSetupDownloadXlsx) {
      btnSetupDownloadXlsx.addEventListener("click", function () {
        const records = WasonApp.Storage.getRecords();
        if (records.length === 0) return;
        try {
          WasonApp.Excel.exportWorkbook(records);
          setSetupExportStatus(
            "✓ Archivo Excel (.xlsx) descargado. Recuerda enviárselo por WhatsApp o correo a la persona que te pasó este enlace.",
            "success"
          );
        } catch (_err) {
          setSetupExportStatus("No se pudo generar el archivo Excel (.xlsx).", "error");
        }
      });
    }
    const btnShareSessionXlsx = document.getElementById("btn-share-session-xlsx");
    if (btnShareSessionXlsx) {
      btnShareSessionXlsx.addEventListener("click", async function () {
        if (!state.session) return;
        btnShareSessionXlsx.disabled = true;
        try {
          const res = await WasonApp.Excel.shareOrDownloadSingleSession(state.session);
          if (res.method === "shared") {
            setCompleteExportStatus(`✓ Archivo Excel (${res.filename}) compartido correctamente.`, "success");
          } else if (res.method === "downloaded") {
            setCompleteExportStatus(
              `✓ Archivo Excel (${res.filename}) descargado. Envíalo por WhatsApp o correo al alumno o alumna que te pasó este enlace.`,
              "success"
            );
          } else {
            setCompleteExportStatus("Envío cancelado. Puedes volver a pulsar el botón cuando quieras.", "warning");
          }
        } catch (_err) {
          setCompleteExportStatus("No se pudo generar el archivo Excel (.xlsx).", "error");
        } finally {
          btnShareSessionXlsx.disabled = false;
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
