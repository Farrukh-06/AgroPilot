import type { createClient } from "@/lib/supabase/server";
import type { OrgContext } from "@/lib/org-context";
import { num, type Row } from "@/lib/inventory-data";
import { today as todayIn, addDays } from "@/lib/dates";
import { PARTY, loadPartyLedger, type PartyKind } from "@/lib/debts";
import type { Column, Sheet } from "@/lib/xlsx";
import { loadPayments } from "@/lib/payments";

type Supa = Awaited<ReturnType<typeof createClient>>;
type T = (key: string, vars?: Record<string, string | number>) => string;

export type ExportKey = "pnl" | "sales" | "purchases" | "expenses" | "incomes" | "payments" | "stock" | "movements" | "customers" | "suppliers" | "statement";
export type ExportParams = { from: string; to: string; id?: string; kind?: PartyKind };
type Env = { s: Supa; ctx: OrgContext; t: T; p: ExportParams; today: string };

export type ExportDef = {
  key: ExportKey;
  title: string;
  description: string;
  /** Module (sidebar path) that must be visible to the user. */
  module: string;
  /** Extra permission needed besides the module's own. */
  permission?: string;
  /** Uses the from/to period. */
  ranged: boolean;
  file: string;
  build: (e: Env) => Promise<Sheet[]>;
};

