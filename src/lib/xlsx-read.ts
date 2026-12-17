import { inflateRawSync } from "node:zlib";

/**
 * Minimal, dependency-free spreadsheet reader for imports.
 * Reads .xlsx (Excel, Google Sheets, LibreOffice, Numbers exports) and .csv files into rows of cells.
 * Numbers stay numbers; text stays text. Dates in .xlsx arrive as serial numbers (see serialToIso).
 */

export type RawCell = string | number | boolean | null;
export type RawSheet = { name: string; rows: RawCell[][]; date1904: boolean };

export class ReadError extends Error {}

const MAX_UNZIPPED = 60 * 1024 * 1024; // per file inside the zip
const MAX_ROWS = 5000;
const MAX_COLS = 60;

/* ---------------- zip ---------------- */
function unzip(buf: Buffer): Map<string, () => Buffer> {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ReadError("bad_file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map<string, () => Buffer>();
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ReadError("bad_file");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    p += 46 + nameLen + extraLen + commentLen;
    files.set(name, () => {
      if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new ReadError("bad_file");
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + csize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) {
        try { return inflateRawSync(data, { maxOutputLength: MAX_UNZIPPED }); }
        catch { throw new ReadError("bad_file"); }
      }
      throw new ReadError("bad_file");
    });
  }
  return files;
}

/* ---------------- xml helpers ---------------- */
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const l = e.toLowerCase();
    if (l === "amp") return "&"; if (l === "lt") return "<"; if (l === "gt") return ">";
    if (l === "quot") return '"'; if (l === "apos") return "'";
    const code = l.startsWith("#x") ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
  }).replace(/_x([0-9A-F]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

const attr = (tag: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m ? decode(m[2] ?? m[3] ?? "") : undefined;
};

/** Concatenated text of all <t> runs, ignoring phonetic hints (<rPh>). */
const textOf = (xml: string) =>
  decode((xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").match(/<t\b[^>]*>[\s\S]*?<\/t>/g) ?? [])
    .map((t) => t.replace(/^<t\b[^>]*>/, "").replace(/<\/t>$/, "")).join(""));

function colIndex(ref: string) {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

/* ---------------- xlsx ---------------- */
function readXlsx(buf: Buffer): RawSheet[] {
  const zip = unzip(buf);
  const get = (path: string) => zip.get(path)?.().toString("utf8");
  const wb = get("xl/workbook.xml");
  if (!wb) throw new ReadError("bad_file");
  const date1904 = /<(?:\w+:)?workbookPr\b[^>]*date1904\s*=\s*["'](1|true)["']/.test(wb);

  const rels = new Map<string, string>();
  for (const m of (get("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id"), target = attr(m[0], "Target");
    if (id && target) rels.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`.replace(/\/\.\//g, "/"));
  }

  const shared: string[] = [];
  const sst = get("xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)) shared.push(m[1] ? textOf(m[1]) : "");

  const sheets: RawSheet[] = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], "name") ?? "";
    const rid = attr(m[0], "r:id") ?? attr(m[0], "relationships:id");
    const path = (rid && rels.get(rid)) || null;
    const xml = path ? get(path) : undefined;
    if (!xml) continue;
    const rows: RawCell[][] = [];
    let nextRow = 0;
    for (const rm of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const rAttr = attr(rm[1], "r");
      const ri = rAttr ? parseInt(rAttr, 10) - 1 : nextRow;
      nextRow = ri + 1;
      if (ri >= MAX_ROWS) break;
      const row: RawCell[] = [];
      let nextCol = 0;
      for (const cm of (rm[2] ?? "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = attr(cm[1], "r");
        const ci = ref ? colIndex(ref) : nextCol;
        nextCol = ci + 1;
        if (ci < 0 || ci >= MAX_COLS) continue;
        const t = attr(cm[1], "t") ?? "n";
        const body = cm[2] ?? "";
        const v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1];
        let val: RawCell = null;
        if (t === "s") val = v !== undefined ? shared[parseInt(v, 10)] ?? null : null;
        else if (t === "inlineStr") val = textOf(body);
        else if (t === "str" || t === "e") val = v !== undefined ? decode(v) : null;
        else if (t === "b") val = v === "1";
        else if (v !== undefined && v.trim() !== "") { const n = Number(v); val = Number.isFinite(n) ? n : decode(v); }
        row[ci] = val;
      }
      rows[ri] = row;
    }
    sheets.push({ name, rows: Array.from(rows, (r) => Array.from(r ?? [], (c) => c ?? null)), date1904 });
  }
  if (!sheets.length) throw new ReadError("bad_file");
  return sheets;
}

/* ---------------- csv ---------------- */
function readCsv(buf: Buffer): RawSheet[] {
  let text = buf.toString("utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.includes("\u0000")) {
    // UTF-16 (Excel "Unicode text")
    text = buf.toString("utf16le").replace(/^\uFEFF/, "");
  }
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [";", ",", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0][0];
  const rows: RawCell[][] = [];
  let row: RawCell[] = [], cell = "", quoted = false, i = 0;
  const push = () => { row.push(cell); cell = ""; };
  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
        quoted = false; i++; continue;
      }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell === "") { quoted = true; i++; continue; }
    if (ch === delim) { push(); i++; continue; }
    if (ch === "\r" || ch === "\n") {
      push(); rows.push(row); row = [];
      if (ch === "\r" && text[i + 1] === "\n") i++;
      i++;
      if (rows.length >= MAX_ROWS) break;
      continue;
    }
    cell += ch; i++;
  }
  if (cell !== "" || row.length) { push(); rows.push(row); }
  return [{ name: "CSV", rows: rows.map((r) => r.slice(0, MAX_COLS).map((c) => (c === "" ? null : c))), date1904: false }];
}

export function readSpreadsheet(buf: Buffer, fileName: string): RawSheet[] {
  const lower = fileName.toLowerCase();
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return readXlsx(buf);
  if (buf.length >= 8 && buf.readUInt32LE(0) === 0xe011cfd0) throw new ReadError("old_xls"); // .xls (BIFF)
  if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv")) return readCsv(buf);
  if (lower.endsWith(".xls")) throw new ReadError("old_xls");
  throw new ReadError("bad_file");
}

/** Excel serial day → YYYY-MM-DD. */
export function serialToIso(n: number, date1904 = false): string | null {
  if (!Number.isFinite(n) || n < 1 || n > 2958465) return null;
  const days = Math.floor(n) + (date1904 ? 1462 : 0);
  const ms = (days - 25569) * 864e5;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
