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
      "Fac · Justificación no-q (16 años)"
    ];

    const colWidths = [
      16, 20, 8, 16, 24, 34, 22, 14,
      26, 18, 20, 36, 16, 14, 30, 30, 30, 30,
      30, 18, 24, 36, 16, 14, 30, 30, 30, 30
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
        fac && fac.justifications ? fac.justifications["no-q"] || "" : ""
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
   * Genera y descarga el libro Excel (.xlsx) con los registros actuales.
   * @param {Array<Object>} records
   */
  function exportWorkbook(records) {
    const bytes = buildWorkbookBytes(records || []);
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wason_uned_datos_${stamp}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  WasonApp.Excel = {
    buildWorkbookBytes,
    exportWorkbook
  };
})(window);
