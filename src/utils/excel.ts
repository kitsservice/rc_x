export type ExcelDateCellType = 'date' | 'datetime' | 'time';

export interface ExcelTypedCell {
  type: ExcelDateCellType;
  value: number | string | Date | null | undefined;
}

export type ExcelCellValue =
  | string
  | number
  | boolean
  | Date
  | ExcelTypedCell
  | null
  | undefined;

export interface ExcelSheetInput {
  name: string;
  rows: Array<Array<ExcelCellValue>>;
  hasHeader?: boolean;
  highlightLastRow?: boolean;
}

export function excelDateCell(value: number | string | Date | null | undefined): ExcelTypedCell {
  return { type: 'date', value };
}

export function excelDateTimeCell(value: number | string | Date | null | undefined): ExcelTypedCell {
  return { type: 'datetime', value };
}

export function excelTimeCell(value: number | string | Date | null | undefined): ExcelTypedCell {
  return { type: 'time', value };
}

const MS_PER_DAY = 86_400_000;
// Excel 1900 date system epoch (accounting for Excel's 1900 leap-year offset)
const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30, 0, 0, 0, 0);
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isExcelTypedCell(val: ExcelCellValue): val is ExcelTypedCell {
  return (
    typeof val === 'object' &&
    val !== null &&
    !(val instanceof Date) &&
    'type' in val &&
    (val.type === 'date' || val.type === 'datetime' || val.type === 'time')
  );
}

function toExcelSerial(
  raw: number | string | Date | null | undefined,
  kind: ExcelDateCellType
): number | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const match = DATE_KEY_RE.exec(trimmed);
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      if (kind === 'time') return 0;
      return (Date.UTC(y, m - 1, d, 0, 0, 0, 0) - EXCEL_EPOCH_UTC_MS) / MS_PER_DAY;
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isFinite(parsed)) return null;
    raw = parsed;
  }

  const date = raw instanceof Date ? raw : new Date(raw);
  const ms = date.getTime();
  if (!Number.isFinite(ms)) return null;

  if (kind === 'date') {
    const utcDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
    return (utcDay - EXCEL_EPOCH_UTC_MS) / MS_PER_DAY;
  }

  if (kind === 'time') {
    const dayFraction =
      (date.getHours() * 3600 +
        date.getMinutes() * 60 +
        date.getSeconds() +
        date.getMilliseconds() / 1000) /
      86400;
    return dayFraction;
  }

  const utcWallClock = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds()
  );
  return (utcWallClock - EXCEL_EPOCH_UTC_MS) / MS_PER_DAY;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const textEncoder = new TextEncoder();

// eslint-disable-next-line no-control-regex
const XML_INVALID_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const XML_ESCAPE_RE = /[&<>"']/g;
const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;'
};

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function sanitizeFormulaCell(value: string): string {
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

function escapeXml(value: string): string {
  const safe = XML_INVALID_CTRL_RE.test(value)
    ? ((XML_INVALID_CTRL_RE.lastIndex = 0), value.replace(XML_INVALID_CTRL_RE, ''))
    : value;
  if (!XML_ESCAPE_RE.test(safe)) return safe;
  XML_ESCAPE_RE.lastIndex = 0;
  return safe.replace(XML_ESCAPE_RE, (ch) => XML_ENTITIES[ch]);
}

const COL_LETTERS = Array.from({ length: 52 }, (_, idx) => {
  let n = idx;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
});

function colLetter(index: number): string {
  if (index >= 0 && index < COL_LETTERS.length) return COL_LETTERS[index];
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

function sanitizeSheetName(name: string, index: number): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31);
  return cleaned || `Sheet${index + 1}`;
}

const DATE_STYLE_MAP: Record<ExcelDateCellType, { normal: number; total: number; width: number }> = {
  date: { normal: 3, total: 6, width: 15 },
  datetime: { normal: 4, total: 7, width: 27 },
  time: { normal: 5, total: 8, width: 15 }
};