const ROW_CAP = 50000;
/** PostgREST returns at most 1000 rows per request: page through. */
async function all(q: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; i < ROW_CAP; i += 1000) {
    const { data, error } = await q(i, i + 999);
    if (error) throw error;
    out.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const fmt = (iso: string) => iso.split("-").reverse().join(".");
const period = (p: ExportParams) => `Dövr: ${fmt(p.from)} – ${fmt(p.to)}`;
const head = (e: Env, extra: string[] = []) => [e.ctx.org.name, ...extra, `Hazırlanıb: ${fmt(e.today)} · AgroPilot · Valyuta: ${e.ctx.currency}`];
const cur = (e: Env, label: string) => `${label} (${e.ctx.currency})`;
const nameMap = (rows: Row[]) => new Map(rows.map((r) => [r.id as string, r.name as string]));
const r2 = (n: number) => Math.round(n * 100) / 100;
/** The automatic batch has no real number: leave the cell empty instead of showing "DEFAULT". */
const batchNo = (b: string | null | undefined) => (!b || b === "DEFAULT" ? "" : b);
const amount = (n: number, c: string) => `${new Intl.NumberFormat("az", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} ${c}`;
const daysLate = (due: string | null | undefined, today: string) => (due && due < today ? Math.round((Date.parse(today) - Date.parse(due)) / 864e5) : null);
const payStatus = (total: number, paid: number) => (total - paid <= 0.004 ? "Ödənilib" : paid > 0 ? "Qismən" : "Ödənilməyib");
const METHOD: Record<string, string> = { cash: "Nağd", bank: "Bank / kart", other: "Digər" };

async function lookups(s: Supa, which: ("customers" | "suppliers" | "products" | "warehouses" | "categories" | "batches")[]) {
  const q = {
    customers: () => all((a, b) => s.from("customers").select("id,name").range(a, b)),
    suppliers: () => all((a, b) => s.from("suppliers").select("id,name").range(a, b)),
    products: () => all((a, b) => s.from("products").select("id,name,unit,sku,category_id").range(a, b)),
    warehouses: () => all((a, b) => s.from("warehouses").select("id,name").range(a, b)),
    categories: () => all((a, b) => s.from("product_categories").select("id,name").range(a, b)),
    batches: () => all((a, b) => s.from("stock_batches").select("id,batch_no,expiry_date").range(a, b)),
  };
  const res = await Promise.all(which.map((w) => q[w]()));
  return Object.fromEntries(which.map((w, i) => [w, res[i]])) as Record<(typeof which)[number], Row[]>;
}

/* ------------------------------------------------------------------ */
const pnl: ExportDef = {
  key: "pnl", title: "Aylıq maliyyə hesabatı", module: "reports", permission: "reports.read", ranged: true, file: "maliyye-hesabati",
  description: "Ay-ay gəlir (satış və digər), maya dəyəri, xərclər, mənfəət, marja, pul axını və borc qalıqları; xərclər kateqoriyalar üzrə.",
  async build(e) {
    const months: string[] = [];
    for (let d = e.p.from.slice(0, 8) + "01"; d <= e.p.to && months.length < 36; ) {
      months.push(d);
      const [y, m] = d.split("-").map(Number);
      d = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
    }
    const reps = await Promise.all(months.map((m) => e.s.rpc("monthly_report", { p_org: e.ctx.org.id, p_month: m })));
    const failed = reps.find((r) => r.error);
    if (failed) throw failed.error;
    const monthLabel = (iso: string) => new Intl.DateTimeFormat("az", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
    const data = reps.map((r, i) => ({ month: months[i], r: (r.data ?? {}) as Row }));
    const rows = data.map(({ month, r }) => ({
      month: monthLabel(month), revenue: num(r.revenue), other: num(r.other_income), income: num(r.revenue) + num(r.other_income),
      cogs: num(r.cogs), gross: num(r.gross_profit), expenses: num(r.expenses_total), net: num(r.net_operating_profit),
      margin: num(r.revenue) + num(r.other_income) ? num(r.net_operating_profit) / (num(r.revenue) + num(r.other_income)) : null, cin: num(r.cash_inflows), cout: num(r.cash_outflows), ncash: num(r.net_cash),
      inv: num(r.closing_inventory_value), recv: num(r.customer_receivable_outstanding), debt: num(r.supplier_debt_outstanding),
    }));
    const tot = (k: keyof (typeof rows)[number]) => rows.reduce((a, x) => a + (Number(x[k]) || 0), 0);
    const cols: Column[] = [
      { header: "Ay", key: "month", width: 16 },
      { header: cur(e, "Gəlir (satış)"), key: "revenue", type: "money", total: true },
      { header: cur(e, "Digər gəlir"), key: "other", type: "money", total: true },
      { header: cur(e, "Ümumi gəlir"), key: "income", type: "money", total: true },
      { header: cur(e, "Satılmış malın maya dəyəri"), key: "cogs", type: "money", total: true },
      { header: cur(e, "Ümumi mənfəət"), key: "gross", type: "money", total: true },
      { header: cur(e, "Xərclər"), key: "expenses", type: "money", total: true },
      { header: cur(e, "Xalis mənfəət"), key: "net", type: "money", total: true },
      { header: "Xalis marja", key: "margin", type: "pct", width: 12 },
      { header: cur(e, "Pul daxil oldu"), key: "cin", type: "money", total: true },
      { header: cur(e, "Pul çıxdı"), key: "cout", type: "money", total: true },
      { header: cur(e, "Xalis pul axını"), key: "ncash", type: "money", total: true },
      { header: cur(e, "Ehtiyat dəyəri (ay sonu)"), key: "inv", type: "money" },
      { header: cur(e, "Müştəri borcları (ay sonu)"), key: "recv", type: "money" },
      { header: cur(e, "Təchizatçı borcları (ay sonu)"), key: "debt", type: "money" },
    ];
    const cats = [...new Set(data.flatMap(({ r }) => Object.keys((r.expenses_by_category ?? {}) as Row)))].sort();
    const catRows = cats.map((c) => {
      const row: Row = { cat: e.t(`cat.${c}`) };
      let sum = 0;
      data.forEach(({ month, r }) => { const v = num(((r.expenses_by_category ?? {}) as Row)[c]); row[month] = v; sum += v; });
      row.total = sum; row.share = tot("expenses") ? sum / tot("expenses") : null;
      return row;
    }).sort((a, b) => b.total - a.total);
    const summary = [
      { k: "Gəlir (satış)", v: tot("revenue") }, { k: "Digər gəlir (subsidiya, xidmət, icarə…)", v: tot("other") }, { k: "Ümumi gəlir", v: tot("income") },
      { k: "Satılmış malın maya dəyəri", v: tot("cogs") }, { k: "Ümumi mənfəət", v: tot("gross") },
      { k: "Xərclər", v: tot("expenses") }, { k: "Xalis mənfəət", v: tot("net") },
      { k: "Xalis marja", v: tot("income") ? `${(tot("net") / tot("income") * 100).toFixed(1)}%` : "—" },
      { k: "Xalis pul axını", v: tot("ncash") },
      { k: "Ehtiyat dəyəri (dövrün sonu)", v: rows.at(-1)?.inv ?? 0 },
      { k: "Müştəri borcları (dövrün sonu)", v: rows.at(-1)?.recv ?? 0 }, { k: "Təchizatçı borcları (dövrün sonu)", v: rows.at(-1)?.debt ?? 0 },
    ];
    return [
      { name: "Xülasə", title: "Maliyyə xülasəsi", subtitle: head(e, [period(e.p)]), columns: [{ header: "Göstərici", key: "k", width: 34 }, { header: cur(e, "Məbləğ"), key: "v", type: "money", width: 18 }], rows: summary },
      { name: "Aylar üzrə", title: "Aylıq maliyyə hesabatı", subtitle: head(e, [period(e.p), "Ehtiyat alışı xərc deyil: yalnız satılmış, sərf olunmuş və ya silinmiş ehtiyat xərcə düşür."]), columns: cols, rows, totalLabel: "Cəmi" },
      {
        name: "Xərc kateqoriyaları", title: "Kateqoriyalar üzrə xərclər", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə xərc yoxdur.",
        columns: [{ header: "Kateqoriya", key: "cat", width: 32 }, ...months.map((m): Column => ({ header: monthLabel(m), key: m, type: "money", total: true, width: 14 })), { header: cur(e, "Cəmi"), key: "total", type: "money", total: true }, { header: "Pay", key: "share", type: "pct", width: 9 }],
        rows: catRows,
      },
    ];
  },
};

/* ------------------------------------------------------------------ */
const sales: ExportDef = {
  key: "sales", title: "Satışlar", module: "sales", ranged: true, file: "satislar",
  description: "Hər satış (ödəniş, qalıq borc, mənfəət), satış sətirləri və məhsullar üzrə mənfəət / marja.",
  async build(e) {
    const { s, p } = e;
    const [lk, heads, extra, lines] = await Promise.all([
      lookups(s, ["customers", "products", "warehouses"]),
      all((a, b) => s.from("sale_balances").select("id,customer_id,sale_date,due_date,total_amount,paid_amount,outstanding_amount").eq("is_opening", false).gte("sale_date", p.from).lte("sale_date", p.to).order("sale_date").range(a, b)),
      all((a, b) => s.from("sales").select("id,cogs_total,notes").eq("is_opening", false).gte("sale_date", p.from).lte("sale_date", p.to).range(a, b)),
      all((a, b) => s.from("sale_items").select("sale_id,product_id,warehouse_id,quantity,unit_price,line_total,line_cogs,sales!sale_items_organization_id_sale_id_fkey!inner(sale_date,customer_id)")
        .gte("sales.sale_date", p.from).lte("sales.sale_date", p.to).range(a, b)),
    ]);
    const cust = nameMap(lk.customers), wh = nameMap(lk.warehouses);
    const prod = new Map(lk.products.map((x) => [x.id as string, x]));
    const ex = new Map(extra.map((x) => [x.id as string, x]));
    const rows = heads.map((h) => {
      const cogs = num(ex.get(h.id)?.cogs_total);
      return {
        date: h.sale_date, customer: h.customer_id ? cust.get(h.customer_id) ?? "—" : "Pərakəndə müştəri",
        total: num(h.total_amount), cogs, profit: r2(num(h.total_amount) - cogs),
        margin: num(h.total_amount) ? (num(h.total_amount) - cogs) / num(h.total_amount) : null,
        paid: num(h.paid_amount), out: num(h.outstanding_amount), due: h.due_date, status: payStatus(num(h.total_amount), num(h.paid_amount)),
        late: num(h.outstanding_amount) > 0 ? daysLate(h.due_date, e.today) : null, notes: ex.get(h.id)?.notes ?? "",
      };
    });
    const lineRows = lines
      .map((l): Row => ({ ...l, sale: l.sales as Row }))
      .sort((a, b) => String(a.sale.sale_date).localeCompare(String(b.sale.sale_date)))
      .map((l) => ({
        date: l.sale.sale_date, customer: l.sale.customer_id ? cust.get(l.sale.customer_id) ?? "—" : "Pərakəndə müştəri",
        product: prod.get(l.product_id)?.name ?? "—", unit: prod.get(l.product_id)?.unit ?? "", warehouse: wh.get(l.warehouse_id) ?? "—",
        qty: num(l.quantity), price: num(l.unit_price), total: num(l.line_total), cogs: num(l.line_cogs), profit: r2(num(l.line_total) - num(l.line_cogs)),
      }));
    const byProduct = new Map<string, Row>();
    for (const l of lines) {
      const k = l.product_id as string;
      const cur0 = byProduct.get(k) ?? { product: prod.get(k)?.name ?? "—", unit: prod.get(k)?.unit ?? "", qty: 0, total: 0, cogs: 0, count: 0 };
      cur0.qty += num(l.quantity); cur0.total += num(l.line_total); cur0.cogs += num(l.line_cogs); cur0.count += 1;
      byProduct.set(k, cur0);
    }
    const prodRows = [...byProduct.values()].map((x) => ({ ...x, profit: r2(x.total - x.cogs), margin: x.total ? (x.total - x.cogs) / x.total : null, avg: x.qty ? x.total / x.qty : null }))
      .sort((a, b) => b.profit - a.profit);
    return [
      {
        name: "Satışlar", title: "Satışlar", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə satış yoxdur.", rows,
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Müştəri", key: "customer" },
          { header: cur(e, "Məbləğ"), key: "total", type: "money", total: true }, { header: cur(e, "Maya dəyəri"), key: "cogs", type: "money", total: true },
          { header: cur(e, "Mənfəət"), key: "profit", type: "money", total: true }, { header: "Marja", key: "margin", type: "pct", width: 9 },
          { header: cur(e, "Ödənilib"), key: "paid", type: "money", total: true }, { header: cur(e, "Qalıq borc"), key: "out", type: "money", total: true },
          { header: "Son ödəniş tarixi", key: "due", type: "date", width: 14 }, { header: "Status", key: "status", width: 13 },
          { header: "Gecikmə (gün)", key: "late", type: "int", width: 12 }, { header: "Qeyd", key: "notes", width: 30 },
        ],
      },
      {
        name: "Satış sətirləri", title: "Satış sətirləri (məhsullar üzrə)", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə satış yoxdur.", rows: lineRows,
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Müştəri", key: "customer" }, { header: "Məhsul", key: "product" },
          { header: "Vahid", key: "unit", width: 8 }, { header: "Anbar", key: "warehouse" }, { header: "Miqdar", key: "qty", type: "qty" },
          { header: cur(e, "Qiymət"), key: "price", type: "money" }, { header: cur(e, "Məbləğ"), key: "total", type: "money", total: true },
          { header: cur(e, "Maya dəyəri"), key: "cogs", type: "money", total: true }, { header: cur(e, "Mənfəət"), key: "profit", type: "money", total: true },
        ],
      },
      {
        name: "Məhsul rentabelliyi", title: "Məhsullar üzrə satış və mənfəət", subtitle: head(e, [period(e.p), "Ən çox qazandıran məhsullar yuxarıda."]), totalLabel: "Cəmi", empty: "Bu dövrdə satış yoxdur.", rows: prodRows,
        columns: [
          { header: "Məhsul", key: "product" }, { header: "Vahid", key: "unit", width: 8 }, { header: "Satılan miqdar", key: "qty", type: "qty" },
          { header: cur(e, "Orta qiymət"), key: "avg", type: "money" }, { header: cur(e, "Satış"), key: "total", type: "money", total: true },
          { header: cur(e, "Maya dəyəri"), key: "cogs", type: "money", total: true }, { header: cur(e, "Mənfəət"), key: "profit", type: "money", total: true },
          { header: "Marja", key: "margin", type: "pct", width: 9 }, { header: "Satış sayı", key: "count", type: "int", width: 10 },
        ],
      },
    ];
  },
};

