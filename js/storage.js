/**
 * storage.js
 * Gestión de persistencia en localStorage, autogeneración de códigos de sujeto,
 * contrabalanceo automático y exportación a CSV (compatible con Excel UTF-8 BOM) y JSON.
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  const STORAGE_KEYS = {
    RECORDS: "uned_wason_records_v1",
    COUNTERBALANCE_INDEX: "uned_wason_counterbalance_idx_v1"
  };

  /**
   * Obtiene todos los registros de participantes almacenados en localStorage.
   * @returns {Array<Object>}
   */
  function getRecords() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEYS.RECORDS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.error("Error leyendo registros de localStorage:", err);
      return [];
    }
  }

  /**
   * Guarda el array completo de registros en localStorage.
   * @param {Array<Object>} records
   */
  function saveRecords(records) {
    try {
      global.localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records));
    } catch (err) {
      console.error("Error guardando registros en localStorage:", err);
    }
  }

  /**
   * Inserta o actualiza un registro de sesión por su sessionUuid.
   * Permite guardar de forma incremental tras completar cada bloque.
   * @param {Object} sessionRecord
   */
  function upsertRecord(sessionRecord) {
    const records = getRecords();
    const idx = records.findIndex((r) => r.sessionUuid === sessionRecord.sessionUuid);
    if (idx >= 0) {
      records[idx] = sessionRecord;
    } else {
      records.push(sessionRecord);
    }
    saveRecords(records);
  }

  /**
   * Borra toda la base de datos local y reinicia el índice de contrabalanceo.
   */
  function clearAll() {
    global.localStorage.removeItem(STORAGE_KEYS.RECORDS);
    global.localStorage.removeItem(STORAGE_KEYS.COUNTERBALANCE_INDEX);
  }

  /**
   * Genera un código de participante anónimo y aleatorio (p. ej. S-7K4M9)
   * usando caracteres sin ambigüedad visual (sin 0/O ni 1/I) para evitar
   * colisiones al unir Excels de distintos participantes remotos.
   * @returns {string}
   */
  function getNextParticipantId() {
    const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    const length = 5;
    const existingIds = new Set(
      getRecords().map((rec) => String(rec.participantId || "").trim().toUpperCase())
    );

    function generateCandidate() {
      let code = "S-";
      if (global.crypto && typeof global.crypto.getRandomValues === "function") {
        const buf = new Uint32Array(length);
        global.crypto.getRandomValues(buf);
        for (let i = 0; i < length; i++) {
          code += alphabet[buf[i] % alphabet.length];
        }
      } else {
        for (let i = 0; i < length; i++) {
          code += alphabet[Math.floor(Math.random() * alphabet.length)];
        }
      }
      return code;
    }

    let candidate = generateCandidate();
    let attempts = 0;
    while (existingIds.has(candidate) && attempts < 20) {
      candidate = generateCandidate();
      attempts++;
    }
    return candidate;
  }

  /**
   * Devuelve el orden que corresponde al siguiente participante en modo Contrabalanceado.
   * 0 (par) -> Orden A (Abstracta -> Facilitadora)
   * 1 (impar) -> Orden B (Facilitadora -> Abstracta)
   * @returns {{ orderCode: string, sequence: string[], label: string }}
   */
  function peekNextCounterbalancedOrder() {
    const raw = global.localStorage.getItem(STORAGE_KEYS.COUNTERBALANCE_INDEX);
    let idx;
    if (raw === null) {
      idx = Math.random() < 0.5 ? 0 : 1;
      try {
        global.localStorage.setItem(STORAGE_KEYS.COUNTERBALANCE_INDEX, String(idx));
      } catch (_e) {}
    } else {
      idx = parseInt(raw, 10) || 0;
    }
    if (idx % 2 === 0) {
      return {
        orderCode: "A",
        sequence: ["abstract", "facilitative"],
        label: "Abstracta → Facilitadora"
      };
    }
    return {
      orderCode: "B",
      sequence: ["facilitative", "abstract"],
      label: "Facilitadora → Abstracta"
    };
  }

  /**
   * Avanza el contador de contrabalanceo tras iniciar una sesión en modo automático.
   */
  function advanceCounterbalanceIndex() {
    const raw = global.localStorage.getItem(STORAGE_KEYS.COUNTERBALANCE_INDEX);
    const idx = raw ? parseInt(raw, 10) || 0 : 0;
    global.localStorage.setItem(STORAGE_KEYS.COUNTERBALANCE_INDEX, String(idx + 1));
  }

  /**
   * Escapa un valor para CSV separado por punto y coma (;).
   * @param {*} val
   * @returns {string}
   */
  function csvEscape(val) {
    if (val === null || val === undefined) return "";
    const str = String(val).replace(/\r?\n/g, " ").trim();
    if (str.includes(";") || str.includes('"') || str.includes("\n")) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  /**
   * Construye el contenido CSV con BOM UTF-8 para abrir directamente en Excel.
   * @param {Array<Object>} records
   * @returns {string}
   */
  function buildCsv(records) {
    const headers = [
      "ID_Participante",
      "Fecha_ISO",
      "Edad",
      "Sexo",
      "Nivel_Educativo",
      "Diseno_Experimental",
      "Orden_Bloques",
      "Orden_Tarjetas",
      // Bloque Abstracto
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
      // Bloque Facilitador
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

    const rows = [headers.map(csvEscape).join(";")];

    records.forEach((rec) => {
      const abs = rec.blocks && rec.blocks.abstract ? rec.blocks.abstract : null;
      const fac = rec.blocks && rec.blocks.facilitative ? rec.blocks.facilitative : null;

      const row = [
        rec.participantId,
        rec.createdAt,
        rec.demographics ? rec.demographics.age : "",
        rec.demographics ? rec.demographics.sex : "",
        rec.demographics ? rec.demographics.education : "",
        rec.designLabel || rec.designMode,
        (rec.blockSequence || []).join(" -> "),
        rec.cardOrderMode === "random" ? "Aleatorizado" : "Fijo",
        // Abstracta
        abs ? (abs.cardPresentationOrder || []).join(" | ") : "",
        abs ? (abs.selectedRoles || []).join(", ") : "",
        abs ? (abs.selectedLabels || []).join(", ") : "",
        abs ? abs.patternLabel : "",
        abs ? (abs.isLogicalCorrect ? "1" : "0") : "",
        abs ? abs.reactionTimeMs : "",
        abs && abs.justifications ? abs.justifications["p"] || "" : "",
        abs && abs.justifications ? abs.justifications["no-p"] || "" : "",
        abs && abs.justifications ? abs.justifications["q"] || "" : "",
        abs && abs.justifications ? abs.justifications["no-q"] || "" : "",
        // Facilitadora
        fac ? (fac.cardPresentationOrder || []).join(" | ") : "",
        fac ? (fac.selectedRoles || []).join(", ") : "",
        fac ? (fac.selectedLabels || []).join(", ") : "",
        fac ? fac.patternLabel : "",
        fac ? (fac.isLogicalCorrect ? "1" : "0") : "",
        fac ? fac.reactionTimeMs : "",
        fac && fac.justifications ? fac.justifications["p"] || "" : "",
        fac && fac.justifications ? fac.justifications["no-p"] || "" : "",
        fac && fac.justifications ? fac.justifications["q"] || "" : "",
        fac && fac.justifications ? fac.justifications["no-q"] || "" : ""
      ];

      rows.push(row.map(csvEscape).join(";"));
    });

    // BOM UTF-8 para garantizar tildes y eñes correctas en Microsoft Excel
    return "\uFEFF" + rows.join("\r\n");
  }

  /**
   * Dispara la descarga de un archivo generado en memoria.
   * @param {string} filename
   * @param {string} content
   * @param {string} mimeType
   */
  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /**
   * Exporta los registros actuales en CSV (; + BOM UTF-8).
   */
  function exportCsv() {
    const records = getRecords();
    const stamp = new Date().toISOString().slice(0, 10);
    const csv = buildCsv(records);
    triggerDownload(`wason_uned_datos_${stamp}.csv`, csv, "text/csv;charset=utf-8;");
  }

  /**
   * Exporta los registros actuales en JSON formateado.
   */
  function exportJson() {
    const records = getRecords();
    const stamp = new Date().toISOString().slice(0, 10);
    const payload = {
      protocol: "Tarea de Selección de Wason — UNED (Psicología del Desarrollo II)",
      exportedAt: new Date().toISOString(),
      totalParticipants: records.length,
      records: records
    };
    triggerDownload(
      `wason_uned_datos_${stamp}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8;"
    );
  }

  /**
   * Exporta una única sesión de participante en JSON (Opción 3: entrega manual).
   * @param {Object} sessionRecord
   */
  function exportSingleSessionJson(sessionRecord) {
    if (!sessionRecord) return;
    const safeId = (sessionRecord.participantId || "sesion").replace(/[^a-zA-Z0-9_-]/g, "_");
    const stamp = new Date().toISOString().slice(0, 10);
    const payload = {
      protocol: "Tarea de Selección de Wason — UNED (Psicología del Desarrollo II)",
      exportedAt: new Date().toISOString(),
      totalParticipants: 1,
      records: [sessionRecord]
    };
    triggerDownload(
      `wason_sesion_${safeId}_${stamp}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8;"
    );
  }

  /**
   * Normaliza un bloque experimental para comparar igualdad estructural.
   * @param {Object|null|undefined} b
   * @returns {Object|null}
   */
  function normalizeBlockForCompare(b) {
    if (!b || typeof b !== "object") return null;
    const just = b.justifications || {};
    return {
      conditionId: b.conditionId || "",
      conditionName: b.conditionName || "",
      blockPosition: b.blockPosition || 0,
      cardPresentationOrder: Array.isArray(b.cardPresentationOrder) ? b.cardPresentationOrder : [],
      selectedRoles: Array.isArray(b.selectedRoles) ? b.selectedRoles : [],
      selectedLabels: Array.isArray(b.selectedLabels) ? b.selectedLabels : [],
      patternCode: b.patternCode || "",
      patternLabel: b.patternLabel || "",
      isLogicalCorrect: Boolean(b.isLogicalCorrect),
      reactionTimeMs: typeof b.reactionTimeMs === "number" ? b.reactionTimeMs : null,
      justifications: {
        p: just["p"] || "",
        "no-p": just["no-p"] || "",
        q: just["q"] || "",
        "no-q": just["no-q"] || ""
      }
    };
  }

  /**
   * Serializa los campos relevantes de un registro ignorando metadatos transitorios
   * para detectar duplicados exactos durante la fusión.
   * @param {Object} rec
   * @returns {string}
   */
  function normalizeRecordForCompare(rec) {
    const demo = rec.demographics || {};
    const blocks = rec.blocks || {};
    return JSON.stringify({
      sessionUuid: rec.sessionUuid || "",
      participantId: rec.participantId || "",
      createdAt: rec.createdAt || "",
      demographics: {
        age: typeof demo.age === "number" ? demo.age : null,
        sex: demo.sex || "",
        education: demo.education || ""
      },
      designMode: rec.designMode || "",
      designLabel: rec.designLabel || "",
      blockSequence: Array.isArray(rec.blockSequence) ? rec.blockSequence : [],
      cardOrderMode: rec.cardOrderMode || "fixed",
      blocks: {
        abstract: normalizeBlockForCompare(blocks.abstract),
        facilitative: normalizeBlockForCompare(blocks.facilitative)
      }
    });
  }

  /**
   * Fusiona un array de registros de participantes con los existentes en localStorage,
   * deduplicando por sessionUuid y omitiendo duplicados idénticos o menos completos.
   * @param {Array<Object>} incoming
   * @returns {{ ok: boolean, added: number, updated: number, skipped: number, error?: string }}
   */
  function mergeRecords(incoming) {
    if (!Array.isArray(incoming)) {
      return {
        ok: false,
        added: 0,
        updated: 0,
        skipped: 0,
        error: "El formato de los registros entrantes no es válido."
      };
    }

    const existing = getRecords();
    const byUuid = new Map();
    existing.forEach((r, idx) => byUuid.set(r.sessionUuid, idx));

    let added = 0;
    let updated = 0;
    let skipped = 0;

    incoming.forEach((item) => {
      if (!item || typeof item !== "object" || !item.sessionUuid || !item.participantId) {
        skipped++;
        return;
      }
      if (byUuid.has(item.sessionUuid)) {
        const idx = byUuid.get(item.sessionUuid);
        const prevBlocks = existing[idx].blocks ? Object.keys(existing[idx].blocks).length : 0;
        const nextBlocks = item.blocks ? Object.keys(item.blocks).length : 0;
        if (nextBlocks < prevBlocks) {
          skipped++;
        } else if (
          nextBlocks === prevBlocks &&
          normalizeRecordForCompare(existing[idx]) === normalizeRecordForCompare(item)
        ) {
          skipped++;
        } else {
          existing[idx] = item;
          updated++;
        }
      } else {
        byUuid.set(item.sessionUuid, existing.length);
        existing.push(item);
        added++;
      }
    });

    saveRecords(existing);
    return { ok: true, added, updated, skipped };
  }

  /**
   * Importa y combina registros desde un texto JSON (exportación completa,
   * archivo de sesión individual o array de registros), evitando duplicados por sessionUuid.
   * @param {string} jsonText
   * @returns {{ ok: boolean, added: number, updated: number, skipped: number, error?: string }}
   */
  function importRecordsFromJson(jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      let incoming = [];

      if (Array.isArray(parsed)) {
        incoming = parsed;
      } else if (parsed && Array.isArray(parsed.records)) {
        incoming = parsed.records;
      } else if (parsed && parsed.sessionUuid && parsed.participantId) {
        incoming = [parsed];
      } else {
        return {
          ok: false,
          added: 0,
          updated: 0,
          skipped: 0,
          error: "El archivo JSON no tiene un formato válido de registros de Wason."
        };
      }

      return mergeRecords(incoming);
    } catch (_err) {
      return {
        ok: false,
        added: 0,
        updated: 0,
        skipped: 0,
        error: "No se pudo leer el archivo JSON. Comprueba que no esté dañado."
      };
    }
  }

  WasonApp.Storage = {
    getRecords,
    upsertRecord,
    clearAll,
    getNextParticipantId,
    peekNextCounterbalancedOrder,
    advanceCounterbalanceIndex,
    exportCsv,
    exportJson,
    exportSingleSessionJson,
    mergeRecords,
    importRecordsFromJson
  };
})(window);
