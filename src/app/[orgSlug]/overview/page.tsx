import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber, formatDate, INTL_LOCALE } from "@/i18n";
import { visibleModules } from "@/config/modules";
import { businessConfig } from "@/config/business-types";
import BusinessSection from "@/components/dashboards/business-section";
import { Card, Badge, Table, Td } from "@/components/ui";
import { Icon } from "@/components/icons";
import { BarChart, LineChart, Donut, Sparkline, PALETTE } from "@/components/charts";
import { today, addDays, monthStart } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { activeNotices, NOTICE_KINDS } from "@/lib/notices";

type Report = {
  revenue: number; other_income?: number; expenses_total: number; net_operating_profit: number; closing_inventory_value: number;
  expenses_by_category: Record<string, number>;
};
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Revenue shown on the dashboard: sales plus other income (subsidies, services, rent), so it matches net profit. */
const income = (r: { revenue: number; other_income?: number }) => Number(r.revenue ?? 0) + Number(r.other_income ?? 0);
const COLORS = { revenue: "#16a34a", expenses: "#f59e0b", profit: "#2563eb" };

export default async function OverviewPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();
  const { locale, t } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const can = (p: string) => ctx.permissions.has(p);
  const none = Promise.resolve({ data: null as Row[] | null });

  const tz = ctx.timezone;
  const todayIso = today(tz);
  const notices = await activeNotices(await createClient(), ctx.org.id, ctx.user.id, todayIso, can("org.manage"));
  const in30 = addDays(todayIso, 30);
  const months = Array.from({ length: 6 }, (_, i) => new Date(`${monthStart(i - 5, tz)}T00:00:00Z`));
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const plain = (n: number) => formatNumber(n, locale, 2);
  const compact = (n: number) => new Intl.NumberFormat(INTL_LOCALE[locale], { notation: "compact", maximumFractionDigits: 1 }).format(n);
  const label = (n: number) => (Math.abs(n) >= 10000 ? compact(n) : formatNumber(Math.round(n), locale, 0));
  const pct = (n: number) => new Intl.NumberFormat(INTL_LOCALE[locale], { style: "percent", maximumFractionDigits: 1 }).format(n);
  const monthShort = (d: Date) => new Intl.DateTimeFormat(INTL_LOCALE[locale], { month: "short", timeZone: "UTC" }).format(d);
  const monthLong = new Intl.DateTimeFormat(INTL_LOCALE[locale], { month: "long", year: "numeric", timeZone: "UTC" }).format(months[5]);

  const [reportsRaw, productsR, categoriesR, batchesR, purchasesR, salesR, expensesR, paymentsR, suppliersR, customersR, receivablesR] = await Promise.all([
    can("reports.read") ? Promise.all(months.map((m) => supabase.rpc("monthly_report", { p_org: ctx.org.id, p_month: iso(m) }))) : Promise.resolve(null),
    can("inventory.read") ? supabase.from("products").select("id,name,unit,qty_on_hand,inventory_value,min_stock,category_id,is_active") : none,
    can("inventory.read") ? supabase.from("product_categories").select("id,name") : none,
    can("inventory.read")
      ? supabase.from("stock_batches").select("id,product_id,batch_no,expiry_date,qty_on_hand").gt("qty_on_hand", 0).not("expiry_date", "is", null).lte("expiry_date", in30).order("expiry_date").limit(30)
      : none,
    can("purchases.read") ? supabase.from("purchase_balances").select("id,supplier_id,purchase_date,due_date,total_amount,paid_amount,outstanding_amount,is_opening").order("purchase_date", { ascending: false }).limit(60) : none,
    can("sales.read") ? supabase.from("sale_balances").select("id,customer_id,sale_date,total_amount,paid_amount,outstanding_amount").eq("is_opening", false).order("sale_date", { ascending: false }).limit(8) : none,
    can("finance.read") ? supabase.from("expenses").select("id,category,amount,expense_date,description,source_type,cash_paid,created_at").order("expense_date", { ascending: false }).order("created_at", { ascending: false }).limit(8) : none,
    can("finance.read") ? supabase.from("payments").select("id,kind,amount,paid_on,created_at").order("paid_on", { ascending: false }).order("created_at", { ascending: false }).limit(30) : none,
    can("contacts.read") ? supabase.from("suppliers").select("id,name") : none,
    can("contacts.read") ? supabase.from("customers").select("id,name") : none,
    can("contacts.read") && can("sales.read")
      ? supabase.from("customer_balances").select("id,name,outstanding_amount,overdue_amount,next_due_date,oldest_open_date").gt("outstanding_amount", 0).order("overdue_amount", { ascending: false }).order("outstanding_amount", { ascending: false }).limit(50)
      : none,
  ]);

  const reports: Report[] | null = reportsRaw ? reportsRaw.map((r) => (r.data ?? null) as Report) : null;
  const reportsOk = !!reports && reports.every(Boolean);
  const cur = reportsOk ? reports![5] : null;
  const prev = reportsOk ? reports![4] : null;
  const num = (v: unknown) => Number(v ?? 0);

  const series = reportsOk
    ? {
        revenue: reports!.map((r) => income(r)),
        expenses: reports!.map((r) => num(r.expenses_total)),
        profit: reports!.map((r) => num(r.net_operating_profit)),
        inventory: reports!.map((r) => num(r.closing_inventory_value)),
      }
    : null;
  const hasFinanceData = !!series && [...series.revenue, ...series.expenses].some((v) => v !== 0);
  const labels = months.map(monthShort);

  const products = (productsR.data ?? []) as Row[];
  const categories = new Map(((categoriesR.data ?? []) as Row[]).map((c) => [c.id as string, c.name as string]));
  const productName = new Map(products.map((p) => [p.id as string, p.name as string]));
  const supplierName = new Map(((suppliersR.data ?? []) as Row[]).map((s) => [s.id as string, s.name as string]));
  const customerName = new Map(((customersR.data ?? []) as Row[]).map((c) => [c.id as string, c.name as string]));

  // ---- KPI cards ----
  const kpis = [
    series && { key: "rev", label: t("dash.revenue"), value: income(cur!), prev: income(prev!), spark: series.revenue, color: COLORS.revenue, goodWhenUp: true },
    series && { key: "exp", label: t("dash.expenses"), value: num(cur!.expenses_total), prev: num(prev!.expenses_total), spark: series.expenses, color: COLORS.expenses, goodWhenUp: false },
    series && { key: "net", label: t("dash.net_profit"), value: num(cur!.net_operating_profit), prev: num(prev!.net_operating_profit), spark: series.profit, color: COLORS.profit, goodWhenUp: true },
    can("inventory.read")
      ? {
          key: "inv", label: t("dash.inventory_value"), value: products.reduce((s, p) => s + num(p.inventory_value), 0),
          prev: series ? num(prev!.closing_inventory_value) : null, spark: series ? series.inventory : [], color: "#0891b2", goodWhenUp: true,
        }
      : null,
  ].filter(Boolean) as { key: string; label: string; value: number; prev: number | null; spark: number[]; color: string; goodWhenUp: boolean }[];

  // ---- expense distribution ----
  const expCats = cur ? Object.entries(cur.expenses_by_category ?? {}).map(([k, v]) => ({ key: k, value: num(v) })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value) : [];
  const expTotal = expCats.reduce((s, c) => s + c.value, 0);

  // ---- inventory distribution by category ----
  const invGroups = new Map<string, { name: string; value: number; count: number; qty: string[] }>();
  for (const p of products.filter((x) => num(x.qty_on_hand) > 0)) {
    const key = (p.category_id as string | null) ?? "_none";
    const g = invGroups.get(key) ?? { name: key === "_none" ? t("dash.uncategorized") : categories.get(key) ?? t("dash.uncategorized"), value: 0, count: 0, qty: [] };
    g.value += num(p.inventory_value); g.count += 1;
    if (g.qty.length < 3) g.qty.push(`${formatNumber(num(p.qty_on_hand), locale, 3)} ${p.unit}`);
    invGroups.set(key, g);
  }
  const invList = [...invGroups.values()].sort((a, b) => b.value - a.value);
  const invTotal = invList.reduce((s, g) => s + g.value, 0);

  // ---- alerts ----
  const lowStock = products.filter((p) => p.is_active && num(p.min_stock) > 0 && num(p.qty_on_hand) <= num(p.min_stock));
  const expiring = (batchesR.data ?? []) as Row[];
  const debts = ((purchasesR.data ?? []) as Row[]).filter((p) => num(p.outstanding_amount) > 0)
    .sort((a, b) => String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")));

  const receivables = (receivablesR.data ?? []) as Row[];
  const receivableTotal = receivables.reduce((a, c) => a + num(c.outstanding_amount), 0);

  // ---- recent transactions ----
  type Tx = { date: string; sort: string; type: string; desc: string; amount: number; sign: 1 | -1 | 0; status: string; tone: "green" | "amber" | "red" | "neutral" };
  const payStatus = (r: Row): Pick<Tx, "status" | "tone"> =>
    num(r.outstanding_amount) <= 0 ? { status: t("dash.status.paid"), tone: "green" } : num(r.paid_amount) > 0 ? { status: t("dash.status.partial"), tone: "amber" } : { status: t("dash.status.unpaid"), tone: "red" };
  const txs: Tx[] = [
    ...((salesR.data ?? []) as Row[]).map((r): Tx => ({ date: r.sale_date, sort: r.sale_date, type: t("dash.txn.sale"), desc: customerName.get(r.customer_id) ?? t("dash.walk_in"), amount: num(r.total_amount), sign: 1, ...payStatus(r) })),
    ...((purchasesR.data ?? []) as Row[]).filter((r) => !r.is_opening).slice(0, 8).map((r): Tx => ({ date: r.purchase_date, sort: r.purchase_date, type: t("dash.txn.purchase"), desc: supplierName.get(r.supplier_id) ?? "—", amount: num(r.total_amount), sign: 0, ...payStatus(r) })),
    ...((expensesR.data ?? []) as Row[]).map((r): Tx => ({
      date: r.expense_date, sort: r.expense_date, type: t("dash.txn.expense"), desc: [t(`cat.${r.category}`), r.description].filter(Boolean).join(" · "),
      amount: num(r.amount), sign: -1, status: r.cash_paid ? t("dash.status.paid") : t("dash.status.non_cash"), tone: r.cash_paid ? "green" : "neutral",
    })),
    // A lump-sum payment is stored once per settled document: show it as the one payment it was.
    ...Object.values(((paymentsR.data ?? []) as Row[]).reduce<Record<string, Row>>((acc, x) => {
      const key = `${x.kind}|${x.created_at}|${x.paid_on}`;
      acc[key] = acc[key] ? { ...acc[key], amount: num(acc[key].amount) + num(x.amount) } : { ...x };
      return acc;
    }, {})).map((r): Tx => ({
      date: r.paid_on, sort: r.paid_on, type: r.kind === "supplier_payment" ? t("dash.txn.payment_out") : t("dash.txn.payment_in"), desc: t(`pay.${r.kind}`),
      amount: num(r.amount), sign: r.kind === "supplier_payment" ? -1 : 1, status: t("dash.status.completed"), tone: "green",
    })),
  ].sort((a, b) => b.sort.localeCompare(a.sort)).slice(0, 10);

  // Quick actions that match the business type (only modules this business actually uses).
  const biz = businessConfig(ctx.businessType);
  const quickKeys = biz.site ? (["crops", "inventory", "sales", "expenses"] as const) : (["sales", "purchases", "products", "inventory"] as const);
  const enabled = visibleModules(ctx.businessType, ctx.permissions);
  const quick = quickKeys.map((k) => enabled.find((m) => m.key === k)).filter((m): m is NonNullable<typeof m> => !!m);
  const quickLabel: Record<string, string> = {
    purchases: t("ov.qa_purchase"), sales: t("ov.qa_sale"), expenses: t("ov.qa_expense"),
    inventory: biz.site ? t("ov.qa_consume") : "Ehtiyat qalığı",
    crops: "Yığım / əkin qeyd et",
    products: biz.value === "seeds_nursery" ? "Yeni sort" : biz.value === "agrochemical" ? "Yeni preparat" : "Yeni məhsul",
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{ctx.org.name}</h1>
          <p className="mt-1 text-sm text-neutral-500">
            {biz.short} · {t("dash.greeting")} · {t("dash.period_note", { month: monthLong })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {quick.map((m) =>
            m.built ? (
              <Link key={m.key} href={`/${ctx.org.slug}/${m.path}`} className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-medium text-neutral-700 shadow-sm hover:border-green-600 hover:text-green-800">
                <Icon name={m.key} className="h-4 w-4" />{quickLabel[m.key]}
              </Link>
            ) : (
              <span key={m.key} className="inline-flex items-center gap-2 rounded-lg border border-dashed border-neutral-200 px-3 py-2 text-sm text-neutral-400">
                <Icon name={m.key} className="h-4 w-4" />{quickLabel[m.key]} · {t("common.soon")}
              </span>
            ),
          )}
        </div>
      </div>

      {/* Business-type specific dashboard */}
      <BusinessSection ctx={ctx} locale={locale} />

      {kpis.length > 0 && <h2 className="pt-2 text-lg font-semibold tracking-tight text-neutral-900">Maliyyə icmalı</h2>}

      {/* KPI cards */}
      {kpis.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((k) => {
            const change = k.prev === null || k.prev === 0 ? null : (k.value - k.prev) / Math.abs(k.prev);
            const up = change !== null && change >= 0;
            const good = change === null ? null : up === k.goodWhenUp;
            return (
              <div key={k.key} className="rounded-2xl border border-neutral-200/70 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-neutral-500">{k.label}</p>
                  {k.spark.length > 1 && <Sparkline values={k.spark} color={k.color} />}
                </div>
                <p className="mt-1 text-[1.65rem] font-semibold leading-tight tracking-tight tabular-nums text-neutral-900">{money(k.value)}</p>
                <div className="mt-3 flex items-center gap-2 text-xs">
                  {change === null ? (
                    <span className="text-neutral-400">{t("dash.no_prev")}</span>
                  ) : (
                    <>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${good ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
                        {up ? "▲" : "▼"} {pct(Math.abs(change))}
                      </span>
                      <span className="text-neutral-500">{t("dash.vs_prev")}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Revenue vs expenses + expense distribution */}
      {series && (
        <section className="grid gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <Card title={t("dash.rev_vs_exp")} help={t("dash.last6")}>
              {!hasFinanceData ? (
                <p className="py-12 text-center text-sm text-neutral-500">{t("dash.no_data")}</p>
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap gap-x-8 gap-y-2">
                    <Legend color={COLORS.revenue} name={t("dash.revenue")} total={money(series.revenue.reduce((a, b) => a + b, 0))} sum={t("dash.sum")} />
                    <Legend color={COLORS.expenses} name={t("dash.expenses")} total={money(series.expenses.reduce((a, b) => a + b, 0))} sum={t("dash.sum")} />
                  </div>
                  <BarChart
                    data={labels.map((l, i) => ({ label: l, a: series.revenue[i], b: series.expenses[i] }))}
                    aName={t("dash.revenue")} bName={t("dash.expenses")} aColor={COLORS.revenue} bColor={COLORS.expenses}
                    fmtAxis={compact} fmtLabel={label} fmtFull={money}
                    yTitle={t("dash.axis_amount", { currency: ctx.currency })} xTitle={t("dash.axis_month")}
                  />
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-xs tabular-nums">
                      <thead><tr className="text-neutral-400"><th className="py-1 pr-3 text-left font-medium" />{labels.map((l) => <th key={l} className="px-2 py-1 text-right font-medium">{l}</th>)}</tr></thead>
                      <tbody>
                        <tr><td className="py-1 pr-3 font-medium" style={{ color: COLORS.revenue }}>{t("dash.revenue")}</td>{series.revenue.map((v, i) => <td key={i} className="px-2 py-1 text-right text-neutral-700">{plain(v)}</td>)}</tr>
                        <tr><td className="py-1 pr-3 font-medium" style={{ color: COLORS.expenses }}>{t("dash.expenses")}</td>{series.expenses.map((v, i) => <td key={i} className="px-2 py-1 text-right text-neutral-700">{plain(v)}</td>)}</tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Card>
          </div>
          <Card title={t("dash.expense_dist")} help={`${t("dash.this_month")} · ${monthLong}`}>
            {expTotal <= 0 ? (
              <p className="py-12 text-center text-sm text-neutral-500">{t("dash.no_data")}</p>
            ) : (
              <Donut
                segments={expCats.map((c, i) => ({ label: t(`cat.${c.key}`), value: c.value, color: PALETTE[i % PALETTE.length] }))}
                total={expTotal} fmtMoney={money} fmtPct={pct} shareLabel={t("dash.share")}
              />
            )}
          </Card>
        </section>
      )}

      {/* Financial performance + inventory distribution */}
      <section className="grid gap-4 xl:grid-cols-3">
        {series && (
          <div className="xl:col-span-2">
            <Card title={t("dash.performance")} help={t("dash.last6")}>
              {!hasFinanceData ? (
                <p className="py-12 text-center text-sm text-neutral-500">{t("dash.no_data")}</p>
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap gap-x-8 gap-y-2">
                    <Legend color={COLORS.revenue} name={t("dash.revenue")} total={money(series.revenue[5])} sum={t("dash.latest")} />
                    <Legend color={COLORS.expenses} name={t("dash.expenses")} total={money(series.expenses[5])} sum={t("dash.latest")} />
                    <Legend color={COLORS.profit} name={t("dash.net_profit")} total={money(series.profit[5])} sum={t("dash.latest")} />
                  </div>
                  <LineChart
                    labels={labels}
                    series={[
                      { name: t("dash.revenue"), color: COLORS.revenue, values: series.revenue },
                      { name: t("dash.expenses"), color: COLORS.expenses, values: series.expenses },
                      { name: t("dash.net_profit"), color: COLORS.profit, values: series.profit },
                    ]}
                    fmtAxis={compact} fmtFull={money} fmtLabel={label}
                    yTitle={t("dash.axis_amount", { currency: ctx.currency })} xTitle={t("dash.axis_month")}
                  />
                </>
              )}
            </Card>
          </div>
        )}
        {can("inventory.read") && (
          <div className={series ? "" : "xl:col-span-3"}>
            <Card title={t("dash.inv_dist")} help={t("dash.by_category")}>
              {invTotal <= 0 ? (
                <p className="py-12 text-center text-sm text-neutral-500">{t("dash.no_data")}</p>
              ) : (
                <ul className="space-y-4">
                  {invList.map((g, i) => (
                    <li key={g.name}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-center gap-2 font-medium text-neutral-800">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                          <span className="truncate">{g.name}</span>
                        </span>
                        <span className="tabular-nums font-semibold text-neutral-900">{money(g.value)}</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-neutral-100">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(2, (g.value / invTotal) * 100)}%`, background: PALETTE[i % PALETTE.length] }} />
                      </div>
                      <div className="mt-1 flex justify-between gap-3 text-xs text-neutral-500">
                        <span className="truncate">{t("dash.items", { n: g.count })} · {g.qty.join(", ")}</span>
                        <span className="tabular-nums">{pct(g.value / invTotal)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}
      </section>

      {/* Recent transactions + alerts */}
      <section className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title={t("dash.recent")}>
            <Table head={[t("common.date"), t("common.type"), t("common.description"), t("common.amount"), t("common.status")]} empty={txs.length === 0 ? t("dash.no_tx") : undefined}>
              {txs.map((x, i) => (
                <tr key={i} className="hover:bg-neutral-50/70">
                  <Td>{formatDate(x.date, locale)}</Td>
                  <Td>{x.type}</Td>
                  <td className="max-w-[16rem] truncate px-3 py-2 text-neutral-600">{x.desc}</td>
                  <Td right>
                    <span className={x.sign > 0 ? "font-medium text-green-700" : x.sign < 0 ? "font-medium text-red-600" : "font-medium text-neutral-800"}>
                      {x.sign > 0 ? "+" : x.sign < 0 ? "−" : ""}{money(x.amount)}
                    </span>
                  </Td>
                  <Td><Badge tone={x.tone}>{x.status}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        <Card title={t("dash.alerts")}>
          <div className="space-y-5">
            {notices.length > 0 && (
              <section data-testid="agropilot-notices">
                <h3 className="mb-2 text-sm font-semibold text-neutral-800">AgroPilot-dan</h3>
                <ul className="space-y-2">
                  {notices.map((n) => (
                    <li key={n.id} className={`rounded-lg border px-3 py-2 text-sm ${n.kind === "warning" ? "border-red-200 bg-red-50/60" : n.kind === "payment" ? "border-amber-200 bg-amber-50/60" : "border-sky-200 bg-sky-50/60"}`}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-neutral-900">{n.title}</span>
                        <Badge tone={NOTICE_KINDS[n.kind].tone}>{NOTICE_KINDS[n.kind].label}</Badge>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-neutral-700">{n.body}</p>
                      <p className="mt-1 text-xs text-neutral-500">{formatDate(n.created_at.slice(0, 10), locale)}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <AlertGroup title={t("dash.alert_low")} count={lowStock.length} visible={can("inventory.read")} tone="amber" empty={t("dash.no_alerts")}>
              {lowStock.slice(0, 5).map((p) => (
                <AlertRow key={p.id} title={p.name} sub={t("dash.left", { qty: formatNumber(num(p.qty_on_hand), locale, 3), unit: p.unit, min: formatNumber(num(p.min_stock), locale, 3) })} />
              ))}
            </AlertGroup>
            <AlertGroup title={t("dash.alert_expiring")} count={expiring.length} visible={can("inventory.read")} tone="red" empty={t("dash.no_alerts")}>
              {expiring.slice(0, 5).map((b) => (
                <AlertRow key={b.id} title={`${productName.get(b.product_id) ?? "—"} · ${b.batch_no}`}
                  sub={t("dash.expires", { date: formatDate(b.expiry_date, locale) })} badge={b.expiry_date < todayIso ? t("inv.expired") : undefined} />
              ))}
            </AlertGroup>
            <AlertGroup title={t("dash.alert_debts")} count={debts.length} visible={can("purchases.read")} tone="red" empty={t("dash.no_alerts")}>
              {debts.slice(0, 5).map((d) => (
                <AlertRow key={d.id} title={supplierName.get(d.supplier_id) ?? t("common.supplier")}
                  sub={d.due_date ? t("dash.due", { date: formatDate(d.due_date, locale) }) : formatDate(d.purchase_date, locale)}
                  value={money(num(d.outstanding_amount))} badge={d.due_date && d.due_date < todayIso ? t("dash.overdue") : undefined} />
              ))}
            </AlertGroup>
            <AlertGroup title={`Müştəri borcları · ${money(receivableTotal)}`} count={receivables.length} visible={can("contacts.read") && can("sales.read")} tone="amber" empty={t("dash.no_alerts")}>
              {receivables.slice(0, 5).map((c) => (
                <AlertRow key={c.id} title={c.name}
                  sub={num(c.overdue_amount) > 0 ? `Vaxtı keçmiş: ${money(num(c.overdue_amount))}` : c.next_due_date ? t("dash.due", { date: formatDate(c.next_due_date, locale) }) : `${formatDate(c.oldest_open_date, locale)} tarixindən`}
                  value={money(num(c.outstanding_amount))} badge={num(c.overdue_amount) > 0 ? t("dash.overdue") : undefined} />
              ))}
              <li className="text-xs"><a href={`/${ctx.org.slug}/customers`} className="font-medium text-green-700 hover:underline">Bütün borclar →</a></li>
            </AlertGroup>
          </div>
        </Card>
      </section>
    </div>
  );
}

function Legend({ color, name, total, sum }: { color: string; name: string; total: string; sum: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="h-3 w-3 rounded-sm" style={{ background: color }} />
      <div>
        <p className="text-xs text-neutral-500">{name}</p>
        <p className="text-sm font-semibold tabular-nums text-neutral-900">
          {total} <span className="text-xs font-normal text-neutral-400">· {sum}</span>
        </p>
      </div>
    </div>
  );
}

function AlertGroup({ title, count, visible, tone, empty, children }: { title: string; count: number; visible: boolean; tone: "amber" | "red"; empty: string; children: React.ReactNode }) {
  if (!visible) return null;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold text-neutral-800"><Icon name="alert" className={`h-4 w-4 ${count ? (tone === "red" ? "text-red-500" : "text-amber-500") : "text-neutral-300"}`} />{title}</p>
        <Badge tone={count ? tone : "neutral"}>{count}</Badge>
      </div>
      {count === 0 ? <p className="pl-6 text-xs text-neutral-400">{empty}</p> : <ul className="space-y-2 pl-6">{children}</ul>}
    </div>
  );
}

function AlertRow({ title, sub, value, badge }: { title: string; sub: string; value?: string; badge?: string }) {
  return (
    <li className="flex items-start justify-between gap-3 text-sm">
      <div className="min-w-0">
        <p className="truncate font-medium text-neutral-800">{title}</p>
        <p className="text-xs text-neutral-500">{sub}</p>
      </div>
      <div className="shrink-0 text-right">
        {value && <p className="font-semibold tabular-nums text-neutral-900">{value}</p>}
        {badge && <Badge tone="red">{badge}</Badge>}
      </div>
    </li>
  );
}
