/**
 * excel.js
 * Generador nativo de libros Microsoft Excel (.xlsx / Office Open XML) en
 * JavaScript puro, sin dependencias externas y 100% funcional offline (file://).
 *
 * Genera un libro con dos hojas:
 *  1. "Datos_Participantes": registro completo por participante (sociodemográficos,
 *     diseño, selecciones, patrón clasificado, acierto numérico 1/0, TR en ms y
 *     las 4+4 justificaciones de entrevista dirigida).
 *  2. "Resumen_Estadistico": métricas agregadas en vivo (% aciertos Abstracta vs.
 *     Facilitadora, TR medio y distribución de patrones lógicos).
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  /* =========================================================================
     1. Utilidades XML y direcciones de celdas Excel
     ========================================================================= */

  /**
   * Escapa caracteres especiales XML y elimina caracteres de control no válidos
   * en XML 1.0 para garantizar que Excel nunca reporte un archivo dañado.
   * @param {*} val
   * @returns {string}
   */
  function xmlEscape(val) {
    return String(val === null || val === undefined ? "" : val)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  /**
   * Convierte un índice de columna base 0 en letra de Excel (0 -> A, 26 -> AA).
   * @param {number} index
   * @returns {string}
   */
  function colToLetter(index) {
    let n = index + 1;
    let letters = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      letters = String.fromCharCode(65 + rem) + letters;
      n = Math.floor((n - 1) / 26);
    }
    return letters;
  }

  /**
   * Construye el XML de una celda individual.
   * @param {number} rowIdx - Fila base 1.
   * @param {number} colIdx - Columna base 0.
   * @param {*} value
   * @param {number} styleId - Índice de cellXf en styles.xml.
   * @returns {string}
   */
  function buildCellXml(rowIdx, colIdx, value, styleId) {
    const ref = colToLetter(colIdx) + rowIdx;
    const sAttr = styleId ? ` s="${styleId}"` : "";

    if (value === null || value === undefined || value === "") {
      return `<c r="${ref}"${sAttr}/>`;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      return `<c r="${ref}"${sAttr}><v>${value}</v></c>`;
    }

    return `<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
  }

  /**
   * Construye el XML completo de una hoja de cálculo.
   * @param {Array<Array<{ v: *, s?: number } | *>>} rows
   * @param {number[]} colWidths
   * @param {boolean} enableAutoFilter
   * @returns {string}
   */
  function buildWorksheetXml(rows, colWidths, enableAutoFilter) {
    const colsXml = colWidths
      .map(
        (w, idx) =>
          `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
      )
      .join("");

    const rowsXml = rows
      .map((row, rIdx) => {
        const rowNum = rIdx + 1;
        const heightAttr = rIdx === 0 ? ' ht="26" customHeight="1"' : "";
        const cellsXml = row
          .map((cell, cIdx) => {
            if (cell && typeof cell === "object" && "v" in cell) {
              return buildCellXml(rowNum, cIdx, cell.v, cell.s || 0);
            }
            const defaultStyle = rIdx === 0 ? 1 : typeof cell === "number" ? 3 : 2;
            return buildCellXml(rowNum, cIdx, cell, defaultStyle);
          })
          .join("");
        return `<row r="${rowNum}"${heightAttr}>${cellsXml}</row>`;
      })
      .join("");

    const lastCol = colToLetter(Math.max(0, colWidths.length - 1));
    const lastRow = Math.max(1, rows.length);
    const autoFilterXml = enableAutoFilter
      ? `<autoFilter ref="A1:${lastCol}${lastRow}"/>`
      : "";

    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      `<cols>${colsXml}</cols>` +
      `<sheetData>${rowsXml}</sheetData>` +
      autoFilterXml +
      `</worksheet>`
    );
  }

  /* =========================================================================
     2. Empaquetador ZIP estándar (método STORE sin compresión + CRC-32 IEEE)
     ========================================================================= */

  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  /**
   * Empaqueta un array de archivos { name, content } en un Uint8Array ZIP válido.
   * @param {Array<{ name: string, content: string }>} files
   * @returns {Uint8Array}
   */
  function createZipBuffer(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach((file) => {
      const nameBytes = encoder.encode(file.name);
      const dataBytes = encoder.encode(file.content);
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 bytes + filename)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true); // Signature
      lv.setUint16(4, 20, true); // Version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, 0, true); // Compression: STORE
      lv.setUint16(10, 0, true); // Mod time
      lv.setUint16(12, 0, true); // Mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true); // Extra len
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, dataBytes);

      // Central directory header (46 bytes + filename)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true); // Signature
      cv.setUint16(4, 20, true); // Version made by
      cv.setUint16(6, 20, true); // Version needed
      cv.setUint16(8, 0x0800, true); // UTF-8 flag
      cv.setUint16(10, 0, true); // Compression: STORE
      cv.setUint16(12, 0, true); // Mod time
      cv.setUint16(14, 0, true); // Mod date
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true); // Extra len
      cv.setUint16(32, 0, true); // Comment len
      cv.setUint16(34, 0, true); // Disk number
      cv.setUint16(36, 0, true); // Internal attrs
      cv.setUint32(38, 0, true); // External attrs
      cv.setUint32(42, offset, true); // Relative offset of local header
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    });

    const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);

    // End of central directory record (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const output = new Uint8Array(totalLen);
    let cursor = 0;

    localParts.forEach((p) => {
      output.set(p, cursor);
      cursor += p.length;
    });
    centralParts.forEach((p) => {
      output.set(p, cursor);
      cursor += p.length;
    });
    output.set(eocd, cursor);

    return output;
  }

  /* =========================================================================
     3. Construcción de las hojas del protocolo Wason UNED
     ========================================================================= */

  function buildParticipantsSheet(records) {
    const headers = [
      "ID Participante",
      "Fecha y Hora",
      "Edad",
      "Sexo",
      "Nivel Educativo",
      "Diseño Experimental",
      "Orden Bloques",
      "Orden Tarjetas",
      "Abs · Orden Presentado",
      "Abs · Selección (Roles)",
      "Abs · Selección (Tarjetas)",
      "Abs · Patrón Clasificado",
      "Abs · Acierto (1/0)",
      "Abs · TR (ms)",
      "Abs · Justificación p (E)",
      "Abs · Justificación no-p (D)",
      "Abs · Justificación q (4)",
      "Abs · Justificación no-q (7)",
      "Fac · Orden Presentado",
      "Fac · Selección (Roles)",
      "Fac · Selección (Tarjetas)",
      "Fac · Patrón Clasificado",
      "Fac · Acierto (1/0)",
      "Fac · TR (ms)",
      "Fac · Justificación p (Automóvil)",
      "Fac · Justificación no-p (Bicicleta)",
      "Fac · Justificación q (41 años)",
      "Fac · Justificación no-q (16 años)",
      "UUID Sesión"
    ];

    const colWidths = [
      16, 20, 8, 16, 24, 34, 22, 14,
      26, 18, 20, 36, 16, 14, 30, 30, 30, 30,
      30, 18, 24, 36, 16, 14, 30, 30, 30, 30,
      24
    ];

    const rows = [headers];

    records.forEach((rec) => {
      const abs = rec.blocks && rec.blocks.abstract ? rec.blocks.abstract : null;
      const fac = rec.blocks && rec.blocks.facilitative ? rec.blocks.facilitative : null;

      let formattedDate = rec.createdAt || "";
      try {
        if (rec.createdAt) {
          formattedDate = new Date(rec.createdAt).toLocaleString("es-ES");
        }
      } catch (_e) {
        // Mantener ISO original si falla
      }

      rows.push([
        rec.participantId || "",
        formattedDate,
        rec.demographics && typeof rec.demographics.age === "number" ? rec.demographics.age : "",
        rec.demographics ? rec.demographics.sex : "",
        rec.demographics ? rec.demographics.education : "",
        rec.designLabel || rec.designMode || "",
        (rec.blockSequence || []).map((c) => (c === "abstract" ? "Abstracta" : "Facilitadora")).join(" → "),
        rec.cardOrderMode === "random" ? "Aleatorizado" : "Fijo",
        // Bloque Abstracto
        abs ? (abs.cardPresentationOrder || []).join(" | ") : "",
        abs ? (abs.selectedRoles || []).join(", ") : "",
        abs ? (abs.selectedLabels || []).join(", ") : "",
        abs ? abs.patternLabel : "",
        abs ? (abs.isLogicalCorrect ? 1 : 0) : "",
        abs && typeof abs.reactionTimeMs === "number" ? abs.reactionTimeMs : "",
        abs && abs.justifications ? abs.justifications["p"] || "" : "",
        abs && abs.justifications ? abs.justifications["no-p"] || "" : "",
        abs && abs.justifications ? abs.justifications["q"] || "" : "",
        abs && abs.justifications ? abs.justifications["no-q"] || "" : "",
        // Bloque Facilitador
        fac ? (fac.cardPresentationOrder || []).join(" | ") : "",
        fac ? (fac.selectedRoles || []).join(", ") : "",
        fac ? (fac.selectedLabels || []).join(", ") : "",
        fac ? fac.patternLabel : "",
        fac ? (fac.isLogicalCorrect ? 1 : 0) : "",
        fac && typeof fac.reactionTimeMs === "number" ? fac.reactionTimeMs : "",
        fac && fac.justifications ? fac.justifications["p"] || "" : "",
        fac && fac.justifications ? fac.justifications["no-p"] || "" : "",
        fac && fac.justifications ? fac.justifications["q"] || "" : "",
        fac && fac.justifications ? fac.justifications["no-q"] || "" : "",
        rec.sessionUuid || ""
      ]);
    });

    return buildWorksheetXml(rows, colWidths, true);
  }

  function buildSummarySheet(records) {
    const patterns = [
      "Acierto lógico (p + no-q)",
      "Sesgo de emparejamiento / verificación (p + q)",
      "Solo p",
      "Todas las cartas",
      "Otro patrón"
    ];

    const absCounts = { total: 0, correct: 0, rtSum: 0, byPattern: {} };
    const facCounts = { total: 0, correct: 0, rtSum: 0, byPattern: {} };
    patterns.forEach((p) => {
      absCounts.byPattern[p] = 0;
      facCounts.byPattern[p] = 0;
    });

    records.forEach((rec) => {
      const abs = rec.blocks && rec.blocks.abstract;
      if (abs) {
        absCounts.total++;
        if (abs.isLogicalCorrect) absCounts.correct++;
        if (typeof abs.reactionTimeMs === "number") absCounts.rtSum += abs.reactionTimeMs;
        if (abs.patternLabel in absCounts.byPattern) absCounts.byPattern[abs.patternLabel]++;
      }

      const fac = rec.blocks && rec.blocks.facilitative;
      if (fac) {
        facCounts.total++;
        if (fac.isLogicalCorrect) facCounts.correct++;
        if (typeof fac.reactionTimeMs === "number") facCounts.rtSum += fac.reactionTimeMs;
        if (fac.patternLabel in facCounts.byPattern) facCounts.byPattern[fac.patternLabel]++;
      }
    });

    const rows = [
      ["Indicador / Métrica", "Condición Abstracta", "Condición Facilitadora"],
      [
        "Participantes evaluados (N)",
        { v: absCounts.total, s: 3 },
        { v: facCounts.total, s: 3 }
      ],
      [
        "Aciertos lógicos (p + no-q)",
        { v: absCounts.correct, s: 3 },
        { v: facCounts.correct, s: 3 }
      ],
      [
        "Porcentaje de aciertos",
        absCounts.total > 0 ? { v: absCounts.correct / absCounts.total, s: 5 } : { v: "—", s: 2 },
        facCounts.total > 0 ? { v: facCounts.correct / facCounts.total, s: 5 } : { v: "—", s: 2 }
      ],
      [
        "Tiempo de reacción medio (ms)",
        absCounts.total > 0 ? { v: Math.round(absCounts.rtSum / absCounts.total), s: 3 } : { v: "—", s: 2 },
        facCounts.total > 0 ? { v: Math.round(facCounts.rtSum / facCounts.total), s: 3 } : { v: "—", s: 2 }
      ],
      ["", "", ""],
      [
        { v: "Distribución de patrones de respuesta", s: 4 },
        { v: "Abstracta (n)", s: 4 },
        { v: "Facilitadora (n)", s: 4 }
      ]
    ];

    patterns.forEach((p) => {
      rows.push([
        p,
        { v: absCounts.byPattern[p], s: 3 },
        { v: facCounts.byPattern[p], s: 3 }
      ]);
    });

    return buildWorksheetXml(rows, [46, 24, 24], false);
  }

  function buildStylesXml() {
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="3">` +
      `<font><sz val="11"/><color rgb="FF111827"/><name val="Calibri"/></font>` +
      `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
      `<font><b/><sz val="11"/><color rgb="FF0F2942"/><name val="Calibri"/></font>` +
      `</fonts>` +
      `<fills count="4">` +
      `<fill><patternFill patternType="none"/></fill>` +
      `<fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FF0F2942"/><bgColor indexed="64"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/><bgColor indexed="64"/></patternFill></fill>` +
      `</fills>` +
      `<borders count="2">` +
      `<border><left/><right/><top/><bottom/><diagonal/></border>` +
      `<border>` +
      `<left style="thin"><color rgb="FFCBD5E1"/></left>` +
      `<right style="thin"><color rgb="FFCBD5E1"/></right>` +
      `<top style="thin"><color rgb="FFCBD5E1"/></top>` +
      `<bottom style="thin"><color rgb="FFCBD5E1"/></bottom>` +
      `<diagonal/>` +
      `</border>` +
      `</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="6">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
      `<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>` +
      `<xf numFmtId="10" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="top"/></xf>` +
      `</cellXfs>` +
      `</styleSheet>`
    );
  }

  /**
   * Construye el archivo .xlsx binario (Uint8Array) a partir de los registros.
   * @param {Array<Object>} records
   * @returns {Uint8Array}
   */
  function buildWorkbookBytes(records) {
    const files = [
      {
        name: "[Content_Types].xml",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
          `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
          `</Types>`
      },
      {
        name: "_rels/.rels",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
          `</Relationships>`
      },
      {
        name: "xl/workbook.xml",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
          `<sheets>` +
          `<sheet name="Datos_Participantes" sheetId="1" r:id="rId1"/>` +
          `<sheet name="Resumen_Estadistico" sheetId="2" r:id="rId2"/>` +
          `</sheets>` +
          `</workbook>`
      },
      {
        name: "xl/_rels/workbook.xml.rels",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>` +
          `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
          `</Relationships>`
      },
      {
        name: "xl/styles.xml",
        content: buildStylesXml()
      },
      {
        name: "xl/worksheets/sheet1.xml",
        content: buildParticipantsSheet(records)
      },
      {
        name: "xl/worksheets/sheet2.xml",
        content: buildSummarySheet(records)
      }
    ];

    return createZipBuffer(files);
  }

  /**
   * Dispara la descarga en el navegador de un buffer binario como archivo .xlsx.
   * @param {Uint8Array} bytes
   * @param {string} filename
   */
  function downloadBytes(bytes, filename) {
    const blob = new Blob([bytes], { type: XLSX_MIME });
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
   * Genera y descarga el libro Excel (.xlsx) con los registros actuales.
   * @param {Array<Object>} records
   */
  function exportWorkbook(records) {
    const bytes = buildWorkbookBytes(records || []);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBytes(bytes, `wason_uned_datos_${stamp}.xlsx`);
  }

  /**
   * Genera el .xlsx con todos los registros guardados y lo comparte mediante la API
   * nativa del dispositivo (WhatsApp / correo en móvil) o lo descarga en PC.
   * @param {Array<Object>} records
   * @returns {Promise<{ method: "shared"|"downloaded"|"cancelled", filename: string }>}
   */
  async function shareOrDownloadWorkbook(records) {
    const list = Array.isArray(records) ? records : [];
    if (list.length === 0) {
      throw new Error("No hay datos guardados para exportar.");
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `wason_uned_datos_${stamp}.xlsx`;
    const bytes = buildWorkbookBytes(list);

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      typeof File === "function"
    ) {
      try {
        const file = new File([bytes], filename, { type: XLSX_MIME });
        if (navigator.canShare({ files: [file] })) {
          const countText =
            list.length === 1 ? "1 participante" : `${list.length} participantes`;
          await navigator.share({
            files: [file],
            title: `Resultados Wason UNED (${countText})`,
            text: `Adjunto el archivo Excel con los resultados de la Tarea de Selección de Wason (${countText}).`
          });
          return { method: "shared", filename };
        }
      } catch (err) {
        if (err && err.name === "AbortError") {
          return { method: "cancelled", filename };
        }
      }
    }

    downloadBytes(bytes, filename);
    return { method: "downloaded", filename };
  }

  /**
   * Genera el .xlsx de una única sesión y lo comparte mediante la API nativa
   * del dispositivo (en móvil adjunta a WhatsApp / correo) o lo descarga en PC.
   * @param {Object} sessionRecord
   * @returns {Promise<{ method: "shared"|"downloaded"|"cancelled", filename: string }>}
   */
  async function shareOrDownloadSingleSession(sessionRecord) {
    if (!sessionRecord) {
      throw new Error("No hay ninguna sesión activa para exportar.");
    }
    const safeId = (sessionRecord.participantId || "sesion").replace(/[^a-zA-Z0-9_-]/g, "_");
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `wason_sesion_${safeId}_${stamp}.xlsx`;
    const bytes = buildWorkbookBytes([sessionRecord]);

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      typeof File === "function"
    ) {
      try {
        const file = new File([bytes], filename, { type: XLSX_MIME });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `Resultados Wason (${sessionRecord.participantId || "Participante"})`,
            text: "Adjunto mi archivo Excel con los resultados de la Tarea de Selección de Wason (UNED)."
          });
          return { method: "shared", filename };
        }
      } catch (err) {
        if (err && err.name === "AbortError") {
          return { method: "cancelled", filename };
        }
      }
    }

    downloadBytes(bytes, filename);
    return { method: "downloaded", filename };
  }

  /* =========================================================================
     4. Lector ZIP + OOXML (.xlsx) nativo para importar y unir Excels
     ========================================================================= */

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new Error("Entrada binaria no válida.");
  }

  async function inflateRawBytes(compressedBytes) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("Este navegador no soporta la descompresión DEFLATE de archivos .xlsx.");
    }
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    const writePromise = writer.write(compressedBytes).then(function () {
      return writer.close();
    });
    const reader = ds.readable.getReader();
    const chunks = [];
    let totalLen = 0;

    while (true) {
      const res = await reader.read();
      if (res.done) break;
      chunks.push(res.value);
      totalLen += res.value.length;
    }
    await writePromise;

    const out = new Uint8Array(totalLen);
    let offset = 0;
    chunks.forEach(function (chunk) {
      out.set(chunk, offset);
      offset += chunk.length;
    });
    return out;
  }

  function normalizeZipPath(path) {
    return String(path || "").replace(/\\/g, "/").replace(/^\/+/, "");
  }

  /**
   * Extrae las entradas de un archivo ZIP leyendo su Directorio Central
   * (soporta métodos STORE=0 y DEFLATE=8, compatible con Excel/LibreOffice/Sheets).
   * @param {Uint8Array|ArrayBuffer} rawBytes
   * @returns {Promise<Map<string, Uint8Array>>}
   */
  async function readZipEntries(rawBytes) {
    const bytes = toUint8Array(rawBytes);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const decoder = new TextDecoder("utf-8");

    if (bytes.length < 22) {
      throw new Error("El archivo no es un libro .xlsx válido (demasiado corto).");
    }

    // Localizar End of Central Directory (0x06054b50) desde el final
    const minOffset = Math.max(0, bytes.length - 65557);
    let eocdOffset = -1;
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) {
      throw new Error("El archivo no tiene una estructura ZIP/.xlsx válida.");
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const cdEnd = cdOffset + cdSize;

    const entries = new Map();
    let ptr = cdOffset;

    for (let i = 0; i < totalEntries && ptr + 46 <= bytes.length && ptr < cdEnd; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) {
        throw new Error("Directorio central ZIP dañado en el archivo .xlsx.");
      }

      const method = view.getUint16(ptr + 10, true);
      const compressedSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOffset = view.getUint32(ptr + 42, true);

      const fileName = normalizeZipPath(decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen)));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (!fileName || fileName.endsWith("/")) continue;

      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error(`Cabecera local ZIP inválida para «${fileName}».`);
      }

      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compressedSize;

      if (dataEnd > bytes.length) {
        throw new Error(`Datos truncados en el archivo .xlsx («${fileName}»).`);
      }

      const slice = bytes.subarray(dataStart, dataEnd);
      if (method === 0) {
        entries.set(fileName, slice);
      } else if (method === 8) {
        entries.set(fileName, await inflateRawBytes(slice));
      } else {
        throw new Error(`Método de compresión ZIP no soportado (${method}) en «${fileName}».`);
      }
    }

    return entries;
  }

  function parseXmlDoc(bytes) {
    if (!bytes) return null;
    const text = new TextDecoder("utf-8").decode(bytes);
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "application/xml");
    const errNode = doc.getElementsByTagName("parsererror");
    if (errNode && errNode.length > 0) {
      throw new Error("No se pudo interpretar el contenido XML del archivo .xlsx.");
    }
    return doc;
  }

  function normalizeTextKey(val) {
    return String(val === null || val === undefined ? "" : val)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function getZipEntry(entries, targetPath) {
    const norm = normalizeZipPath(targetPath);
    if (entries.has(norm)) return entries.get(norm);
    const lower = norm.toLowerCase();
    for (const [key, val] of entries.entries()) {
      if (key.toLowerCase() === lower) return val;
    }
    return null;
  }

  function resolveParticipantsSheetPath(entries) {
    const fallback = "xl/worksheets/sheet1.xml";
    const wbBytes = getZipEntry(entries, "xl/workbook.xml");
    const relsBytes = getZipEntry(entries, "xl/_rels/workbook.xml.rels");
    if (!wbBytes || !relsBytes) return fallback;

    const wbDoc = parseXmlDoc(wbBytes);
    const relsDoc = parseXmlDoc(relsBytes);
    const sheets = Array.from(wbDoc.getElementsByTagNameNS("*", "sheet"));
    if (sheets.length === 0) return fallback;

    const preferred =
      sheets.find(function (s) {
        return normalizeTextKey(s.getAttribute("name")) === "datos participantes";
      }) || sheets[0];

    const rId =
      preferred.getAttribute("r:id") ||
      preferred.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    if (!rId) return fallback;

    const rels = Array.from(relsDoc.getElementsByTagNameNS("*", "Relationship"));
    const match = rels.find(function (rel) {
      return rel.getAttribute("Id") === rId;
    });
    if (!match) return fallback;

    const target = normalizeZipPath(match.getAttribute("Target") || "");
    if (!target) return fallback;
    return target.startsWith("xl/") ? target : normalizeZipPath("xl/" + target);
  }

  function parseSharedStrings(entries) {
    const ssBytes = getZipEntry(entries, "xl/sharedStrings.xml");
    if (!ssBytes) return [];
    const doc = parseXmlDoc(ssBytes);
    const siNodes = Array.from(doc.getElementsByTagNameNS("*", "si"));
    return siNodes.map(function (si) {
      const tNodes = Array.from(si.getElementsByTagNameNS("*", "t"));
      if (tNodes.length > 0) {
        return tNodes.map((t) => t.textContent || "").join("");
      }
      return si.textContent || "";
    });
  }

  function colRefToIndex(ref) {
    const match = /^([A-Za-z]+)/.exec(String(ref || ""));
    if (!match) return -1;
    const letters = match[1].toUpperCase();
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  function extractWorksheetRows(sheetDoc, sharedStrings) {
    const rowNodes = Array.from(sheetDoc.getElementsByTagNameNS("*", "row"));
    const rows = [];

    rowNodes.forEach(function (rowNode) {
      const rowArr = [];
      const cells = Array.from(rowNode.getElementsByTagNameNS("*", "c"));
      let cursor = 0;

      cells.forEach(function (cellNode) {
        const ref = cellNode.getAttribute("r");
        const refIdx = colRefToIndex(ref);
        const colIdx = refIdx >= 0 ? refIdx : cursor;
        cursor = colIdx + 1;

        const type = cellNode.getAttribute("t") || "";
        let value = "";

        if (type === "inlineStr") {
          const isNodes = cellNode.getElementsByTagNameNS("*", "is");
          if (isNodes.length > 0) {
            const tNodes = Array.from(isNodes[0].getElementsByTagNameNS("*", "t"));
            value = tNodes.length > 0 ? tNodes.map((t) => t.textContent || "").join("") : isNodes[0].textContent || "";
          }
        } else {
          const vNodes = cellNode.getElementsByTagNameNS("*", "v");
          const rawV = vNodes.length > 0 ? vNodes[0].textContent || "" : "";

          if (type === "s") {
            const strIdx = parseInt(rawV, 10);
            value = Number.isInteger(strIdx) && strIdx >= 0 && strIdx < sharedStrings.length ? sharedStrings[strIdx] : "";
          } else if (type === "str" || type === "e") {
            value = rawV;
          } else if (type === "b") {
            value = rawV === "1" || rawV.toLowerCase() === "true" ? 1 : 0;
          } else if (rawV !== "") {
            const num = Number(rawV);
            value = Number.isFinite(num) ? num : rawV;
          }
        }

        rowArr[colIdx] = value;
      });

      rows.push(rowArr);
    });

    return rows;
  }

  const HEADER_ALIASES = {
    "id participante": "participantId",
    "fecha y hora": "createdAt",
    "fecha iso": "createdAt",
    "edad": "age",
    "sexo": "sex",
    "nivel educativo": "education",
    "diseno experimental": "designLabel",
    "orden bloques": "blockSequence",
    "orden tarjetas": "cardOrderMode",
    "abs orden presentado": "absOrder",
    "abs presentacion": "absOrder",
    "abs seleccion roles": "absRoles",
    "abs seleccion tarjetas": "absLabels",
    "abs seleccion etiquetas": "absLabels",
    "abs patron clasificado": "absPattern",
    "abs patron": "absPattern",
    "abs acierto 1 0": "absCorrect",
    "abs acierto logico": "absCorrect",
    "abs tr ms": "absRt",
    "abs rt ms": "absRt",
    "abs justificacion p e": "absJustP",
    "abs just p e": "absJustP",
    "abs justificacion no p d": "absJustNoP",
    "abs just nop d": "absJustNoP",
    "abs justificacion q 4": "absJustQ",
    "abs just q 4": "absJustQ",
    "abs justificacion no q 7": "absJustNoQ",
    "abs just noq 7": "absJustNoQ",
    "fac orden presentado": "facOrder",
    "fac presentacion": "facOrder",
    "fac seleccion roles": "facRoles",
    "fac seleccion tarjetas": "facLabels",
    "fac seleccion etiquetas": "facLabels",
    "fac patron clasificado": "facPattern",
    "fac patron": "facPattern",
    "fac acierto 1 0": "facCorrect",
    "fac acierto logico": "facCorrect",
    "fac tr ms": "facRt",
    "fac rt ms": "facRt",
    "fac justificacion p automovil": "facJustP",
    "fac just p automovil": "facJustP",
    "fac justificacion no p bicicleta": "facJustNoP",
    "fac just nop bicicleta": "facJustNoP",
    "fac justificacion q 41 anos": "facJustQ",
    "fac just q 41": "facJustQ",
    "fac justificacion no q 16 anos": "facJustNoQ",
    "fac just noq 16": "facJustNoQ",
    "uuid sesion": "sessionUuid",
    "session uuid": "sessionUuid"
  };

  function hasCellValue(val) {
    return val !== null && val !== undefined && String(val).trim() !== "";
  }

  function cellAsString(val) {
    if (val === null || val === undefined) return "";
    return String(val).trim();
  }

  function parseExcelDateToIso(val) {
    if (typeof val === "number" && Number.isFinite(val) && val > 20000) {
      const ms = Math.round((val - 25569) * 86400 * 1000);
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }

    const str = cellAsString(val);
    if (!str) return new Date().toISOString();

    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const isoDate = new Date(str);
      if (!Number.isNaN(isoDate.getTime())) return isoDate.toISOString();
    }

    const esMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(str);
    if (esMatch) {
      const day = parseInt(esMatch[1], 10);
      const month = parseInt(esMatch[2], 10) - 1;
      const year = parseInt(esMatch[3], 10);
      const hour = esMatch[4] ? parseInt(esMatch[4], 10) : 0;
      const min = esMatch[5] ? parseInt(esMatch[5], 10) : 0;
      const sec = esMatch[6] ? parseInt(esMatch[6], 10) : 0;
      const d = new Date(year, month, day, hour, min, sec);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }

    return str;
  }

  function parseDesignMode(designLabel, blockSequence) {
    const norm = normalizeTextKey(designLabel);
    if (norm.includes("contrabalanceado") || norm.includes("auto")) return "auto_counterbalanced";
    if (norm.includes("orden a")) return "intra_A";
    if (norm.includes("orden b")) return "intra_B";
    if (norm.includes("solo abstracta")) return "inter_abstract";
    if (norm.includes("solo facilitadora")) return "inter_facilitative";

    if (blockSequence.length === 2) {
      return blockSequence[0] === "facilitative" ? "intra_B" : "intra_A";
    }
    if (blockSequence.length === 1) {
      return blockSequence[0] === "facilitative" ? "inter_facilitative" : "inter_abstract";
    }
    return "intra_A";
  }

  function parseBlockSequenceText(seqText) {
    const raw = cellAsString(seqText);
    if (!raw) return [];
    const parts = raw.split(/→|->|,|\|/).map(normalizeTextKey).filter(Boolean);
    const seq = [];
    parts.forEach(function (p) {
      if (p.includes("abs") && !seq.includes("abstract")) seq.push("abstract");
      if (p.includes("fac") && !seq.includes("facilitative")) seq.push("facilitative");
    });
    return seq;
  }

  function parseSelectedRoles(rolesRaw, labelsRaw, condDef) {
    const validRoles = new Set(["p", "no-p", "q", "no-q"]);
    if (hasCellValue(rolesRaw)) {
      const list = cellAsString(rolesRaw)
        .split(/[,;|]/)
        .map((s) => s.trim().toLowerCase())
        .filter((r) => validRoles.has(r));
      return Array.from(new Set(list));
    }

    if (hasCellValue(labelsRaw)) {
      const labelToRole = new Map();
      condDef.cards.forEach(function (c) {
        labelToRole.set(normalizeTextKey(c.front.label), c.role);
      });
      const list = cellAsString(labelsRaw)
        .split(/[,;|]/)
        .map((s) => labelToRole.get(normalizeTextKey(s)))
        .filter(Boolean);
      return Array.from(new Set(list));
    }

    return [];
  }

  function computeDeterministicUuid(rec) {
    const payload = JSON.stringify({
      participantId: rec.participantId,
      createdAt: rec.createdAt,
      demographics: rec.demographics,
      designLabel: rec.designLabel,
      blockSequence: rec.blockSequence,
      cardOrderMode: rec.cardOrderMode,
      blocks: rec.blocks
    });
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < payload.length; i++) {
      const code = payload.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= code + i;
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return "wason-xlsx-" + h1.toString(36) + "-" + h2.toString(36);
  }

  function reconstructBlock(condId, rawFields, blockSequence) {
    const condDef = WasonApp.CONDITIONS[condId];
    if (!condDef) return null;

    const hasAny = [
      rawFields.order,
      rawFields.roles,
      rawFields.labels,
      rawFields.pattern,
      rawFields.correct,
      rawFields.rt,
      rawFields.justP,
      rawFields.justNoP,
      rawFields.justQ,
      rawFields.justNoQ
    ].some(hasCellValue);

    if (!hasAny) return null;

    const selectedSet = new Set(parseSelectedRoles(rawFields.roles, rawFields.labels, condDef));
    const selectedRolesArr = condDef.cards.filter((c) => selectedSet.has(c.role)).map((c) => c.role);
    const selectedLabelsArr = condDef.cards.filter((c) => selectedSet.has(c.role)).map((c) => c.front.label);
    const pattern = WasonApp.classifyPattern(selectedRolesArr);

    const orderParts = cellAsString(rawFields.order)
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const cardPresentationOrder =
      orderParts.length > 0 ? orderParts : condDef.cards.map((c) => `${c.front.label} (${c.role})`);

    const rtNum = hasCellValue(rawFields.rt) ? Number(rawFields.rt) : NaN;
    const reactionTimeMs = Number.isFinite(rtNum) && rtNum >= 0 ? Math.round(rtNum) : 0;

    const seqPos = blockSequence.indexOf(condId);

    return {
      conditionId: condId,
      conditionName: condDef.name,
      blockPosition: seqPos >= 0 ? seqPos + 1 : condId === "abstract" ? 1 : 2,
      cardPresentationOrder,
      selectedRoles: selectedRolesArr,
      selectedLabels: selectedLabelsArr,
      patternCode: pattern.code,
      patternLabel: pattern.label,
      patternTagClass: pattern.tagClass,
      isLogicalCorrect: pattern.isLogicalCorrect,
      reactionTimeMs,
      justifications: {
        p: cellAsString(rawFields.justP),
        "no-p": cellAsString(rawFields.justNoP),
        q: cellAsString(rawFields.justQ),
        "no-q": cellAsString(rawFields.justNoQ)
      },
      completedAt: ""
    };
  }

  /**
   * Parsea un archivo .xlsx en memoria (Uint8Array / ArrayBuffer) generado por
   * la app (o re-guardado por Excel/LibreOffice/Google Sheets) y devuelve los
   * registros de participante reconstruidos.
   * @param {Uint8Array|ArrayBuffer} rawBytes
   * @returns {Promise<{ ok: boolean, records: Array<Object>, error?: string }>}
   */
  async function parseWorkbookBytes(rawBytes) {
    try {
      const entries = await readZipEntries(rawBytes);
      const sheetPath = resolveParticipantsSheetPath(entries);
      const sheetBytes = getZipEntry(entries, sheetPath) || getZipEntry(entries, "xl/worksheets/sheet1.xml");
      if (!sheetBytes) {
        return { ok: false, records: [], error: "No se encontró ninguna hoja de datos en el archivo .xlsx." };
      }

      const sharedStrings = parseSharedStrings(entries);
      const sheetDoc = parseXmlDoc(sheetBytes);
      const rows = extractWorksheetRows(sheetDoc, sharedStrings);

      if (rows.length === 0) {
        return { ok: false, records: [], error: "La hoja de cálculo está vacía." };
      }

      const headerRow = rows[0] || [];
      const colMap = {};
      headerRow.forEach(function (cell, idx) {
        const key = HEADER_ALIASES[normalizeTextKey(cell)];
        if (key && !(key in colMap)) {
          colMap[key] = idx;
        }
      });

      const hasValidHeader =
        "participantId" in colMap &&
        ("designLabel" in colMap || "absRoles" in colMap || "facRoles" in colMap);

      if (!hasValidHeader) {
        return {
          ok: false,
          records: [],
          error: "El archivo Excel no corresponde al formato de la Tarea de Selección de Wason (UNED)."
        };
      }

      const getVal = function (row, key) {
        if (!(key in colMap)) return "";
        return row[colMap[key]];
      };

      const records = [];
      for (let r = 1; r < rows.length; r++) {
        const row = rows[r];
        if (!row || !row.some(hasCellValue)) continue;

        const participantId = cellAsString(getVal(row, "participantId"));
        if (!participantId || participantId === "TEST_CONEXION") continue;

        const ageRaw = getVal(row, "age");
        const ageNum = hasCellValue(ageRaw) ? parseInt(String(ageRaw), 10) : NaN;
        const age = Number.isFinite(ageNum) ? ageNum : null;

        const createdAt = parseExcelDateToIso(getVal(row, "createdAt"));
        const designLabel = cellAsString(getVal(row, "designLabel"));
        const cardOrderRaw = normalizeTextKey(getVal(row, "cardOrderMode"));
        const cardOrderMode = cardOrderRaw.includes("aleator") || cardOrderRaw.includes("random") ? "random" : "fixed";

        let blockSequence = parseBlockSequenceText(getVal(row, "blockSequence"));

        const absRaw = {
          order: getVal(row, "absOrder"),
          roles: getVal(row, "absRoles"),
          labels: getVal(row, "absLabels"),
          pattern: getVal(row, "absPattern"),
          correct: getVal(row, "absCorrect"),
          rt: getVal(row, "absRt"),
          justP: getVal(row, "absJustP"),
          justNoP: getVal(row, "absJustNoP"),
          justQ: getVal(row, "absJustQ"),
          justNoQ: getVal(row, "absJustNoQ")
        };

        const facRaw = {
          order: getVal(row, "facOrder"),
          roles: getVal(row, "facRoles"),
          labels: getVal(row, "facLabels"),
          pattern: getVal(row, "facPattern"),
          correct: getVal(row, "facCorrect"),
          rt: getVal(row, "facRt"),
          justP: getVal(row, "facJustP"),
          justNoP: getVal(row, "facJustNoP"),
          justQ: getVal(row, "facJustQ"),
          justNoQ: getVal(row, "facJustNoQ")
        };

        const absBlock = reconstructBlock("abstract", absRaw, blockSequence);
        const facBlock = reconstructBlock("facilitative", facRaw, blockSequence);

        if (blockSequence.length === 0) {
          if (absBlock) blockSequence.push("abstract");
          if (facBlock) blockSequence.push("facilitative");
        }

        const blocks = {};
        if (absBlock) {
          absBlock.completedAt = createdAt;
          blocks.abstract = absBlock;
        }
        if (facBlock) {
          facBlock.completedAt = createdAt;
          blocks.facilitative = facBlock;
        }

        const designMode = parseDesignMode(designLabel, blockSequence);
        const resolvedDesignLabel =
          designLabel || (WasonApp.DESIGN_LABELS && WasonApp.DESIGN_LABELS[designMode]) || designMode;

        const rec = {
          sessionUuid: cellAsString(getVal(row, "sessionUuid")),
          participantId,
          createdAt,
          demographics: {
            age,
            sex: cellAsString(getVal(row, "sex")),
            education: cellAsString(getVal(row, "education"))
          },
          designMode,
          designLabel: resolvedDesignLabel,
          blockSequence,
          cardOrderMode,
          blocks
        };

        if (!rec.sessionUuid) {
          rec.sessionUuid = computeDeterministicUuid(rec);
        }

        records.push(rec);
      }

      return { ok: true, records };
    } catch (err) {
      return {
        ok: false,
        records: [],
        error: err && err.message ? err.message : "No se pudo leer el archivo .xlsx."
      };
    }
  }

  /**
   * Lee un objeto File (.xlsx) seleccionado por el usuario y lo parsea.
   * @param {File} file
   * @returns {Promise<{ ok: boolean, records: Array<Object>, error?: string }>}
   */
  async function parseWorkbookFile(file) {
    if (!file || typeof file.arrayBuffer !== "function") {
      return { ok: false, records: [], error: "Archivo no válido." };
    }
    const buf = await file.arrayBuffer();
    return parseWorkbookBytes(new Uint8Array(buf));
  }

  WasonApp.Excel = {
    buildWorkbookBytes,
    exportWorkbook,
    shareOrDownloadWorkbook,
    shareOrDownloadSingleSession,
    parseWorkbookBytes,
    parseWorkbookFile
  };
})(window);
