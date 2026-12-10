/**
 * researcher.js
 * Panel de Datos / Investigador: tabla resumen de participantes, estadísticas
 * en vivo (% aciertos Abstracta vs. Facilitadora, TR medio), visor de
 * justificaciones, importación/exportación (Excel, CSV, JSON) y configuración
 * general de Google Sheets con generador de enlace compartible.
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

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

  function formatRt(ms) {
    if (typeof ms !== "number" || Number.isNaN(ms)) return "—";
    return (ms / 1000).toFixed(2) + " s (" + ms + " ms)";
  }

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

  function renderConditionCell(block) {
    if (!block) {
      return '<span class="field-hint">No aplicada</span>';
    }

    const labels =
      block.selectedLabels && block.selectedLabels.length > 0
        ? block.selectedLabels.join(", ")
        : "Ninguna";

    const tagClass = block.patternTagClass || (block.isLogicalCorrect ? "logical" : "other");

    return `
      <div><strong>${escapeHtml(labels)}</strong></div>
      <span class="pattern-tag ${escapeHtml(tagClass)}">${escapeHtml(block.patternLabel)}</span>
      <span class="rt-meta">TR: ${escapeHtml(formatRt(block.reactionTimeMs))}</span>
    `;
  }

  function renderSyncBadge(rec, hasCloud) {
    if (!hasCloud && !rec.cloudSync) return "";
    if (rec.cloudSync && rec.cloudSync.status === "synced") {
      return '<span class="sync-badge synced" title="Enviado a Google Sheets">Sheets OK</span>';
    }
    if (rec.cloudSync && rec.cloudSync.status === "error") {
      return `<span class="sync-badge error" title="${escapeHtml(rec.cloudSync.error || "Error al sincronizar")}">Error envío</span>`;
    }
    return '<span class="sync-badge pending" title="Pendiente de enviar a Google Sheets">Pendiente</span>';
  }

  function showBanner(elementId, message, type) {
    const el = document.getElementById(elementId);
    if (!el) return;
    if (!message) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    el.className = "inline-notice" + (type ? " is-" + type : "");
    el.textContent = message;
    el.classList.remove("hidden");
  }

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

  function updateHeaderCount() {
    const pill = document.getElementById("researcher-count-pill");
    if (!pill) return;
    const count = WasonApp.Storage.getRecords().length;
    pill.textContent = String(count);
  }

  /* =========================================================================
     Pestaña 2: Renderizado de configuración de Google Sheets
     ========================================================================= */

  function renderCloudTab() {
    if (!WasonApp.Cloud) return;

    const active = WasonApp.Cloud.getActiveConfig();
    const local = WasonApp.Cloud.getLocalConfig();

    const dot = document.getElementById("cloud-tab-dot");
    if (dot) {
      dot.classList.toggle("is-connected", Boolean(active.scriptUrl));
    }

    const statusCard = document.getElementById("cloud-status-card");
    if (statusCard) {
      if (active.source === "url") {
        statusCard.className = "cloud-status-box is-connected";
        statusCard.innerHTML = `
          <div>
            <strong>Conectado mediante enlace compartido</strong>
            ${active.researcherTag ? ` · Investigador: <strong>${escapeHtml(active.researcherTag)}</strong>` : ""}
            <br /><small>Las respuestas de esta sesión se envían automáticamente a la hoja configurada en el enlace.</small>
          </div>
        `;
      } else if (active.source === "local") {
        statusCard.className = "cloud-status-box is-connected";
        statusCard.innerHTML = `
          <div>
            <strong>Conectado a tu Google Sheets</strong>
            ${active.researcherTag ? ` · Etiqueta: <strong>${escapeHtml(active.researcherTag)}</strong>` : ""}
            <br /><small>Cada participante completado se enviará automáticamente a tu hoja (y se guarda copia local).</small>
          </div>
        `;
      } else {
        statusCard.className = "cloud-status-box";
        statusCard.innerHTML = `
          <div>
            <strong>Modo solo local (sin Google Sheets conectado)</strong><br />
            <small>Los datos se guardan en este navegador y puedes exportarlos a Excel (.xlsx) o importar archivos JSON.</small>
          </div>
        `;
      }
    }

    const urlInput = document.getElementById("input-cloud-script-url");
    const tagInput = document.getElementById("input-cloud-researcher-tag");
    if (urlInput && document.activeElement !== urlInput) {
      urlInput.value = local.scriptUrl || (active.source === "url" ? active.scriptUrl : "");
    }
    if (tagInput && document.activeElement !== tagInput) {
      tagInput.value = local.researcherTag || (active.source === "url" ? active.researcherTag : "");
    }

    const shareBox = document.getElementById("cloud-share-box");
    const shareInput = document.getElementById("input-shareable-link");
    const shareNote = document.getElementById("share-link-note");
    const effectiveUrl = local.scriptUrl || active.scriptUrl;
    const effectiveTag = local.researcherTag || active.researcherTag;

    if (shareBox && shareInput) {
      if (effectiveUrl && WasonApp.Cloud.validateScriptUrl(effectiveUrl).valid) {
        const built = WasonApp.Cloud.buildShareableLink(effectiveUrl, effectiveTag);
        shareInput.value = built.url;
        shareBox.classList.remove("hidden");
        if (shareNote) {
          shareNote.textContent = built.isLocalFile
            ? "Estás abriendo el archivo localmente; el enlace apunta automáticamente a GitHub Pages para que tus participantes puedan abrirlo desde cualquier móvil u ordenador."
            : "Comparte este enlace por WhatsApp o correo: cada participante que lo abra enviará sus respuestas directamente a tu Google Sheets.";
        }
      } else {
        shareBox.classList.add("hidden");
      }
    }

    const codeEl = document.querySelector("#apps-script-code-box code");
    if (codeEl && !codeEl.textContent) {
      codeEl.textContent = WasonApp.Cloud.APPS_SCRIPT_CODE;
    }
  }

  /* =========================================================================
     Pestaña 1: Renderizado de resultados y estadísticas
     ========================================================================= */

  function render() {
    const records = WasonApp.Storage.getRecords();
    const stats = computeStats(records);
    const activeCloud = WasonApp.Cloud ? WasonApp.Cloud.getActiveConfig() : { scriptUrl: "" };
    const hasCloud = Boolean(activeCloud.scriptUrl);

    updateHeaderCount();
    renderCloudTab();

    // 1. Tarjetas de estadísticas en vivo
    const statsEl = document.getElementById("researcher-stats");
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stat-card">
          <div class="stat-label">Participantes</div>
          <div class="stat-value">${stats.totalParticipants}</div>
          <div class="stat-sub">Registros en este navegador</div>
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

    // 2. Estado de botones
    const hasData = records.length > 0;
    const btnXlsx = document.getElementById("btn-export-xlsx");
    const btnCsv = document.getElementById("btn-export-csv");
    const btnJson = document.getElementById("btn-export-json");
    const btnClear = document.getElementById("btn-clear-db");
    const btnSyncPending = document.getElementById("btn-sync-pending");

    if (btnXlsx) btnXlsx.disabled = !hasData;
    if (btnCsv) btnCsv.disabled = !hasData;
    if (btnJson) btnJson.disabled = !hasData;
    if (btnClear) btnClear.disabled = !hasData;

    if (btnSyncPending) {
      const pendingCount = records.filter((r) => !r.cloudSync || r.cloudSync.status !== "synced").length;
      if (hasCloud && pendingCount > 0) {
        btnSyncPending.textContent = `Sincronizar pendientes (${pendingCount})`;
        btnSyncPending.classList.remove("hidden");
      } else {
        btnSyncPending.classList.add("hidden");
      }
    }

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

    const reversed = records.slice().reverse();
    tbody.innerHTML = reversed
      .map((rec) => {
        const seqLabel = (rec.blockSequence || [])
          .map((c) => (c === "abstract" ? "Abs" : "Fac"))
          .join(" → ");

        return `
          <tr>
            <td>
              <strong>${escapeHtml(rec.participantId)}</strong><br />
              ${renderSyncBadge(rec, hasCloud)}
            </td>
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

    tbody.querySelectorAll(".btn-view-detail").forEach((btn) => {
      btn.addEventListener("click", function () {
        const uuid = btn.getAttribute("data-uuid");
        const found = records.find((r) => r.sessionUuid === uuid);
        if (found) showParticipantDetail(found);
      });
    });
  }

  /* =========================================================================
     Utilidad de portapapeles y cambio de pestañas
     ========================================================================= */

  async function copyToClipboard(text, btn, originalLabel) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      if (btn) {
        btn.textContent = "¡Copiado!";
        setTimeout(function () {
          btn.textContent = originalLabel;
        }, 1800);
      }
    } catch (_e) {
      showBanner("cloud-config-feedback", "No se pudo copiar automáticamente; selecciona el texto manualmente.", "warning");
    }
  }

  function switchTab(tabKey) {
    document.querySelectorAll(".modal-tab").forEach((btn) => {
      const isMatch = btn.getAttribute("data-tab") === tabKey;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-selected", isMatch ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === "tab-panel-" + tabKey);
    });
  }

  function init(openConfirmModal, onDatabaseCleared) {
    const modal = document.getElementById("researcher-modal");
    const btnOpen = document.getElementById("btn-open-researcher");
    const btnOpenEnd = document.getElementById("btn-open-researcher-from-end");
    const btnClose = document.getElementById("btn-close-researcher");
    const btnXlsx = document.getElementById("btn-export-xlsx");
    const btnCsv = document.getElementById("btn-export-csv");
    const btnJson = document.getElementById("btn-export-json");
    const btnImportJson = document.getElementById("btn-import-json");
    const inputImportJson = document.getElementById("input-import-json");
    const btnSyncPending = document.getElementById("btn-sync-pending");
    const btnClear = document.getElementById("btn-clear-db");

    // Pestañas
    document.querySelectorAll(".modal-tab").forEach((tabBtn) => {
      tabBtn.addEventListener("click", function () {
        switchTab(tabBtn.getAttribute("data-tab"));
      });
    });

    function openModal() {
      showBanner("researcher-feedback-banner", "");
      showBanner("cloud-config-feedback", "");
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

    // Opción 3: Importar uno o varios archivos JSON y combinarlos
    if (btnImportJson && inputImportJson) {
      btnImportJson.addEventListener("click", function () {
        inputImportJson.value = "";
        inputImportJson.click();
      });

      inputImportJson.addEventListener("change", async function () {
        const files = Array.from(inputImportJson.files || []);
        if (files.length === 0) return;

        let totalAdded = 0;
        let totalUpdated = 0;
        let totalErrors = 0;

        for (let i = 0; i < files.length; i++) {
          try {
            const text = await files[i].text();
            const res = WasonApp.Storage.importRecordsFromJson(text);
            if (res.ok) {
              totalAdded += res.added;
              totalUpdated += res.updated;
            } else {
              totalErrors++;
            }
          } catch (_e) {
            totalErrors++;
          }
        }

        render();
        if (typeof onDatabaseCleared === "function") {
          onDatabaseCleared(); // Refresca próximo ID sugerido
        }

        if (totalErrors > 0 && totalAdded === 0 && totalUpdated === 0) {
          showBanner(
            "researcher-feedback-banner",
            "No se pudo importar ningún registro válido de los archivos seleccionados.",
            "error"
          );
        } else {
          showBanner(
            "researcher-feedback-banner",
            `Importación completada: ${totalAdded} nuevo(s), ${totalUpdated} actualizado(s)` +
              (totalErrors > 0 ? ` (${totalErrors} archivo(s) con formato inválido).` : "."),
            totalErrors > 0 ? "warning" : "success"
          );
        }
      });
    }

    // Sincronizar registros pendientes a Google Sheets
    if (btnSyncPending) {
      btnSyncPending.addEventListener("click", async function () {
        btnSyncPending.disabled = true;
        btnSyncPending.textContent = "Sincronizando…";
        const res = await WasonApp.Cloud.syncAllPending();
        btnSyncPending.disabled = false;
        render();
        if (res.ok) {
          showBanner(
            "researcher-feedback-banner",
            `Sincronización completada: ${res.synced} registro(s) enviados a Google Sheets.`,
            "success"
          );
        } else {
          showBanner(
            "researcher-feedback-banner",
            res.error || `Se enviaron ${res.synced} registro(s), pero fallaron ${res.failed}.`,
            "warning"
          );
        }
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

    // ---- Controles de la pestaña Google Sheets ----
    const btnSaveCloud = document.getElementById("btn-save-cloud");
    const btnTestCloud = document.getElementById("btn-test-cloud");
    const btnClearCloud = document.getElementById("btn-clear-cloud");
    const btnCopyShare = document.getElementById("btn-copy-share-link");
    const btnCopyScript = document.getElementById("btn-copy-apps-script");

    if (btnSaveCloud) {
      btnSaveCloud.addEventListener("click", function () {
        const url = document.getElementById("input-cloud-script-url").value.trim();
        const tag = document.getElementById("input-cloud-researcher-tag").value.trim();
        const check = WasonApp.Cloud.validateScriptUrl(url);
        if (!check.valid) {
          showBanner("cloud-config-feedback", check.reason, "error");
          return;
        }
        WasonApp.Cloud.saveLocalConfig({ scriptUrl: url, researcherTag: tag });
        render();
        showBanner(
          "cloud-config-feedback",
          "Conexión guardada. Ya puedes copiar tu enlace personalizado o pulsar «Probar conexión».",
          "success"
        );
      });
    }

    if (btnTestCloud) {
      btnTestCloud.addEventListener("click", async function () {
        const url = document.getElementById("input-cloud-script-url").value.trim();
        const tag = document.getElementById("input-cloud-researcher-tag").value.trim();
        const check = WasonApp.Cloud.validateScriptUrl(url);
        if (!check.valid) {
          showBanner("cloud-config-feedback", check.reason, "error");
          return;
        }

        btnTestCloud.disabled = true;
        btnTestCloud.textContent = "Probando…";
        showBanner("cloud-config-feedback", "Enviando fila de prueba a tu Google Sheets…", "");

        const res = await WasonApp.Cloud.testConnection(url, tag);
        btnTestCloud.disabled = false;
        btnTestCloud.textContent = "Probar conexión (enviar fila de prueba)";

        if (res.ok) {
          WasonApp.Cloud.saveLocalConfig({ scriptUrl: url, researcherTag: tag });
          render();
          const info = res.data
            ? ` (Hoja «${res.data.sheetName}», fila ${res.data.rowNumber})`
            : "";
          showBanner(
            "cloud-config-feedback",
            `¡Conexión verificada con éxito! Se ha escrito una fila TEST_CONEXION en tu Google Sheet${info}.`,
            "success"
          );
        } else {
          showBanner("cloud-config-feedback", res.error, "error");
        }
      });
    }

    if (btnClearCloud) {
      btnClearCloud.addEventListener("click", function () {
        WasonApp.Cloud.clearLocalConfig();
        document.getElementById("input-cloud-script-url").value = "";
        document.getElementById("input-cloud-researcher-tag").value = "";
        render();
        showBanner("cloud-config-feedback", "Conexión local desconectada.", "warning");
      });
    }

    if (btnCopyShare) {
      btnCopyShare.addEventListener("click", function () {
        const shareVal = document.getElementById("input-shareable-link").value;
        if (shareVal) copyToClipboard(shareVal, btnCopyShare, "Copiar enlace");
      });
    }

    if (btnCopyScript) {
      btnCopyScript.addEventListener("click", function () {
        copyToClipboard(
          WasonApp.Cloud.APPS_SCRIPT_CODE,
          btnCopyScript,
          "Copiar código Apps Script"
        );
      });
    }

    updateHeaderCount();
    renderCloudTab();
  }

  WasonApp.ResearcherPanel = {
    init,
    render,
    updateHeaderCount
  };
})(window);
