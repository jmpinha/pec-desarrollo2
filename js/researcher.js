/**
 * researcher.js
 * Panel de Datos / Investigador: tabla resumen de participantes, estadísticas
 * en vivo (% aciertos Abstracta vs. Facilitadora, RT medio), visor de
 * justificaciones y controles de exportación / borrado seguro.
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  /**
   * Escapa caracteres HTML para renderizado seguro.
   * @param {*} value
   * @returns {string}
   */
  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Formatea una fecha ISO a formato legible español.
   * @param {string} iso
   * @returns {string}
   */
  function formatDate(iso) {
    if (!iso) return "—";
    try {
      const d = new Date(iso);
      return d.toLocaleString("es-ES", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (_e) {
      return iso;
    }
  }

  /**
   * Formatea el tiempo de reacción en segundos y milisegundos.
   * @param {number} ms
   * @returns {string}
   */
  function formatRt(ms) {
    if (typeof ms !== "number" || Number.isNaN(ms)) return "—";
    return (ms / 1000).toFixed(2) + " s (" + ms + " ms)";
  }

  /**
   * Calcula estadísticas agregadas de todos los registros guardados.
   * @param {Array<Object>} records
   */
  function computeStats(records) {
    const stats = {
      totalParticipants: records.length,
      absTotal: 0,
      absCorrect: 0,
      absRtSum: 0,
      facTotal: 0,
      facCorrect: 0,
      facRtSum: 0
    };

    records.forEach((rec) => {
      const abs = rec.blocks && rec.blocks.abstract;
      if (abs) {
        stats.absTotal++;
        if (abs.isLogicalCorrect) stats.absCorrect++;
        if (typeof abs.reactionTimeMs === "number") stats.absRtSum += abs.reactionTimeMs;
      }

      const fac = rec.blocks && rec.blocks.facilitative;
      if (fac) {
        stats.facTotal++;
        if (fac.isLogicalCorrect) stats.facCorrect++;
        if (typeof fac.reactionTimeMs === "number") stats.facRtSum += fac.reactionTimeMs;
      }
    });

    stats.absPct = stats.absTotal > 0 ? Math.round((stats.absCorrect / stats.absTotal) * 100) : 0;
    stats.facPct = stats.facTotal > 0 ? Math.round((stats.facCorrect / stats.facTotal) * 100) : 0;
    stats.absAvgRt = stats.absTotal > 0 ? Math.round(stats.absRtSum / stats.absTotal) : null;
    stats.facAvgRt = stats.facTotal > 0 ? Math.round(stats.facRtSum / stats.facTotal) : null;

    return stats;
  }

  /**
   * Renderiza la celda de resumen de una condición en la tabla del investigador.
   * @param {Object|null} block
   * @returns {string}
   */
  function renderConditionCell(block) {
    if (!block) {
      return '<span class="field-hint">No aplicada</span>';
    }

    const labels = block.selectedLabels && block.selectedLabels.length > 0
      ? block.selectedLabels.join(", ")
      : "Ninguna";

    const tagClass = block.patternTagClass || (block.isLogicalCorrect ? "logical" : "other");

    return `
      <div><strong>${escapeHtml(labels)}</strong></div>
      <span class="pattern-tag ${escapeHtml(tagClass)}">${escapeHtml(block.patternLabel)}</span>
      <span class="rt-meta">TR: ${escapeHtml(formatRt(block.reactionTimeMs))}</span>
    `;
  }

  /**
   * Renderiza el cajón de detalle con las justificaciones de entrevista dirigida.
   * @param {Object} rec
   */
  function showParticipantDetail(rec) {
    const drawer = document.getElementById("participant-detail-drawer");
    if (!drawer) return;

    function buildBlockCard(title, condId, block) {
      if (!block) {
        return `
          <div class="detail-block-card">
            <h4>${escapeHtml(title)}</h4>
            <p class="field-hint">Esta condición no formó parte del diseño para este participante.</p>
          </div>
        `;
      }

      const condDef = WasonApp.CONDITIONS[condId];
      const itemsHtml = condDef.cards
        .map((c) => {
          const wasSel = (block.selectedRoles || []).includes(c.role);
          const justText = (block.justifications && block.justifications[c.role]) || "—";
          return `
            <li>
              <strong>Tarjeta «${escapeHtml(c.front.label)}» (${escapeHtml(c.role)})</strong> ·
              <span>${wasSel ? "Seleccionada" : "Descartada"}</span><br />
              <span>${escapeHtml(justText)}</span>
            </li>
          `;
        })
        .join("");

      return `
        <div class="detail-block-card">
          <h4>${escapeHtml(title)} — ${escapeHtml(block.patternLabel)}</h4>
          <p class="field-hint" style="margin-top:0;margin-bottom:0.65rem;">
            Orden mostrado: ${escapeHtml((block.cardPresentationOrder || []).join(" · "))} |
            TR: ${escapeHtml(formatRt(block.reactionTimeMs))}
          </p>
          <ul class="detail-just-list">${itemsHtml}</ul>
        </div>
      `;
    }

    drawer.innerHTML = `
      <div class="detail-drawer-header">
        <div>
          <strong>Justificaciones de ${escapeHtml(rec.participantId)}</strong>
          <span class="field-hint">
            (${escapeHtml(rec.demographics.age)} años · ${escapeHtml(rec.demographics.sex)} · ${escapeHtml(rec.demographics.education)})
          </span>
        </div>
        <button type="button" id="btn-close-detail-drawer" class="btn btn-ghost btn-sm">Cerrar detalle</button>
      </div>
      <div class="detail-blocks-grid">
        ${buildBlockCard("Condición Abstracta", "abstract", rec.blocks && rec.blocks.abstract)}
        ${buildBlockCard("Condición Facilitadora", "facilitative", rec.blocks && rec.blocks.facilitative)}
      </div>
    `;

    drawer.classList.remove("hidden");
    const closeBtn = document.getElementById("btn-close-detail-drawer");
    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        drawer.classList.add("hidden");
      });
    }
    drawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  /**
   * Actualiza el contador discreto del botón de investigador en la cabecera.
   */
  function updateHeaderCount() {
    const pill = document.getElementById("researcher-count-pill");
    if (!pill) return;
    const count = WasonApp.Storage.getRecords().length;
    pill.textContent = String(count);
  }

  /**
   * Renderiza completamente el contenido del Panel de Investigador.
   */
  function render() {
    const records = WasonApp.Storage.getRecords();
    const stats = computeStats(records);

    updateHeaderCount();

    // 1. Tarjetas de estadísticas en vivo
    const statsEl = document.getElementById("researcher-stats");
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stat-card">
          <div class="stat-label">Participantes</div>
          <div class="stat-value">${stats.totalParticipants}</div>
          <div class="stat-sub">Registros en localStorage</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Aciertos · Abstracta</div>
          <div class="stat-value">${stats.absTotal > 0 ? stats.absPct + "%" : "—"}</div>
          <div class="stat-sub">${stats.absCorrect} de ${stats.absTotal} (p + no-q)</div>
          <div class="stat-bar"><div class="stat-bar-fill" style="width:${stats.absPct}%"></div></div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Aciertos · Facilitadora</div>
          <div class="stat-value">${stats.facTotal > 0 ? stats.facPct + "%" : "—"}</div>
          <div class="stat-sub">${stats.facCorrect} de ${stats.facTotal} (p + no-q)</div>
          <div class="stat-bar"><div class="stat-bar-fill is-success" style="width:${stats.facPct}%"></div></div>
        </div>
        <div class="stat-card">
          <div class="stat-label">TR Medio (Abs / Fac)</div>
          <div class="stat-value" style="font-size:1.15rem;line-height:1.45;">
            ${stats.absAvgRt !== null ? (stats.absAvgRt / 1000).toFixed(1) + "s" : "—"} /
            ${stats.facAvgRt !== null ? (stats.facAvgRt / 1000).toFixed(1) + "s" : "—"}
          </div>
          <div class="stat-sub">Tiempo de selección</div>
        </div>
      `;
    }

    // 2. Estado de botones de exportación y borrado
    const hasData = records.length > 0;
    const btnXlsx = document.getElementById("btn-export-xlsx");
    const btnCsv = document.getElementById("btn-export-csv");
    const btnJson = document.getElementById("btn-export-json");
    const btnClear = document.getElementById("btn-clear-db");
    if (btnXlsx) btnXlsx.disabled = !hasData;
    if (btnCsv) btnCsv.disabled = !hasData;
    if (btnJson) btnJson.disabled = !hasData;
    if (btnClear) btnClear.disabled = !hasData;

    // 3. Tabla resumen
    const tbody = document.getElementById("researcher-table-body");
    const emptyState = document.getElementById("researcher-empty-state");
    const drawer = document.getElementById("participant-detail-drawer");
    if (drawer) drawer.classList.add("hidden");

    if (!tbody || !emptyState) return;

    if (!hasData) {
      tbody.innerHTML = "";
      emptyState.classList.remove("hidden");
      return;
    }

    emptyState.classList.add("hidden");

    // Mostrar los más recientes arriba
    const reversed = records.slice().reverse();
    tbody.innerHTML = reversed
      .map((rec) => {
        const seqLabel = (rec.blockSequence || [])
          .map((c) => (c === "abstract" ? "Abs" : "Fac"))
          .join(" → ");

        return `
          <tr>
            <td><strong>${escapeHtml(rec.participantId)}</strong></td>
            <td>${escapeHtml(formatDate(rec.createdAt))}</td>
            <td>
              ${escapeHtml(rec.demographics.age)} años<br />
              <span class="field-hint">${escapeHtml(rec.demographics.sex)} · ${escapeHtml(rec.demographics.education)}</span>
            </td>
            <td>
              <span>${escapeHtml(seqLabel)}</span><br />
              <span class="field-hint">${escapeHtml(rec.designLabel || rec.designMode)}</span>
            </td>
            <td>${renderConditionCell(rec.blocks && rec.blocks.abstract)}</td>
            <td>${renderConditionCell(rec.blocks && rec.blocks.facilitative)}</td>
            <td>
              <button type="button" class="btn btn-ghost btn-sm btn-view-detail" data-uuid="${escapeHtml(rec.sessionUuid)}">
                Ver
              </button>
            </td>
          </tr>
        `;
      })
      .join("");

    // Enlazar botones de detalle
    tbody.querySelectorAll(".btn-view-detail").forEach((btn) => {
      btn.addEventListener("click", function () {
        const uuid = btn.getAttribute("data-uuid");
        const found = records.find((r) => r.sessionUuid === uuid);
        if (found) showParticipantDetail(found);
      });
    });
  }

  /**
   * Inicializa los eventos del modal de Panel de Investigador.
   * @param {Function} openConfirmModal - Callback para mostrar el modal de confirmación.
   * @param {Function} onDatabaseCleared - Callback cuando se limpia la BD local.
   */
  function init(openConfirmModal, onDatabaseCleared) {
    const modal = document.getElementById("researcher-modal");
    const btnOpen = document.getElementById("btn-open-researcher");
    const btnOpenEnd = document.getElementById("btn-open-researcher-from-end");
    const btnClose = document.getElementById("btn-close-researcher");
    const btnXlsx = document.getElementById("btn-export-xlsx");
    const btnCsv = document.getElementById("btn-export-csv");
    const btnJson = document.getElementById("btn-export-json");
    const btnClear = document.getElementById("btn-clear-db");

    function openModal() {
      render();
      modal.classList.remove("hidden");
    }

    function closeModal() {
      modal.classList.add("hidden");
    }

    if (btnOpen) btnOpen.addEventListener("click", openModal);
    if (btnOpenEnd) btnOpenEnd.addEventListener("click", openModal);
    if (btnClose) btnClose.addEventListener("click", closeModal);

    if (modal) {
      modal.addEventListener("click", function (ev) {
        if (ev.target === modal) closeModal();
      });
    }

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && modal && !modal.classList.contains("hidden")) {
        closeModal();
      }
    });

    if (btnXlsx) {
      btnXlsx.addEventListener("click", function () {
        WasonApp.Excel.exportWorkbook(WasonApp.Storage.getRecords());
      });
    }

    if (btnCsv) {
      btnCsv.addEventListener("click", function () {
        WasonApp.Storage.exportCsv();
      });
    }

    if (btnJson) {
      btnJson.addEventListener("click", function () {
        WasonApp.Storage.exportJson();
      });
    }

    if (btnClear) {
      btnClear.addEventListener("click", function () {
        openConfirmModal({
          title: "Borrar base de datos local",
          message:
            "Esta acción eliminará permanentemente todos los registros de participantes guardados en este navegador y reiniciará el contador de contrabalanceo. ¿Desea continuar?",
          acceptLabel: "Sí, borrar todo",
          isDanger: true,
          onAccept: function () {
            WasonApp.Storage.clearAll();
            render();
            if (typeof onDatabaseCleared === "function") {
              onDatabaseCleared();
            }
          }
        });
      });
    }

    updateHeaderCount();
  }

  WasonApp.ResearcherPanel = {
    init,
    render,
    updateHeaderCount
  };
})(window);
