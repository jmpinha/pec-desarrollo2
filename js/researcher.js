/**
 * researcher.js
 * Panel de Datos / Investigador: tabla resumen de participantes, estadísticas
 * en vivo (% aciertos Abstracta vs. Facilitadora, TR medio), visor de
 * justificaciones e importación/fusión/exportación local (Excel .xlsx, CSV y JSON).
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

    const demo = rec.demographics || {};
    const ageLabel =
      typeof demo.age === "number" && Number.isFinite(demo.age) ? `${demo.age} años` : "Edad —";

    drawer.innerHTML = `
      <div class="detail-drawer-header">
        <div>
          <strong>Justificaciones de ${escapeHtml(rec.participantId)}</strong>
          <span class="field-hint">
            (${escapeHtml(ageLabel)} · ${escapeHtml(demo.sex || "—")} · ${escapeHtml(demo.education || "—")})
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
     Renderizado de resultados y estadísticas
     ========================================================================= */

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

    const reversed = records.slice().reverse();
    tbody.innerHTML = reversed
      .map((rec) => {
        const seqLabel = (rec.blockSequence || [])
          .map((c) => (c === "abstract" ? "Abs" : "Fac"))
          .join(" → ");

        const demo = rec.demographics || {};
        const ageText =
          typeof demo.age === "number" && Number.isFinite(demo.age) ? `${demo.age} años` : "Edad —";

        return `
          <tr>
            <td>
              <strong>${escapeHtml(rec.participantId)}</strong>
            </td>
            <td>${escapeHtml(formatDate(rec.createdAt))}</td>
            <td>
              ${escapeHtml(ageText)}<br />
              <span class="field-hint">${escapeHtml(demo.sex || "—")} · ${escapeHtml(demo.education || "—")}</span>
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

  function init(openConfirmModal, onDatabaseCleared) {
    const modal = document.getElementById("researcher-modal");
    const btnOpen = document.getElementById("btn-open-researcher");
    const btnOpenEnd = document.getElementById("btn-open-researcher-from-end");
    const btnClose = document.getElementById("btn-close-researcher");
    const btnXlsx = document.getElementById("btn-export-xlsx");
    const btnImportXlsx = document.getElementById("btn-import-xlsx");
    const inputImportXlsx = document.getElementById("input-import-xlsx");
    const btnCsv = document.getElementById("btn-export-csv");
    const btnJson = document.getElementById("btn-export-json");
    const btnImportJson = document.getElementById("btn-import-json");
    const inputImportJson = document.getElementById("input-import-json");
    const btnClear = document.getElementById("btn-clear-db");

    function openModal() {
      showBanner("researcher-feedback-banner", "");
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

    // Importar y unir uno o varios archivos Excel (.xlsx)
    if (btnImportXlsx && inputImportXlsx) {
      btnImportXlsx.addEventListener("click", function () {
        inputImportXlsx.value = "";
        inputImportXlsx.click();
      });

      inputImportXlsx.addEventListener("change", async function () {
        const files = Array.from(inputImportXlsx.files || []);
        if (files.length === 0) return;

        btnImportXlsx.disabled = true;
        btnImportXlsx.textContent = "Leyendo Excels…";

        const allRecords = [];
        let filesOk = 0;
        let filesFailed = 0;
        let firstError = "";

        for (let i = 0; i < files.length; i++) {
          try {
            const parsed = await WasonApp.Excel.parseWorkbookFile(files[i]);
            if (parsed.ok) {
              filesOk++;
              parsed.records.forEach((r) => allRecords.push(r));
            } else {
              filesFailed++;
              if (!firstError && parsed.error) firstError = parsed.error;
            }
          } catch (err) {
            filesFailed++;
            if (!firstError && err && err.message) firstError = err.message;
          }
        }

        let mergeRes = { ok: true, added: 0, updated: 0, skipped: 0 };
        if (allRecords.length > 0) {
          mergeRes = WasonApp.Storage.mergeRecords(allRecords);
        }

        btnImportXlsx.disabled = false;
        btnImportXlsx.textContent = "Importar / Unir Excels (.xlsx)";

        render();
        if (typeof onDatabaseCleared === "function") {
          onDatabaseCleared();
        }

        if (filesOk === 0) {
          showBanner(
            "researcher-feedback-banner",
            firstError || "No se pudo importar ningún registro válido de los archivos Excel seleccionados.",
            "error"
          );
          return;
        }

        const parts = [`${filesOk} archivo(s) Excel leído(s)`];
        parts.push(`${mergeRes.added} nuevo(s)`);
        if (mergeRes.updated > 0) parts.push(`${mergeRes.updated} actualizado(s)`);
        if (mergeRes.skipped > 0) parts.push(`${mergeRes.skipped} duplicado(s) omitido(s)`);
        if (filesFailed > 0) parts.push(`${filesFailed} archivo(s) no válido(s)`);

        showBanner(
          "researcher-feedback-banner",
          `Fusión completada: ${parts.join(", ")}.`,
          filesFailed > 0 ? "warning" : "success"
        );
      });
    }

    // Importar uno o varios archivos JSON y combinarlos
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
        let totalSkipped = 0;
        let totalErrors = 0;

        for (let i = 0; i < files.length; i++) {
          try {
            const text = await files[i].text();
            const res = WasonApp.Storage.importRecordsFromJson(text);
            if (res.ok) {
              totalAdded += res.added;
              totalUpdated += res.updated;
              totalSkipped += res.skipped || 0;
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

        if (totalErrors > 0 && totalAdded === 0 && totalUpdated === 0 && totalSkipped === 0) {
          showBanner(
            "researcher-feedback-banner",
            "No se pudo importar ningún registro válido de los archivos seleccionados.",
            "error"
          );
        } else {
          const parts = [`${totalAdded} nuevo(s)`, `${totalUpdated} actualizado(s)`];
          if (totalSkipped > 0) parts.push(`${totalSkipped} duplicado(s) omitido(s)`);
          if (totalErrors > 0) parts.push(`${totalErrors} archivo(s) con formato inválido`);
          showBanner(
            "researcher-feedback-banner",
            `Importación completada: ${parts.join(", ")}.`,
            totalErrors > 0 ? "warning" : "success"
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

    updateHeaderCount();
  }

  WasonApp.ResearcherPanel = {
    init,
    render,
    updateHeaderCount
  };
})(window);
