import { buildXlsx, type Column } from "@/lib/xlsx";
import { readSpreadsheet, serialToIso, type RawCell, type RawSheet } from "@/lib/xlsx-read";

/**
 * Excel import definitions: which columns each import understands, how a sheet from any
 * source (our template, an old Excel notebook, 1C export, Google Sheets) maps onto them,
 * and how each cell is checked before anything is written.
 */

export type ImportKind = "products" | "customers" | "suppliers";
export const IMPORT_KINDS: ImportKind[] = ["products", "customers", "suppliers"];

type FieldType = "text" | "number" | "money" | "date" | "kind" | "email" | "phone";
type Field = { key: string; header: string; type: FieldType; required?: boolean; max?: number; aliases: string[]; hint?: string; width?: number };

const PRODUCT_FIELDS: Field[] = [
  { key: "name", header: "Məhsulun adı *", type: "text", required: true, max: 120, width: 34,
    aliases: ["ad", "adi", "mehsul", "mehsulun adi", "mehsul adi", "mal", "malin adi", "mal adi", "resurs", "name", "product", "product name", "item", "наименование", "название", "товар", "номенклатура"] },
  { key: "unit", header: "Ölçü vahidi *", type: "text", required: true, max: 16, width: 12, hint: "kq, litr, ədəd, kisə…",
    aliases: ["vahid", "olcu vahidi", "olcu", "unit", "uom", "ед", "ед изм", "единица", "единица измерения"] },
  { key: "category", header: "Kateqoriya", type: "text", max: 80, width: 18, aliases: ["kateqoriya", "qrup", "category", "group", "категория", "группа"] },
  { key: "kind", header: "Növ", type: "kind", width: 12, hint: "Resurs / Məhsul / Digər", aliases: ["nov", "tip", "type", "kind", "тип", "вид"] },
  { key: "sku", header: "Kod (SKU)", type: "text", max: 60, width: 14, aliases: ["kod", "sku", "kod sku", "artikul", "barkod", "code", "barcode", "артикул", "код", "штрихкод"] },
  { key: "min_stock", header: "Minimum qalıq", type: "number", width: 14, aliases: ["minimum qaliq", "minimum", "min qaliq", "min", "min stock", "минимальный остаток", "минимум"] },
  { key: "qty", header: "Qalıq miqdarı", type: "number", width: 14,
    aliases: ["qaliq miqdari", "qaliq", "miqdar", "say", "stok", "anbar qaligi", "qty", "quantity", "stock", "on hand", "количество", "остаток", "кол во"] },
  { key: "unit_cost", header: "Vahidin maya dəyəri, ₼", type: "money", width: 18,
    aliases: ["vahidin maya deyeri", "maya deyeri", "alis qiymeti", "vahid qiymeti", "qiymet", "cost", "unit cost", "purchase price", "себестоимость", "цена закупки", "закупочная цена", "цена"] },
  { key: "warehouse", header: "Anbar", type: "text", max: 80, width: 16, aliases: ["anbar", "warehouse", "склад"] },
  { key: "batch", header: "Partiya", type: "text", max: 60, width: 12, aliases: ["partiya", "partiya no", "lot", "batch", "партия"] },
  { key: "expiry", header: "Son istifadə tarixi", type: "date", width: 16,
    aliases: ["son istifade tarixi", "istifade muddeti", "son tarix", "expiry", "expiry date", "best before", "срок годности", "годен до"] },
];

