import { deflateRawSync } from "node:zlib";

/**
 * Minimal, dependency-free .xlsx writer (Office Open XML in a zip).
 * Produces real Excel files: typed numbers and dates, frozen header, filters,
 * column widths and a totals row with SUBTOTAL formulas (cached values included,
 * so phone previews and WhatsApp show the numbers too).
 */

export type ColType = "text" | "money" | "qty" | "int" | "date" | "pct";
export type Column = { header: string; key: string; type?: ColType; width?: number; total?: boolean };
export type Cell = string | number | null | undefined;
export type Sheet = {
  name: string;
  title: string;
  /** Lines shown under the title (organization, period, generated at…). */
  subtitle?: string[];
  columns: Column[];
  rows: Record<string, Cell>[];
  /** Label put in the first column of the totals row; omit for no totals row. */
  totalLabel?: string;
  /** Shown instead of an empty table. */
  empty?: string;
};

// Style indexes into cellXfs below.
const S = { text: 0, header: 1, money: 2, qty: 3, date: 4, pct: 5, title: 6, sub: 7, totalText: 8, totalMoney: 9, totalQty: 10, int: 11, totalInt: 12 } as const;
const BODY: Record<ColType, number> = { text: S.text, money: S.money, qty: S.qty, int: S.int, date: S.date, pct: S.pct };
const TOTAL: Partial<Record<ColType, number>> = { money: S.totalMoney, qty: S.totalQty, int: S.totalInt };