/* ------------------------------------------------------------------ */
const purchases: ExportDef = {
  key: "purchases", title: "Satınalmalar", module: "purchases", ranged: true, file: "satinalmalar",
  description: "Hər alış (ödəniş və qalıq borc) və alış sətirləri: partiya, son istifadə tarixi, maya dəyəri.",
  async build(e) {
    const { s, p } = e;
    const [lk, heads, extra, lines] = await Promise.all([
      lookups(s, ["suppliers", "products", "warehouses", "batches"]),
      all((a, b) => s.from("purchase_balances").select("id,supplier_id,purchase_date,due_date,total_amount,paid_amount,outstanding_amount").eq("is_opening", false).gte("purchase_date", p.from).lte("purchase_date", p.to).order("purchase_date").range(a, b)),
      all((a, b) => s.from("purchases").select("id,notes").eq("is_opening", false).gte("purchase_date", p.from).lte("purchase_date", p.to).range(a, b)),
      all((a, b) => s.from("purchase_items").select("purchase_id,product_id,warehouse_id,batch_id,quantity,unit_cost,line_total,purchases!purchase_items_organization_id_purchase_id_fkey!inner(purchase_date,supplier_id)")
        .gte("purchases.purchase_date", p.from).lte("purchases.purchase_date", p.to).range(a, b)),
    ]);
    const sup = nameMap(lk.suppliers), wh = nameMap(lk.warehouses);
    const prod = new Map(lk.products.map((x) => [x.id as string, x]));
    const batch = new Map(lk.batches.map((x) => [x.id as string, x]));
    const notes = new Map(extra.map((x) => [x.id as string, x.notes as string | null]));
    const rows = heads.map((h) => ({
      date: h.purchase_date, supplier: h.supplier_id ? sup.get(h.supplier_id) ?? "—" : "—", total: num(h.total_amount), paid: num(h.paid_amount),
      out: num(h.outstanding_amount), due: h.due_date, status: payStatus(num(h.total_amount), num(h.paid_amount)),
      late: num(h.outstanding_amount) > 0 ? daysLate(h.due_date, e.today) : null, notes: notes.get(h.id) ?? "",
    }));
    const lineRows = lines
      .map((l): Row => ({ ...l, pur: l.purchases as Row }))
      .sort((a, b) => String(a.pur.purchase_date).localeCompare(String(b.pur.purchase_date)))
      .map((l) => ({
        date: l.pur.purchase_date, supplier: l.pur.supplier_id ? sup.get(l.pur.supplier_id) ?? "—" : "—",
        product: prod.get(l.product_id)?.name ?? "—", unit: prod.get(l.product_id)?.unit ?? "", warehouse: wh.get(l.warehouse_id) ?? "—",
        batch: l.batch_id ? batchNo(batch.get(l.batch_id)?.batch_no) : "", expiry: l.batch_id ? batch.get(l.batch_id)?.expiry_date ?? null : null,
        qty: num(l.quantity), cost: num(l.unit_cost), total: num(l.line_total),
      }));
    return [
      {
        name: "Satınalmalar", title: "Satınalmalar", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə alış yoxdur.", rows,
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Təchizatçı", key: "supplier" },
          { header: cur(e, "Məbləğ"), key: "total", type: "money", total: true }, { header: cur(e, "Ödənilib"), key: "paid", type: "money", total: true },
          { header: cur(e, "Qalıq borc"), key: "out", type: "money", total: true }, { header: "Son ödəniş tarixi", key: "due", type: "date", width: 14 },
          { header: "Status", key: "status", width: 13 }, { header: "Gecikmə (gün)", key: "late", type: "int", width: 12 }, { header: "Qeyd", key: "notes", width: 30 },
        ],
      },
      {
        name: "Alış sətirləri", title: "Alış sətirləri", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə alış yoxdur.", rows: lineRows,
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Təchizatçı", key: "supplier" }, { header: "Məhsul", key: "product" },
          { header: "Vahid", key: "unit", width: 8 }, { header: "Anbar", key: "warehouse" }, { header: "Partiya", key: "batch" },
          { header: "Son istifadə", key: "expiry", type: "date", width: 12 }, { header: "Miqdar", key: "qty", type: "qty", total: true },
          { header: cur(e, "Vahid maya"), key: "cost", type: "money" }, { header: cur(e, "Məbləğ"), key: "total", type: "money", total: true },
        ],
      },
    ];
  },
};