const partyFields = (who: "customer" | "supplier"): Field[] => [
  { key: "name", header: who === "customer" ? "Müştərinin adı *" : "Təchizatçının adı *", type: "text", required: true, max: 120, width: 30,
    aliases: ["ad", "adi", "ad soyad", "musteri", "musterinin adi", "techizatci", "techizatcinin adi", "sirket", "firma", "name", "customer", "supplier", "company",
      "имя", "клиент", "поставщик", "покупатель", "наименование", "контрагент"] },
  { key: "phone", header: "Telefon", type: "phone", max: 40, width: 16, aliases: ["telefon", "tel", "mobil", "nomre", "elaqe", "phone", "mobile", "телефон"] },
  { key: "email", header: "E-poçt", type: "email", width: 22, aliases: ["e poct", "epoct", "email", "e mail", "mail", "почта", "эл почта"] },
  { key: "address", header: "Ünvan", type: "text", max: 300, width: 22, aliases: ["unvan", "rayon", "seher", "address", "city", "адрес", "город"] },
  { key: "notes", header: "Qeyd", type: "text", max: 1000, width: 22, aliases: ["qeyd", "qeydler", "notes", "note", "comment", "примечание", "комментарий"] },
  { key: "debt", header: who === "customer" ? "Bizə borcu, ₼" : "Bizim borcumuz, ₼", type: "money", width: 16,
    aliases: ["borc", "borcu", "bize borcu", "bizim borcumuz", "borc meblegi", "qaliq borc", "mebleg", "debt", "balance", "amount", "долг", "сумма", "задолженность", "сальдо"] },
  { key: "debt_date", header: "Borc tarixi", type: "date", width: 14, aliases: ["borc tarixi", "tarix", "date", "дата", "дата долга"] },
  { key: "due", header: "Ödəniş tarixi", type: "date", width: 14,
    aliases: ["odenis tarixi", "son odenis tarixi", "odeme tarixi", "qaytarma tarixi", "due", "due date", "срок", "срок оплаты"] },
];

export const IMPORT_DEFS: Record<ImportKind, {
  title: string; short: string; fields: Field[]; writePerm: string; module: string; file: string; intro: string;
}> = {
  products: {
    title: "Məhsullar və anbar qalığı", short: "Məhsullar", fields: PRODUCT_FIELDS, writePerm: "inventory.write", module: "products",
    file: "AgroPilot — məhsul idxal şablonu",
    intro: "Hər sətir bir məhsuldur. Qalıq miqdarı yazsanız, məhsul anbara ilkin qalıq kimi daxil edilir.",
  },
  customers: {
    title: "Müştərilər və onların borcları", short: "Müştərilər", fields: partyFields("customer"), writePerm: "contacts.write", module: "customers",
    file: "AgroPilot — müştəri idxal şablonu",
    intro: "Hər sətir bir müştəridir. Dəftərdəki borcu yazsanız, “əvvəlki borc” kimi əlavə olunur.",
  },
  suppliers: {
    title: "Təchizatçılar və bizim borcumuz", short: "Təchizatçılar", fields: partyFields("supplier"), writePerm: "contacts.write", module: "suppliers",
    file: "AgroPilot — təchizatçı idxal şablonu",
    intro: "Hər sətir bir təchizatçıdır. Ona olan borcunuzu yazsanız, “əvvəlki borc” kimi əlavə olunur.",
  },
};

/* ---------------- normalization ---------------- */
export function fold(s: string) {
  return s.toLowerCase()
    .replace(/ə/g, "e").replace(/ı/g, "i").replace(/i̇/g, "i").replace(/ö/g, "o").replace(/ü/g, "u")
    .replace(/ğ/g, "g").replace(/ç/g, "c").replace(/ş/g, "s").replace(/ё/g, "е")
    .replace(/\(.*?\)/g, " ").replace(/₼|\bazn\b|\bmanat\b|\bman\b/g, " ")
    .replace(/[*.,:;_\-/\\'"№#]+/g, " ").replace(/\s+/g, " ").trim();
}

const cellText = (c: RawCell) => (c === null || c === undefined ? "" : typeof c === "number" ? numText(c) : String(c)).trim();
function numText(n: number) {
  if (Number.isInteger(n)) return n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 });
  return String(n);
}

/** "1 250,50 ₼", "1,250.50", "1250,5" → number. */
export function parseNumber(c: RawCell): number | null | "bad" {
  if (c === null || c === "") return null;
  if (typeof c === "number") return Number.isFinite(c) ? c : "bad";
  if (typeof c === "boolean") return "bad";
  let s = c.replace(/[\s\u00a0\u202f]|₼|azn|man\.?/gi, "");
  if (s === "" || s === "-") return null;
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    s = (s.match(/,/g)!.length > 1) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, "");
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return "bad";
  return Number(s);
}