const esc = (s: string) =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function colName(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** ISO date (YYYY-MM-DD) → Excel serial day number. */
function dateSerial(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 + 25569;
}

function cellXml(ref: string, v: Cell, type: ColType, style: number) {
  if (v === null || v === undefined || v === "") return style ? `<c r="${ref}" s="${style}"/>` : "";
  if (type === "date" && typeof v === "string") {
    const d = dateSerial(v);
    if (d !== null) return `<c r="${ref}" s="${style}"><v>${d}</v></c>`;
  }
  if (type !== "text" && typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
  if (type !== "text" && typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)))
    return `<c r="${ref}" s="${style}"><v>${Number(v)}</v></c>`;
  // Text keeps leading "=" etc. as plain text (inline strings are never evaluated as formulas).
  return `<c r="${ref}" s="${type === "text" ? style : S.text}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
}

function sheetXml(sh: Sheet) {
  const cols = sh.columns;
  const last = colName(Math.max(cols.length - 1, 0));
  const rows: string[] = [];
  let r = 1;
  rows.push(`<row r="${r}" ht="22" customHeight="1">${cellXml(`A${r}`, sh.title, "text", S.title)}</row>`);
  for (const line of sh.subtitle ?? []) { r++; rows.push(`<row r="${r}">${cellXml(`A${r}`, line, "text", S.sub)}</row>`); }
  r += 2;
  const headerRow = r;
  rows.push(`<row r="${r}" ht="20" customHeight="1">${cols.map((c, i) => cellXml(`${colName(i)}${r}`, c.header, "text", S.header)).join("")}</row>`);
  for (const row of sh.rows) {
    r++;
    rows.push(`<row r="${r}">${cols.map((c, i) => cellXml(`${colName(i)}${r}`, row[c.key], c.type ?? "text", BODY[c.type ?? "text"])).join("")}</row>`);
  }
  const lastData = r;
  if (sh.rows.length === 0 && sh.empty) { r++; rows.push(`<row r="${r}">${cellXml(`A${r}`, sh.empty, "text", S.sub)}</row>`); }
  if (sh.totalLabel && sh.rows.length > 0) {
    r++;
    const cells = cols.map((c, i) => {
      const ref = `${colName(i)}${r}`;
      if (i === 0) return cellXml(ref, sh.totalLabel, "text", S.totalText);
      if (!c.total) return `<c r="${ref}" s="${S.totalText}"/>`;
      const sum = sh.rows.reduce((a, x) => a + (Number(x[c.key]) || 0), 0);
      const range = `${colName(i)}${headerRow + 1}:${colName(i)}${lastData}`;
      return `<c r="${ref}" s="${TOTAL[c.type ?? "money"] ?? S.totalMoney}"><f>SUBTOTAL(9,${range})</f><v>${Math.round(sum * 10000) / 10000}</v></c>`;
    });
    rows.push(`<row r="${r}">${cells.join("")}</row>`);
  }
  const widths = cols.map((c, i) => {
    const w = c.width ?? Math.min(48, Math.max(10, c.header.length + 2, ...sh.rows.slice(0, 300).map((x) => String(x[c.key] ?? "").length + 2)));
    return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
  });
  const filter = sh.rows.length > 0 ? `<autoFilter ref="A${headerRow}:${last}${lastData}"/>` : "";
  return {
    xml:
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      `<sheetFormatPr defaultRowHeight="15"/><cols>${widths.join("")}</cols>` +
      `<sheetData>${rows.join("")}</sheetData>${filter}` +
      `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>` +
      `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
      `</worksheet>`,
    filterRef: filter ? `$A$${headerRow}:$${last}$${lastData}` : null,
  };
}

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.###"/><numFmt numFmtId="166" formatCode="dd.mm.yyyy"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts>` +
  `<fonts count="5">` +
  `<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="14"/><color rgb="FF14532D"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><i/><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
  `</fonts>` +
  `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FF166534"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFF0FDF4"/><bgColor indexed="64"/></patternFill></fill></fills>` +
  `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>` +
  `<border><left/><right/><top style="thin"><color rgb="FF166534"/></top><bottom style="double"><color rgb="FF166534"/></bottom><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="13">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` + // 0 text
  `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` + // 1 header
  `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` + // 2 money
  `<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` + // 3 qty
  `<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>` + // 4 date
  `<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` + // 5 pct
  `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` + // 6 title
  `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>` + // 7 subtitle
  `<xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>` + // 8 total text
  `<xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` + // 9 total money
  `<xf numFmtId="165" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` + // 10 total qty
  `<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` + // 11 int
  `<xf numFmtId="3" fontId="4" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` + // 12 total int
  `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function safeSheetName(name: string, used: Set<string>) {
  let n = name.replace(/[\[\]:*?/\\]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 31) || "Vərəq";
  for (let i = 2; used.has(n.toLowerCase()); i++) n = `${n.slice(0, 27)} (${i})`;
  used.add(n.toLowerCase());
  return n;
}

export function buildXlsx(sheets: Sheet[]): Buffer {
  const used = new Set<string>();
  const built = sheets.map((sh) => ({ name: safeSheetName(sh.name, used), ...sheetXml(sh) }));
  const files: [string, string][] = [
    ["[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      built.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
      `</Types>`],
    ["_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<bookViews><workbookView/></bookViews><sheets>` +
      built.map((b, i) => `<sheet name="${esc(b.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + `</sheets>` +
      (built.some((b) => b.filterRef)
        ? `<definedNames>${built.map((b, i) => (b.filterRef ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(b.name.replace(/'/g, "''"))}'!${b.filterRef}</definedName>` : "")).join("")}</definedNames>`
        : "") +
      `<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      built.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `<Relationship Id="rId${built.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...built.map((b, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, b.xml]),
  ];
  return zip(files.map(([name, text]) => ({ name, data: Buffer.from(text, "utf8") })));
}

/* ---------------------------- zip (deflate) ---------------------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(entries: { name: string; data: Buffer }[]): Buffer {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8");
    const comp = deflateRawSync(e.data);
    const crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(e.data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    locals.push(local, name, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10); central.writeUInt16LE(dosTime, 12); central.writeUInt16LE(dosDate, 14); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(e.data.length, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); central.writeUInt16LE(0, 32); central.writeUInt16LE(0, 34); central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38); central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, end]);
}