/* ------------------------------------------------------------------ */
const expenses: ExportDef = {
  key: "expenses", title: "Xərclər", module: "expenses", ranged: true, file: "xercler",
  description: "Bütün xərclər (kateqoriya, təsvir, nağd və ya ehtiyatdan) və kateqoriyalar üzrə cəmlər.",
  async build(e) {
    const { s, p, t } = e;
    const rows0 = await all((a, b) => s.from("expenses").select("category,amount,expense_date,description,source_type,cash_paid").gte("expense_date", p.from).lte("expense_date", p.to).order("expense_date").order("created_at").range(a, b));
    const rows = rows0.map((x) => ({
      date: x.expense_date, cat: t(`cat.${x.category}`), desc: x.description ?? "", amount: num(x.amount),
      pay: x.cash_paid ? "Nağd / bank" : "Nağdsız (ehtiyatdan)", src: x.source_type === "manual" ? "Əl ilə" : "Avtomatik",
    }));
    const total = rows.reduce((a, x) => a + x.amount, 0);
    const byCat = new Map<string, number>();
    rows.forEach((x) => byCat.set(x.cat, (byCat.get(x.cat) ?? 0) + x.amount));
    return [
      {
        name: "Xərclər", title: "Xərclər", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə xərc yoxdur.", rows,
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Kateqoriya", key: "cat" }, { header: "Təsvir", key: "desc", width: 40 },
          { header: cur(e, "Məbləğ"), key: "amount", type: "money", total: true }, { header: "Ödəniş", key: "pay" }, { header: "Mənbə", key: "src", width: 11 },
        ],
      },
      {
        name: "Kateqoriyalar", title: "Kateqoriyalar üzrə xərclər", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə xərc yoxdur.",
        rows: [...byCat].sort((a, b) => b[1] - a[1]).map(([cat, v]) => ({ cat, v, share: total ? v / total : null })),
        columns: [{ header: "Kateqoriya", key: "cat", width: 34 }, { header: cur(e, "Məbləğ"), key: "v", type: "money", total: true }, { header: "Pay", key: "share", type: "pct", width: 9 }],
      },
    ];
  },
};