const pad = (n: number) => String(n).padStart(2, "0");
function validIso(y: number, m: number, d: number) {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** Excel date, "25.03.2026", "25/03/26", "2026-03-25" → ISO. */
export function parseDate(c: RawCell, date1904 = false): string | null | "bad" {
  if (c === null || c === "") return null;
  if (typeof c === "number") return serialToIso(c, date1904) ?? "bad";
  if (typeof c === "boolean") return "bad";
  const s = c.trim();
  let m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T].*)?$/.exec(s);
  if (m) return validIso(+m[1], +m[2], +m[3]) ?? "bad";
  m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})(?:\s.*)?$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return validIso(y, +m[2], +m[1]) ?? "bad";
  }
  return "bad";
}

function parseKind(c: RawCell): "input" | "produce" | "other" | null | "bad" {
  const s = fold(cellText(c));
  if (!s) return null;
  if (/^(resurs|xammal|input|giris|material|сырье|материал)/.test(s)) return "input";
  if (/^(mehsul|hazir|mahsul|produce|product|mehsuldar|сбор|продукция|готов|урожай)/.test(s)) return "produce";
  if (/^(diger|other|basqa|прочее|другое)/.test(s)) return "other";
  return "bad";
}

/* ---------------- sheet → rows ---------------- */
export type ImportRow = { row: number; values: Record<string, string | number | null>; errors: string[]; warnings: string[] };
export type ParsedImport = {
  sheet: string; headerRow: number; matched: { key: string; header: string; column: string }[];
  rows: ImportRow[]; ignoredColumns: string[];
};

export class ImportError extends Error {}