function buildWorksheetXml(sheet: ExcelSheetInput): string {
  const { rows, hasHeader = true, highlightLastRow = false } = sheet;
  let maxCols = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length > maxCols) maxCols = rows[i].length;
  }

  const colWidths = new Array<number>(maxCols).fill(12);
  const rowParts = new Array<string>(rows.length);

  for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
    const row = rows[rowIdx];
    const rowNum = rowIdx + 1;
    const isHeader = hasHeader && rowIdx === 0;
    const isTotal = highlightLastRow && rowIdx === rows.length - 1 && rowIdx > 0;
    const styleId = isHeader ? 1 : isTotal ? 2 : 0;

    const cellParts = new Array<string>(row.length);
    for (let colIdx = 0; colIdx < row.length; colIdx++) {
      const val = row[colIdx];
      const ref = `${colLetter(colIdx)}${rowNum}`;

      if (val instanceof Date || isExcelTypedCell(val)) {
        const kind: ExcelDateCellType = val instanceof Date ? 'datetime' : val.type;
        const serial = toExcelSerial(val instanceof Date ? val : val.value, kind);
        if (serial !== null && Number.isFinite(serial)) {
          const meta = DATE_STYLE_MAP[kind];
          const dateStyleId = isHeader ? 1 : isTotal ? meta.total : meta.normal;
          if (meta.width > colWidths[colIdx]) colWidths[colIdx] = meta.width;
          cellParts[colIdx] = `<c r="${ref}" s="${dateStyleId}" t="n"><v>${serial}</v></c>`;
        } else {
          cellParts[colIdx] = `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t></t></is></c>`;
        }
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        const len = String(val).length;
        if (len + 4 > colWidths[colIdx]) colWidths[colIdx] = Math.min(44, len + 4);
        cellParts[colIdx] = `<c r="${ref}" s="${styleId}" t="n"><v>${val}</v></c>`;
      } else if (typeof val === 'boolean') {
        cellParts[colIdx] = `<c r="${ref}" s="${styleId}" t="b"><v>${val ? 1 : 0}</v></c>`;
      } else {
        const rawStr = val === null || val === undefined ? '' : String(val);
        const str = sanitizeFormulaCell(rawStr);
        if (str.length + 4 > colWidths[colIdx]) colWidths[colIdx] = Math.min(44, str.length + 4);
        cellParts[colIdx] = `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t>${escapeXml(str)}</t></is></c>`;
      }
    }

    rowParts[rowIdx] = `<row r="${rowNum}">${cellParts.join('')}</row>`;
  }

  let colsXml = '';
  if (maxCols > 0) {
    const colParts = new Array<string>(maxCols);
    for (let i = 0; i < maxCols; i++) {
      colParts[i] = `<col min="${i + 1}" max="${i + 1}" width="${colWidths[i]}" customWidth="1"/>`;
    }
    colsXml = `<cols>${colParts.join('')}</cols>`;
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  <sheetData>${rowParts.join('')}</sheetData>
</worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="dd-mmm-yyyy"/>
    <numFmt numFmtId="165" formatCode="dd-mmm-yyyy hh:mm:ss AM/PM"/>
    <numFmt numFmtId="166" formatCode="hh:mm:ss AM/PM"/>
  </numFmts>
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="9">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
    <xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="166" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

function buildZip(entries: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const dataBytes = textEncoder.encode(entry.content);
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Store (no compression)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    result.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    result.set(part, pos);
    pos += part.length;
  }
  result.set(eocd, pos);

  return result;
}

export function buildXlsxBytes(sheets: ExcelSheetInput[]): Uint8Array {
  const safeSheets = sheets.map((s, idx) => ({
    ...s,
    name: sanitizeSheetName(s.name, idx)
  }));

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${safeSheets
    .map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${safeSheets
      .map(
        (s, idx) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
      )
      .join('\n    ')}
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets
    .map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('\n  ')}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const zipEntries: Array<{ name: string; content: string }> = [
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: ROOT_RELS_XML },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: STYLES_XML },
    ...safeSheets.map((sheet, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      content: buildWorksheetXml(sheet)
    }))
  ];

  return buildZip(zipEntries);
}

export function downloadExcelWorkbook(filename: string, sheets: ExcelSheetInput[]): string {
  const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const bytes = buildXlsxBytes(sheets);
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return safeName;
}