/* ------------------------------------------------------------------ */
const stock: ExportDef = {
  key: "stock", title: "Anbar qalığı", module: "inventory", ranged: false, file: "anbar-qaligi",
  description: "Bu günə hər məhsulun qalığı, dəyəri, orta maya dəyəri, aşağı qalıq və partiyalar (son istifadə tarixi ilə).",
  async build(e) {
    const { s } = e;
    const [lk, products, batches] = await Promise.all([
      lookups(s, ["categories", "warehouses"]),
      all((a, b) => s.from("products").select("id,name,sku,unit,category_id,qty_on_hand,inventory_value,min_stock,is_active").order("name").range(a, b)),
      all((a, b) => s.from("stock_batches").select("product_id,warehouse_id,batch_no,expiry_date,qty_on_hand").gt("qty_on_hand", 0).order("expiry_date", { nullsFirst: false }).range(a, b)),
    ]);
    const cat = nameMap(lk.categories), wh = nameMap(lk.warehouses);
    const pmap = new Map(products.map((x) => [x.id as string, x]));
    const soon = addDays(e.today, 30);
    const rows = products.map((x) => {
      const qty = num(x.qty_on_hand), min = num(x.min_stock);
      return {
        name: x.name, sku: x.sku ?? "", cat: x.category_id ? cat.get(x.category_id) ?? "" : "", unit: x.unit, qty, value: num(x.inventory_value),
        avg: qty > 0 ? num(x.inventory_value) / qty : null, min: min || null,
        state: !x.is_active ? "Deaktiv" : qty <= 0 ? "Qalıq yoxdur" : min > 0 && qty <= min ? "Aşağı qalıq" : "Normal",
      };
    });
    const batchRows = batches.map((b) => ({
      product: pmap.get(b.product_id)?.name ?? "—", unit: pmap.get(b.product_id)?.unit ?? "", warehouse: wh.get(b.warehouse_id) ?? "—",
      batch: batchNo(b.batch_no), expiry: b.expiry_date, qty: num(b.qty_on_hand),
      state: !b.expiry_date ? "" : b.expiry_date < e.today ? "Vaxtı keçib" : b.expiry_date <= soon ? "30 gün ərzində bitir" : "",
    }));
    return [
      {
        name: "Qalıqlar", title: "Anbar qalığı", subtitle: head(e, [`Tarix: ${fmt(e.today)} vəziyyətinə`]), totalLabel: "Cəmi", empty: "Məhsul yoxdur.", rows,
        columns: [
          { header: "Məhsul", key: "name" }, { header: "SKU", key: "sku", width: 12 }, { header: "Kateqoriya", key: "cat" }, { header: "Vahid", key: "unit", width: 8 },
          { header: "Qalıq", key: "qty", type: "qty" }, { header: cur(e, "Orta maya"), key: "avg", type: "money" },
          { header: cur(e, "Dəyər"), key: "value", type: "money", total: true }, { header: "Min. qalıq", key: "min", type: "qty" }, { header: "Vəziyyət", key: "state", width: 14 },
        ],
      },
      {
        name: "Partiyalar", title: "Partiyalar və son istifadə tarixləri", subtitle: head(e, [`Tarix: ${fmt(e.today)} vəziyyətinə`]), empty: "Qalığı olan partiya yoxdur.", rows: batchRows,
        columns: [
          { header: "Məhsul", key: "product" }, { header: "Vahid", key: "unit", width: 8 }, { header: "Anbar", key: "warehouse" }, { header: "Partiya", key: "batch" },
          { header: "Son istifadə", key: "expiry", type: "date", width: 12 }, { header: "Qalıq", key: "qty", type: "qty" }, { header: "Vəziyyət", key: "state", width: 20 },
        ],
      },
    ];
  },
};