function colLetter(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function matchHeader(row: RawCell[], fields: Field[]) {
  const map = new Map<string, number>();
  row.forEach((c, i) => {
    const h = fold(cellText(c));
    if (!h) return;
    for (const f of fields) {
      if (map.has(f.key)) continue;
      if (fold(f.header) === h || f.aliases.some((a) => fold(a) === h)) { map.set(f.key, i); break; }
    }
  });
  return map;
}

const SKIP_SHEETS = /^(numune|telimat|instruction|example|sample)/;
const TOTAL_ROW = /^(cemi|yekun|umumi|total|итого|всего)$/;

export function parseImport(kind: ImportKind, buf: Buffer, fileName: string, today: string): ParsedImport {
  const fields = IMPORT_DEFS[kind].fields;
  const sheets: RawSheet[] = readSpreadsheet(buf, fileName);
  let pick: { sheet: RawSheet; header: number; map: Map<string, number> } | null = null;
  for (const sheet of sheets) {
    if (sheets.length > 1 && SKIP_SHEETS.test(fold(sheet.name))) continue;
    let best: { header: number; map: Map<string, number> } | null = null;
    for (let r = 0; r < Math.min(sheet.rows.length, 20); r++) {
      const map = matchHeader(sheet.rows[r] ?? [], fields);
      if (map.has("name") && (!best || map.size > best.map.size)) best = { header: r, map };
    }
    if (!best) continue;
    const hasData = sheet.rows.slice(best.header + 1).some((r) => cellText(r?.[best!.map.get("name")!] ?? null) !== "");
    if (hasData) { pick = { sheet, ...best }; break; }
    if (!pick) pick = { sheet, ...best };
  }
  if (!pick) throw new ImportError("no_header");

  const { sheet, header, map } = pick;
  // A product list uploaded as customers / suppliers (both have a "name" column).
  if (kind !== "products") {
    const prod = matchHeader(sheet.rows[header] ?? [], PRODUCT_FIELDS);
    if (prod.has("unit") || (prod.has("qty") && !map.has("debt"))) throw new ImportError("wrong_kind");
  }
  const missing = fields.filter((f) => f.required && !map.has(f.key));
  if (missing.length) throw new ImportError(`missing:${missing.map((f) => f.header.replace(" *", "")).join(", ")}`);

  const matchedIdx = new Set(map.values());
  const ignoredColumns = (sheet.rows[header] ?? []).map((c, i) => (!matchedIdx.has(i) && cellText(c) ? cellText(c) : "")).filter(Boolean);

  const rows: ImportRow[] = [];
  const seen = new Map<string, number>();
  const seenSku = new Map<string, number>();
  for (let r = header + 1; r < sheet.rows.length; r++) {
    const raw = sheet.rows[r] ?? [];
    if (fields.every((f) => !map.has(f.key) || cellText(raw[map.get(f.key)!] ?? null) === "")) continue;
    const out: ImportRow = { row: r + 1, values: {}, errors: [], warnings: [] };
    for (const f of fields) {
      const idx = map.get(f.key);
      const c = idx === undefined ? null : raw[idx] ?? null;
      let v: string | number | null = null;
      switch (f.type) {
        case "number": case "money": {
          const n = parseNumber(c);
          if (n === "bad") out.errors.push(`“${f.header.replace(" *", "")}” rəqəm deyil: ${cellText(c)}`);
          else if (n !== null && n < 0) out.errors.push(`“${f.header.replace(" *", "")}” mənfi ola bilməz`);
          else if (n !== null && n > 1e12) out.errors.push(`“${f.header.replace(" *", "")}” çox böyükdür`);
          else v = n === null ? null : Math.round(n * (f.type === "money" ? 1e4 : 1e3)) / (f.type === "money" ? 1e4 : 1e3);
          break;
        }
        case "date": {
          const d = parseDate(c, sheet.date1904);
          if (d === "bad") out.errors.push(`“${f.header}” tarix deyil: ${cellText(c)} (gün.ay.il yazın)`);
          else v = d;
          break;
        }
        case "kind": {
          const k = parseKind(c);
          if (k === "bad") out.errors.push(`“Növ” tanınmadı: ${cellText(c)} (Resurs, Məhsul və ya Digər)`);
          else v = k;
          break;
        }
        case "email": {
          const s = cellText(c);
          if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) out.errors.push(`E-poçt düzgün deyil: ${s}`);
          else if (s.length > 254) out.errors.push("E-poçt çox uzundur");
          else v = s || null;
          break;
        }
        case "phone": {
          let s = cellText(c);
          if (typeof c === "number" && /^994\d{9}$/.test(s)) s = `+${s}`;
          else if (typeof c === "number" && /^\d{9}$/.test(s)) s = `0${s}`;
          v = s ? s.slice(0, f.max ?? 40) : null;
          break;
        }
        default: {
          const s = cellText(c).replace(/\s+/g, " ");
          if (f.max && s.length > f.max) out.errors.push(`“${f.header.replace(" *", "")}” çox uzundur (maks. ${f.max} simvol)`);
          else v = s || null;
        }
      }
      if (f.required && (v === null || v === "")) out.errors.push(`“${f.header.replace(" *", "")}” boşdur`);
      out.values[f.key] = v;
    }
    const name = String(out.values.name ?? "");
    if (name && TOTAL_ROW.test(fold(name))) continue;

    if (name) {
      const key = fold(name);
      if (seen.has(key)) out.errors.push(`Bu ad faylda təkrarlanır (sətir ${seen.get(key)})`);
      else seen.set(key, out.row);
    }
    if (kind === "products") {
      const sku = out.values.sku ? String(out.values.sku).toLowerCase() : "";
      if (sku) {
        if (seenSku.has(sku)) out.errors.push(`Bu kod faylda təkrarlanır (sətir ${seenSku.get(sku)})`);
        else seenSku.set(sku, out.row);
      }
      const qty = Number(out.values.qty ?? 0);
      if (qty > 0 && !out.values.unit_cost) out.warnings.push("Maya dəyəri yoxdur — 0 ₼ yazılacaq, satışda mənfəət düzgün çıxmayacaq");
      if (qty <= 0 && (out.values.unit_cost || out.values.batch || out.values.expiry)) out.warnings.push("Qalıq miqdarı yoxdur — anbara heç nə daxil edilməyəcək");
    } else {
      const debt = Number(out.values.debt ?? 0);
      const dd = out.values.debt_date as string | null;
      const due = out.values.due as string | null;
      if (dd && dd > today) out.errors.push("Borc tarixi gələcəkdədir");
      if (due && due < (dd ?? today) && debt > 0) out.errors.push("Ödəniş tarixi borc tarixindən əvvəldir");
      if (debt <= 0 && (dd || due)) out.warnings.push("Borc məbləği yoxdur — tarix nəzərə alınmayacaq");
      if (debt > 0 && !dd) out.warnings.push("Borc tarixi yoxdur — bu gün yazılacaq");
    }
    if (out.errors.length) out.warnings = [];
    rows.push(out);
    if (rows.length > 2000) throw new ImportError("too_many");
  }

  return {
    sheet: sheet.name, headerRow: header + 1,
    matched: fields.filter((f) => map.has(f.key)).map((f) => ({ key: f.key, header: f.header.replace(" *", ""), column: colLetter(map.get(f.key)!) })),
    rows, ignoredColumns,
  };
}

