/**
 * cloud.js
 * Integración general "Trae tu propio Google Sheets" (Opción 1):
 * - Permite que cada investigador configure su propia URL de Google Apps Script.
 * - Genera un enlace personalizado (?cfg=...) para enviar a los participantes.
 * - Envía automáticamente los resultados por POST sin errores CORS
 *   (Content-Type: text/plain;charset=utf-8) y actualiza el estado de sincronización.
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  const CLOUD_CONFIG_KEY = "uned_wason_cloud_config_v1";

  /**
   * Código de Google Apps Script listo para pegar en cualquier Google Sheet
   * (Extensiones → Apps Script → Implementar → Aplicación web).
   */
  const APPS_SCRIPT_CODE = `/**
 * Google Apps Script — Receptor de datos para la Tarea de Selección de Wason (UNED)
 * Instrucciones:
 * 1. Abre tu Google Sheet -> Extensiones -> Apps Script.
 * 2. Borra el contenido y pega este código completo.
 * 3. Pulsa "Implementar" -> "Nueva implementación" -> Tipo: "Aplicación web".
 * 4. Ejecutar como: "Yo" | Quién tiene acceso: "Cualquier persona".
 * 5. Copia la URL generada (termina en /exec) y pégala en el Panel de Investigador.
 */

var HEADERS = [
  "Session_UUID",
  "Investigador",
  "ID_Participante",
  "Fecha_ISO",
  "Edad",
  "Sexo",
  "Nivel_Educativo",
  "Diseno_Experimental",
  "Orden_Bloques",
  "Orden_Tarjetas",
  "Abs_Presentacion",
  "Abs_Seleccion_Roles",
  "Abs_Seleccion_Etiquetas",
  "Abs_Patron",
  "Abs_Acierto_Logico",
  "Abs_RT_ms",
  "Abs_Just_p_E",
  "Abs_Just_nop_D",
  "Abs_Just_q_4",
  "Abs_Just_noq_7",
  "Fac_Presentacion",
  "Fac_Seleccion_Roles",
  "Fac_Seleccion_Etiquetas",
  "Fac_Patron",
  "Fac_Acierto_Logico",
  "Fac_RT_ms",
  "Fac_Just_p_Automovil",
  "Fac_Just_nop_Bicicleta",
  "Fac_Just_q_41",
  "Fac_Just_noq_16"
];

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureHeaders(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    var range = sheet.getRange(1, 1, 1, HEADERS.length);
    range.setFontWeight("bold");
    range.setBackground("#0f2942");
    range.setFontColor("#ffffff");
    sheet.setFrozenRows(1);
  }
}

function doGet() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  return jsonResponse({
    ok: true,
    service: "Wason UNED Receiver",
    sheetName: sheet.getName(),
    rows: sheet.getLastRow()
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var payload = JSON.parse(raw);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    ensureHeaders(sheet);

    // Prueba de conexión desde el Panel de Investigador
    if (payload.action === "test") {
      var testRow = [
        "TEST-" + new Date().getTime(),
        payload.researcherTag || "",
        "TEST_CONEXION",
        new Date().toISOString(),
        "", "", "", "Prueba de conexión OK", "", "",
        "", "", "", "", "", "", "", "", "", "",
        "", "", "", "", "", "", "", "", "", ""
      ];
      sheet.appendRow(testRow);
      return jsonResponse({
        ok: true,
        action: "test",
        sheetName: sheet.getName(),
        rowNumber: sheet.getLastRow()
      });
    }

    // Registro de participante (inserta o actualiza por Session_UUID)
    var rec = payload.record;
    if (!rec || !rec.sessionUuid) {
      return jsonResponse({ ok: false, error: "Registro inválido (falta sessionUuid)" });
    }

    var abs = rec.blocks && rec.blocks.abstract ? rec.blocks.abstract : null;
    var fac = rec.blocks && rec.blocks.facilitative ? rec.blocks.facilitative : null;

    var rowValues = [
      rec.sessionUuid,
      payload.researcherTag || rec.researcherTag || "",
      rec.participantId || "",
      rec.createdAt || new Date().toISOString(),
      rec.demographics ? rec.demographics.age : "",
      rec.demographics ? rec.demographics.sex : "",
      rec.demographics ? rec.demographics.education : "",
      rec.designLabel || rec.designMode || "",
      (rec.blockSequence || []).join(" -> "),
      rec.cardOrderMode === "random" ? "Aleatorizado" : "Fijo",
      abs ? (abs.cardPresentationOrder || []).join(" | ") : "",
      abs ? (abs.selectedRoles || []).join(", ") : "",
      abs ? (abs.selectedLabels || []).join(", ") : "",
      abs ? abs.patternLabel : "",
      abs ? (abs.isLogicalCorrect ? 1 : 0) : "",
      abs ? abs.reactionTimeMs : "",
      abs && abs.justifications ? (abs.justifications["p"] || "") : "",
      abs && abs.justifications ? (abs.justifications["no-p"] || "") : "",
      abs && abs.justifications ? (abs.justifications["q"] || "") : "",
      abs && abs.justifications ? (abs.justifications["no-q"] || "") : "",
      fac ? (fac.cardPresentationOrder || []).join(" | ") : "",
      fac ? (fac.selectedRoles || []).join(", ") : "",
      fac ? (fac.selectedLabels || []).join(", ") : "",
      fac ? fac.patternLabel : "",
      fac ? (fac.isLogicalCorrect ? 1 : 0) : "",
      fac ? fac.reactionTimeMs : "",
      fac && fac.justifications ? (fac.justifications["p"] || "") : "",
      fac && fac.justifications ? (fac.justifications["no-p"] || "") : "",
      fac && fac.justifications ? (fac.justifications["q"] || "") : "",
      fac && fac.justifications ? (fac.justifications["no-q"] || "") : ""
    ];

    // Buscar si ya existe Session_UUID en la columna A para actualizar en lugar de duplicar
    var lastRow = sheet.getLastRow();
    var targetRow = -1;
    if (lastRow > 1) {
      var uuids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < uuids.length; i++) {
        if (String(uuids[i][0]) === String(rec.sessionUuid)) {
          targetRow = i + 2;
          break;
        }
      }
    }

    if (targetRow > 0) {
      sheet.getRange(targetRow, 1, 1, rowValues.length).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
      targetRow = sheet.getLastRow();
    }

    return jsonResponse({
      ok: true,
      action: "upsert",
      sheetName: sheet.getName(),
      rowNumber: targetRow
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}`;

  /* =========================================================================
     Codificación segura Base64URL para enlaces compartibles (?cfg=...)
     ========================================================================= */

  function encodeBase64Url(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let binary = "";
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeBase64Url(str) {
    try {
      let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4 !== 0) b64 += "=";
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      return JSON.parse(json);
    } catch (_e) {
      return null;
    }
  }

  /* =========================================================================
     Validación y gestión de configuración local + por enlace URL
     ========================================================================= */

  function sanitizeUrl(url) {
    return String(url || "").replace(/[\s\u200B-\u200D\uFEFF]+/g, "");
  }

  /**
   * Valida si una URL es un endpoint válido de Google Apps Script Web App.
   * Acepta cuentas personales (/macros/s/.../exec), multi-cuenta (/macros/u/0/s/.../exec)
   * y cuentas educativas/Workspace (/a/macros/dominio/s/.../exec).
   * @param {string} url
   * @returns {{ valid: boolean, normalizedUrl?: string, reason?: string, isRawSheet?: boolean }}
   */
  function validateScriptUrl(url) {
    const cleaned = sanitizeUrl(url);
    if (!cleaned) {
      return { valid: false, reason: "Introduce la URL de tu aplicación web de Google Apps Script." };
    }
    if (/docs\.google\.com\/spreadsheets/i.test(cleaned)) {
      return {
        valid: false,
        isRawSheet: true,
        reason:
          "Has pegado el enlace directo de la hoja de Google Sheets. Para escribir datos desde la web debes desplegar el Apps Script (Extensiones → Apps Script → Implementar → Aplicación web) y pegar aquí la URL que empieza por https://script.google.com/… y termina en /exec."
      };
    }
    if (
      !/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/(?:u\/\d+\/)?)s\/[^/]+\/exec\/?(\?.*)?$/i.test(
        cleaned
      )
    ) {
      return {
        valid: false,
        reason:
          "La URL debe ser una aplicación web publicada de Google Apps Script (formato: https://script.google.com/macros/s/.../exec)."
      };
    }
    return { valid: true, normalizedUrl: cleaned };
  }

  /**
   * Lee la configuración guardada localmente por el investigador en este navegador.
   * @returns {{ scriptUrl: string, researcherTag: string }}
   */
  function getLocalConfig() {
    try {
      const raw = global.localStorage.getItem(CLOUD_CONFIG_KEY);
      if (!raw) return { scriptUrl: "", researcherTag: "" };
      const parsed = JSON.parse(raw);
      return {
        scriptUrl: typeof parsed.scriptUrl === "string" ? parsed.scriptUrl : "",
        researcherTag: typeof parsed.researcherTag === "string" ? parsed.researcherTag : ""
      };
    } catch (_e) {
      return { scriptUrl: "", researcherTag: "" };
    }
  }

  /**
   * Guarda la configuración de Google Sheets del investigador en localStorage.
   * @param {{ scriptUrl: string, researcherTag: string }} cfg
   */
  function saveLocalConfig(cfg) {
    global.localStorage.setItem(
      CLOUD_CONFIG_KEY,
      JSON.stringify({
        scriptUrl: sanitizeUrl(cfg.scriptUrl),
        researcherTag: (cfg.researcherTag || "").trim()
      })
    );
  }

  function clearLocalConfig() {
    global.localStorage.removeItem(CLOUD_CONFIG_KEY);
  }

  /**
   * Lee la configuración recibida a través de la URL (?cfg=... o ?sheet=...)
   * cuando un participante abre un enlace compartido por un investigador.
   * @returns {{ scriptUrl: string, researcherTag: string, fromUrl: boolean } | null}
   */
  function getUrlConfig() {
    try {
      if (!global.location || !global.location.search) return null;
      const params = new URLSearchParams(global.location.search);
      const cfgParam = params.get("cfg");
      if (cfgParam) {
        const decoded = decodeBase64Url(cfgParam);
        if (decoded && decoded.u && validateScriptUrl(decoded.u).valid) {
          return {
            scriptUrl: decoded.u,
            researcherTag: decoded.r || "",
            fromUrl: true
          };
        }
      }
      const sheetParam = params.get("sheet");
      if (sheetParam && validateScriptUrl(sheetParam).valid) {
        return {
          scriptUrl: sheetParam,
          researcherTag: params.get("inv") || "",
          fromUrl: true
        };
      }
      return null;
    } catch (_e) {
      return null;
    }
  }

  /**
   * Devuelve la configuración activa para enviar datos:
   * prioriza el enlace compartido (?cfg=...) si existe, si no usa la configuración local.
   * @returns {{ scriptUrl: string, researcherTag: string, source: "url"|"local"|"none" }}
   */
  function getActiveConfig() {
    const fromUrl = getUrlConfig();
    if (fromUrl && fromUrl.scriptUrl) {
      return {
        scriptUrl: fromUrl.scriptUrl,
        researcherTag: fromUrl.researcherTag,
        source: "url"
      };
    }
    const local = getLocalConfig();
    if (local.scriptUrl) {
      return {
        scriptUrl: local.scriptUrl,
        researcherTag: local.researcherTag,
        source: "local"
      };
    }
    return { scriptUrl: "", researcherTag: "", source: "none" };
  }

  /**
   * Construye el enlace personalizado para compartir con los participantes.
   * @param {string} scriptUrl
   * @param {string} researcherTag
   * @returns {{ url: string, isLocalFile: boolean }}
   */
  function buildShareableLink(scriptUrl, researcherTag) {
    const payload = { u: scriptUrl.trim() };
    if (researcherTag && researcherTag.trim()) {
      payload.r = researcherTag.trim();
    }
    const token = encodeBase64Url(payload);
    const isLocalFile = global.location && global.location.protocol === "file:";
    const baseUrl = isLocalFile
      ? "https://jmpinha.github.io/pec-desarrollo2/"
      : global.location.origin + global.location.pathname;
    return {
      url: `${baseUrl}?cfg=${token}`,
      isLocalFile
    };
  }

  /* =========================================================================
     Envío HTTP (POST sin preflight CORS) a Google Apps Script
     ========================================================================= */

  /**
   * Ejecuta un POST compatible con CORS contra Google Apps Script.
   * Usar text/plain evita el preflight OPTIONS que Apps Script no soporta.
   * @param {string} scriptUrl
   * @param {Object} bodyObj
   * @returns {Promise<{ ok: boolean, data?: Object, error?: string }>}
   */
  async function postToAppsScript(scriptUrl, bodyObj) {
    const check = validateScriptUrl(scriptUrl);
    if (!check.valid) {
      return { ok: false, error: check.reason };
    }

    try {
      const response = await fetch(check.normalizedUrl || scriptUrl, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=utf-8"
        },
        body: JSON.stringify(bodyObj),
        redirect: "follow"
      });

      const text = await response.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch (_e) {
        parsed = null;
      }

      if (parsed && parsed.ok) {
        return { ok: true, data: parsed };
      }

      if (parsed && parsed.error) {
        return { ok: false, error: parsed.error };
      }

      if (/doPost/i.test(text)) {
        return {
          ok: false,
          error:
            "Google Apps Script responde «Función de script no encontrada: doPost». Pega y guarda (Ctrl+S) el código completo en Apps Script y crea una Nueva implementación (o actualiza a una Nueva versión)."
        };
      }

      return {
        ok: false,
        error:
          "El script respondió sin JSON válido (verifica que esté publicado como «Aplicación web» con acceso para «Cualquier persona»)."
      };
    } catch (err) {
      return {
        ok: false,
        error:
          "No se pudo conectar con Google Apps Script (" +
          (err && err.message ? err.message : "error de red") +
          "). Comprueba tu conexión a internet y los permisos del despliegue."
      };
    }
  }

  /**
   * Envía una fila de prueba para verificar que el Google Sheet recibe datos correctamente.
   * @param {string} scriptUrl
   * @param {string} researcherTag
   */
  async function testConnection(scriptUrl, researcherTag) {
    return postToAppsScript(scriptUrl, {
      action: "test",
      researcherTag: (researcherTag || "").trim()
    });
  }

  /**
   * Envía o actualiza el registro de un participante en el Google Sheet activo
   * y actualiza el estado cloudSync en localStorage.
   * @param {Object} record
   */
  async function syncRecord(record) {
    const active = getActiveConfig();
    if (!active.scriptUrl) {
      return { ok: false, skipped: true };
    }

    const res = await postToAppsScript(active.scriptUrl, {
      action: "upsert",
      researcherTag: active.researcherTag || record.researcherTag || "",
      record: record
    });

    record.cloudSync = res.ok
      ? {
          status: "synced",
          syncedAt: new Date().toISOString(),
          rowNumber: res.data ? res.data.rowNumber : null,
          sheetName: res.data ? res.data.sheetName : null
        }
      : {
          status: "error",
          attemptedAt: new Date().toISOString(),
          error: res.error || "Error desconocido"
        };

    if (WasonApp.Storage && typeof WasonApp.Storage.upsertRecord === "function") {
      WasonApp.Storage.upsertRecord(record);
    }

    return res;
  }

  /**
   * Reintenta enviar todos los registros locales que aún no estén sincronizados.
   */
  async function syncAllPending() {
    const active = getActiveConfig();
    if (!active.scriptUrl) {
      return { ok: false, error: "No hay ninguna URL de Google Sheets configurada." };
    }

    const records = WasonApp.Storage.getRecords();
    const pending = records.filter(
      (r) => !r.cloudSync || r.cloudSync.status !== "synced"
    );

    let synced = 0;
    let failed = 0;

    for (let i = 0; i < pending.length; i++) {
      const res = await syncRecord(pending[i]);
      if (res.ok) synced++;
      else failed++;
    }

    return { ok: failed === 0, total: pending.length, synced, failed };
  }

  WasonApp.Cloud = {
    APPS_SCRIPT_CODE,
    validateScriptUrl,
    getLocalConfig,
    saveLocalConfig,
    clearLocalConfig,
    getUrlConfig,
    getActiveConfig,
    buildShareableLink,
    testConnection,
    syncRecord,
    syncAllPending
  };
})(window);