/* ------------------------------------------------------------------ */
const movements: ExportDef = {
  key: "movements", title: "Ehtiyat hərəkətləri", module: "stock-movements", ranged: true, file: "ehtiyat-hereketleri",
  description: "Dövr ərzində bütün mədaxil, məxaric, satış, sərfiyyat, silinmə və transferlər.",
  async build(e) {
    const { s, p, t } = e;
    const [lk, mv] = await Promise.all([
      lookups(s, ["products", "warehouses", "batches"]),
      all((a, b) => s.from("stock_movements").select("product_id,warehouse_id,batch_id,movement_type,quantity,unit_cost,total_value,movement_date,notes").gte("movement_date", p.from).lte("movement_date", p.to).order("movement_date").order("created_at").range(a, b)),
    ]);
    const prod = new Map(lk.products.map((x) => [x.id as string, x])), wh = nameMap(lk.warehouses), batch = new Map(lk.batches.map((x) => [x.id as string, x]));
    const rows = mv.map((m) => ({
      date: m.movement_date, type: t(`mov.type.${m.movement_type}`), product: prod.get(m.product_id)?.name ?? "—", unit: prod.get(m.product_id)?.unit ?? "",
      warehouse: wh.get(m.warehouse_id) ?? "—", batch: m.batch_id ? batchNo(batch.get(m.batch_id)?.batch_no) : "",
      qty: num(m.quantity), cost: num(m.unit_cost), value: num(m.total_value), notes: m.notes ?? "",
    }));
    return [{
      name: "Hərəkətlər", title: "Ehtiyat hərəkətləri", subtitle: head(e, [period(e.p), "Müsbət miqdar — mədaxil, mənfi — məxaric."]), totalLabel: "Xalis dəyişiklik", empty: "Bu dövrdə hərəkət yoxdur.", rows,
      columns: [
        { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Növ", key: "type" }, { header: "Məhsul", key: "product" }, { header: "Vahid", key: "unit", width: 8 },
        { header: "Anbar", key: "warehouse" }, { header: "Partiya", key: "batch" }, { header: "Miqdar", key: "qty", type: "qty" },
        { header: cur(e, "Vahid maya"), key: "cost", type: "money" }, { header: cur(e, "Dəyər"), key: "value", type: "money", total: true }, { header: "Qeyd", key: "notes", width: 30 },
      ],
    }];
  },
};

/* ------------------------------------------------------------------ */
function partyList(kind: PartyKind): ExportDef {
  const k = PARTY[kind];
  const c = kind === "customer";
  return {
    key: c ? "customers" : "suppliers", title: c ? "Müştəri borcları" : "Təchizatçı borcları", module: k.module, permission: k.readPerm, ranged: false,
    file: c ? "musteri-borclari" : "techizatci-borclari",
    description: c ? "Bütün müştərilər: borc, vaxtı keçmiş borc, son ödəniş; və hər açıq borc sənədi gecikmə günləri ilə." : "Bütün təchizatçılar: sizin borcunuz, vaxtı keçmiş məbləğ və hər açıq alış.",
    async build(e) {
      const { s } = e;
      const [parties, open] = await Promise.all([
        all((a, b) => s.from(k.view).select("id,name,phone,address,total_amount,paid_amount,outstanding_amount,overdue_amount,oldest_open_date,next_due_date,last_payment_on").order("outstanding_amount", { ascending: false }).order("name").range(a, b)),
        all((a, b) => s.from(k.docs).select(`${k.docFk},${k.docDate},due_date,total_amount,paid_amount,outstanding_amount,is_opening`).gt("outstanding_amount", 0).order(k.docDate).range(a, b)),
      ]);
      const names = nameMap(parties);
      const rows = parties.map((x) => ({
        name: x.name, phone: x.phone ?? "", address: x.address ?? "", total: num(x.total_amount), paid: num(x.paid_amount), out: num(x.outstanding_amount),
        overdue: num(x.overdue_amount), oldest: x.oldest_open_date, next: x.next_due_date, last: x.last_payment_on,
      }));
      const openRows = open.map((d) => ({
        name: names.get(d[k.docFk]) ?? "—", type: d.is_opening ? "Əvvəlki borc" : k.docLabel, date: d[k.docDate], due: d.due_date,
        total: num(d.total_amount), paid: num(d.paid_amount), out: num(d.outstanding_amount), late: daysLate(d.due_date, e.today),
      })).sort((a, b) => (b.late ?? -1) - (a.late ?? -1) || String(a.date).localeCompare(String(b.date)));
      return [
        {
          name: c ? "Müştərilər" : "Təchizatçılar", title: c ? "Müştəri borcları" : "Təchizatçılara borclar", subtitle: head(e, [`Tarix: ${fmt(e.today)} vəziyyətinə`]),
          totalLabel: "Cəmi", empty: c ? "Müştəri yoxdur." : "Təchizatçı yoxdur.", rows,
          columns: [
            { header: c ? "Müştəri" : "Təchizatçı", key: "name" }, { header: "Telefon", key: "phone", width: 15 }, { header: "Ünvan", key: "address" },
            { header: cur(e, c ? "Ümumi satış" : "Ümumi alış"), key: "total", type: "money", total: true }, { header: cur(e, "Ödənilib"), key: "paid", type: "money", total: true },
            { header: cur(e, "Qalıq borc"), key: "out", type: "money", total: true }, { header: cur(e, "Vaxtı keçmiş"), key: "overdue", type: "money", total: true },
            { header: "Ən köhnə borc", key: "oldest", type: "date", width: 13 }, { header: "Növbəti son tarix", key: "next", type: "date", width: 14 }, { header: "Son ödəniş", key: "last", type: "date", width: 12 },
          ],
        },
        {
          name: "Açıq borclar", title: "Açıq borc sənədləri", subtitle: head(e, [`Tarix: ${fmt(e.today)} vəziyyətinə`, "Ən çox gecikənlər yuxarıda."]),
          totalLabel: "Cəmi", empty: "Açıq borc yoxdur.", rows: openRows,
          columns: [
            { header: c ? "Müştəri" : "Təchizatçı", key: "name" }, { header: "Növ", key: "type", width: 14 }, { header: "Tarix", key: "date", type: "date", width: 12 },
            { header: "Son ödəniş tarixi", key: "due", type: "date", width: 14 }, { header: cur(e, "Məbləğ"), key: "total", type: "money", total: true },
            { header: cur(e, "Ödənilib"), key: "paid", type: "money", total: true }, { header: cur(e, "Qalıq"), key: "out", type: "money", total: true },
            { header: "Gecikmə (gün)", key: "late", type: "int", width: 12 },
          ],
        },
      ];
    },
  };
}

/* ------------------------------------------------------------------ */
const statement: ExportDef = {
  key: "statement", title: "Hesab çıxarışı", module: "customers", ranged: false, file: "hesab-cixarisi",
  description: "Bir müştəri və ya təchizatçı üzrə bütün borclar və ödənişlər, qalıqla.",
  async build(e) {
    const kind: PartyKind = e.p.kind === "supplier" ? "supplier" : "customer";
    const k = PARTY[kind];
    const { data: party } = await e.s.from(k.view).select("id,name,phone,address,outstanding_amount,overdue_amount").eq("id", e.p.id ?? "").maybeSingle();
    if (!party) throw new NotFound();
    const pr = party as Row;
    const { docs, entries } = await loadPartyLedger(e.s, kind, pr.id, num(pr.outstanding_amount), 5000);
    const info = [
      `${k.single}: ${pr.name}${pr.phone ? ` · ${pr.phone}` : ""}${pr.address ? ` · ${pr.address}` : ""}`,
      `Cari borc: ${amount(num(pr.outstanding_amount), e.ctx.currency)}${num(pr.overdue_amount) > 0 ? ` (vaxtı keçmiş: ${amount(num(pr.overdue_amount), e.ctx.currency)})` : ""}`,
    ];
    return [
      {
        name: "Hesab çıxarışı", title: `Hesab çıxarışı — ${pr.name}`, subtitle: head(e, info), totalLabel: "Dövriyyə", empty: "Əməliyyat yoxdur.",
        rows: entries.map((x) => ({ date: x.date, label: x.label, debit: x.debit || null, credit: x.credit || null, balance: x.balance })),
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Əməliyyat", key: "label", width: 36 },
          { header: cur(e, "Borc (+)"), key: "debit", type: "money", total: true }, { header: cur(e, "Ödəniş (−)"), key: "credit", type: "money", total: true },
          { header: cur(e, "Qalıq"), key: "balance", type: "money" },
        ],
      },
      {
        name: "Açıq borclar", title: `Açıq borclar — ${pr.name}`, subtitle: head(e, info), totalLabel: "Cəmi", empty: "Açıq borc yoxdur.",
        rows: docs.filter((d) => num(d.outstanding_amount) > 0).sort((a, b) => String(a[k.docDate]).localeCompare(String(b[k.docDate]))).map((d) => ({
          type: d.is_opening ? "Əvvəlki borc" : k.docLabel, date: d[k.docDate], due: d.due_date, total: num(d.total_amount), paid: num(d.paid_amount),
          out: num(d.outstanding_amount), late: daysLate(d.due_date, e.today),
        })),
        columns: [
          { header: "Növ", key: "type", width: 14 }, { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Son ödəniş tarixi", key: "due", type: "date", width: 14 },
          { header: cur(e, "Məbləğ"), key: "total", type: "money", total: true }, { header: cur(e, "Ödənilib"), key: "paid", type: "money", total: true },
          { header: cur(e, "Qalıq"), key: "out", type: "money", total: true }, { header: "Gecikmə (gün)", key: "late", type: "int", width: 12 },
        ],
      },
    ];
  },
};

export class NotFound extends Error {}

/* ------------------------------------------------------------------ */
const incomes: ExportDef = {
  key: "incomes", title: "Gəlirlər", module: "income", ranged: true, file: "gelirler",
  description: "Bütün gəlirlər: satışlardan gələn və digər gəlirlər (subsidiya, xidmət, icarə), mənbələr üzrə cəmlər.",
  async build(e) {
    const { s, p, t } = e;
    const [lk, rows0] = await Promise.all([
      lookups(s, ["customers"]),
      all((a, b) => s.from("incomes").select("category,source_type,amount,income_date,description,sales!incomes_organization_id_sale_id_fkey(customer_id)")
        .gte("income_date", p.from).lte("income_date", p.to).order("income_date").order("created_at").range(a, b)),
    ]);
    const cust = nameMap(lk.customers);
    const rows = rows0.map((x) => {
      const cid = (x.sales as Row | null)?.customer_id as string | undefined;
      return {
        date: x.income_date, cat: t(`inccat.${x.category}`), src: x.source_type === "sale" ? "Satış (avtomatik)" : "Əl ilə",
        who: x.source_type === "sale" ? (cid ? cust.get(cid) ?? "—" : "Pərakəndə müştəri") : "", desc: x.source_type === "sale" ? "" : x.description ?? "",
        amount: num(x.amount),
      };
    });
    const total = rows.reduce((a, x) => a + x.amount, 0);
    const byCat = new Map<string, number>();
    rows.forEach((x) => byCat.set(x.cat, (byCat.get(x.cat) ?? 0) + x.amount));
    return [
      {
        name: "Gəlirlər", title: "Gəlirlər", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə gəlir yoxdur.", rows,
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "Mənbə", key: "cat", width: 24 }, { header: "Müştəri", key: "who" },
          { header: "Təsvir", key: "desc", width: 36 }, { header: cur(e, "Məbləğ"), key: "amount", type: "money", total: true }, { header: "Necə yaranıb", key: "src", width: 18 },
        ],
      },
      {
        name: "Mənbələr", title: "Mənbələr üzrə gəlir", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə gəlir yoxdur.",
        rows: [...byCat].sort((a, b) => b[1] - a[1]).map(([cat, v]) => ({ cat, v, share: total ? v / total : null })),
        columns: [{ header: "Mənbə", key: "cat", width: 34 }, { header: cur(e, "Məbləğ"), key: "v", type: "money", total: true }, { header: "Pay", key: "share", type: "pct", width: 9 }],
      },
    ];
  },
};