export const IMPORT_ERRORS: Record<string, string> = {
  bad_file: "Fayl oxunmadı. Excel (.xlsx) və ya CSV faylı seçin.",
  old_xls: "Bu köhnə Excel formatıdır (.xls). Faylı Excel-də açıb “Fərqli saxla → Excel iş kitabı (.xlsx)” seçin və yenidən yükləyin.",
  no_header: "Faylda başlıq sətri tapılmadı. Ən azı “ad” sütunu olmalıdır — şablonu yükləyib ona köçürün.",
  too_many: "Bir dəfəyə ən çox 2000 sətir idxal etmək olar. Faylı hissələrə bölün.",
  too_big: "Fayl çox böyükdür (maks. 4 MB).",
  wrong_kind: "Bu fayl məhsul siyahısına oxşayır (ölçü vahidi / qalıq sütunu var). Onu “Məhsullar və anbar qalığı” bölməsindən idxal edin.",
  empty: "Faylda idxal ediləcək sətir yoxdur.",
};

export function importErrorText(code: string) {
  if (code.startsWith("missing:")) return `Vacib sütun tapılmadı: ${code.slice(8)}. Başlığı şablondakı kimi yazın.`;
  return IMPORT_ERRORS[code] ?? "Fayl oxunarkən xəta baş verdi.";
}

/* ---------------- template ---------------- */
const EXAMPLES: Record<ImportKind, Record<string, string | number>[]> = {
  products: [
    { name: "NPK 15-15-15 gübrə", unit: "kq", category: "Gübrələr", kind: "Resurs", sku: "NPK-50", min_stock: 100, qty: 850, unit_cost: 1.6, warehouse: "Əsas anbar", batch: "", expiry: "" },
    { name: "Pomidor toxumu “Pink”", unit: "paket", category: "Toxumlar", kind: "Resurs", sku: "", min_stock: 10, qty: 40, unit_cost: 12.5, warehouse: "", batch: "L-2026-03", expiry: "2027-12-31" },
    { name: "Pomidor", unit: "kq", category: "Məhsul", kind: "Məhsul", sku: "", min_stock: "", qty: "", unit_cost: "", warehouse: "", batch: "", expiry: "" },
  ],
  customers: [
    { name: "Əli Məmmədov", phone: "+994 50 123 45 67", email: "", address: "Masallı", notes: "", debt: 450, debt_date: "2026-10-15", due: "2026-12-30" },
    { name: "Yaşıl Bağ MMC", phone: "012 555 11 22", email: "info@example.az", address: "Bakı", notes: "Topdan alıcı", debt: "", debt_date: "", due: "" },
  ],
  suppliers: [
    { name: "Aqro Kimya MMC", phone: "+994 55 222 33 44", email: "", address: "Bakı", notes: "Gübrə, dərman", debt: 1200, debt_date: "2026-11-01", due: "2027-01-15" },
    { name: "Toxum Dünyası", phone: "", email: "", address: "Gəncə", notes: "", debt: "", debt_date: "", due: "" },
  ],
};

export function buildTemplate(kind: ImportKind): Buffer {
  const def = IMPORT_DEFS[kind];
  const columns: Column[] = def.fields.map((f) => ({
    header: f.header, key: f.key, width: f.width ?? 16,
    type: f.type === "money" ? "money" : f.type === "number" ? "qty" : f.type === "date" ? "date" : "text",
  }));
  const required = def.fields.filter((f) => f.required).map((f) => f.header.replace(" *", "")).join(" və ");
  return buildXlsx([
    {
      name: def.short, title: `${def.title} — idxal şablonu`,
      subtitle: [def.intro, `* işarəli sütunlar (${required}) mütləqdir, qalanları boş qala bilər. Nümunə üçün “Nümunə” vərəqinə baxın.`],
      columns, rows: [],
    },
    {
      name: "Nümunə", title: "Nümunə — belə doldurun (bu vərəq idxal edilmir)",
      subtitle: def.fields.filter((f) => f.hint).map((f) => `${f.header.replace(" *", "")}: ${f.hint}`),
      columns, rows: EXAMPLES[kind],
    },
  ]);
}