/* ------------------------------------------------------------------ */
const payments: ExportDef = {
  key: "payments", title: "Ödənişlər", module: "payments", ranged: true, file: "odenisler",
  description: "Müştərilərdən alınan və təchizatçılara edilən bütün ödənişlər: tarix, kim, üsul, məbləğ; üsullar üzrə cəmlər.",
  async build(e) {
    const list = (await loadPayments(e.s, e.p.from, e.p.to)).reverse();
    const rows = list.map((x) => ({
      date: x.paidOn, dir: x.kind === "customer_receipt" ? "Daxil oldu" : "Ödənildi", who: x.partyName, method: METHOD[x.method] ?? x.method,
      notes: x.notes ?? "", docs: x.docs,
      inAmt: x.kind === "customer_receipt" ? x.amount : 0, outAmt: x.kind === "supplier_payment" ? x.amount : 0,
    }));
    const byMethod = new Map<string, { inAmt: number; outAmt: number }>();
    rows.forEach((x) => { const c = byMethod.get(x.method) ?? { inAmt: 0, outAmt: 0 }; c.inAmt += x.inAmt; c.outAmt += x.outAmt; byMethod.set(x.method, c); });
    return [
      {
        name: "Ödənişlər", title: "Ödənişlər", subtitle: head(e, [period(e.p), "Bir neçə borcu bağlayan ödəniş bir sətirdə göstərilir."]), totalLabel: "Cəmi", empty: "Bu dövrdə ödəniş yoxdur.", rows,
        columns: [
          { header: "Tarix", key: "date", type: "date", width: 12 }, { header: "İstiqamət", key: "dir", width: 12 }, { header: "Müştəri / təchizatçı", key: "who" },
          { header: "Üsul", key: "method", width: 13 }, { header: cur(e, "Daxil oldu"), key: "inAmt", type: "money", total: true },
          { header: cur(e, "Ödənildi"), key: "outAmt", type: "money", total: true }, { header: "Bağlanan sənəd", key: "docs", type: "int", width: 10 }, { header: "Qeyd", key: "notes", width: 30 },
        ],
      },
      {
        name: "Üsullar", title: "Ödəniş üsulları üzrə", subtitle: head(e, [period(e.p)]), totalLabel: "Cəmi", empty: "Bu dövrdə ödəniş yoxdur.",
        rows: [...byMethod].map(([method, v]) => ({ method, inAmt: v.inAmt, outAmt: v.outAmt, net: r2(v.inAmt - v.outAmt) })),
        columns: [{ header: "Üsul", key: "method", width: 20 }, { header: cur(e, "Daxil oldu"), key: "inAmt", type: "money", total: true }, { header: cur(e, "Ödənildi"), key: "outAmt", type: "money", total: true }, { header: cur(e, "Xalis"), key: "net", type: "money", total: true }],
      },
    ];
  },
};

export const EXPORTS: ExportDef[] = [pnl, sales, purchases, expenses, incomes, payments, stock, movements, partyList("customer"), partyList("supplier"), statement];
export const exportByKey = (key: string) => EXPORTS.find((x) => x.key === key);

/** Module and permission needed for an export (the statement depends on the party kind). */
export function exportGate(def: ExportDef, kind?: PartyKind) {
  if (def.key !== "statement") return { module: def.module, permission: def.permission };
  const k = PARTY[kind === "supplier" ? "supplier" : "customer"];
  return { module: k.module, permission: k.readPerm };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validIso = (v: string | null) => !!v && ISO.test(v) && !Number.isNaN(Date.parse(v));
/** Period from query params; defaults to the current month in the org's time zone. */
export function resolvePeriod(from: string | null, to: string | null, tz: string) {
  const today = todayIn(tz);
  let f = validIso(from) ? from! : today.slice(0, 8) + "01";
  let t = validIso(to) ? to! : today;
  if (f > t) [f, t] = [t, f];
  return { from: f, to: t, today };
}
