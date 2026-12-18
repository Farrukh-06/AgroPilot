import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber, formatDate, INTL_LOCALE } from "@/i18n";
import { Card, Badge, Table, Td, PageTitle, ExportLink, ImportLink } from "@/components/ui";
import { BarChart } from "@/components/charts";
import Tabs from "@/components/tabs";
import { loadOperationData, today, num, type Row } from "@/lib/inventory-data";
import { OpeningStockForm, StockOutForm, TransferForm, AdjustInForm, PurchaseForm, QuickSupplierForm, QuickCostCenterForm } from "@/components/business-forms";
import { dayOffset } from "@/lib/dates";

export default async function InventoryPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx || !ctx.permissions.has("inventory.read")) notFound();
  const { locale, t } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const can = (p: string) => ctx.permissions.has(p);
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const qty = (n: number) => formatNumber(n, locale, 3);
  const compact = (n: number) => new Intl.NumberFormat(INTL_LOCALE[locale], { notation: "compact", maximumFractionDigits: 1 }).format(n);
  const label = (n: number) => (Math.abs(n) >= 10000 ? compact(n) : formatNumber(Math.round(n), locale, 0));
  const in30 = dayOffset(30, ctx.timezone);
  const todayIso = today(ctx.timezone);

  const [prodR, expR, movR, trendR, whR, ops] = await Promise.all([
    supabase.from("products").select("id,name,unit,qty_on_hand,inventory_value,min_stock,is_active"),
    supabase.from("stock_batches").select("id,product_id,warehouse_id,batch_no,expiry_date,qty_on_hand").gt("qty_on_hand", 0).not("expiry_date", "is", null).lte("expiry_date", in30).order("expiry_date").limit(10),
    supabase.from("stock_movements").select("id,movement_date,movement_type,quantity,total_value,product_id,warehouse_id,batch_id,created_at").order("movement_date", { ascending: false }).order("created_at", { ascending: false }).limit(10),
    supabase.rpc("inventory_trend", { p_org: ctx.org.id, p_months: 6 }),
    supabase.from("warehouses").select("id,name"),
    can("inventory.write") ? loadOperationData(supabase, locale, "") : Promise.resolve(null),
  ]);

  const products = (prodR.data ?? []) as Row[];
  const active = products.filter((p) => p.is_active);
  const totalValue = products.reduce((s, p) => s + num(p.inventory_value), 0);
  const low = active.filter((p) => num(p.min_stock) > 0 && num(p.qty_on_hand) <= num(p.min_stock));
  const expiring = (expR.data ?? []) as Row[];
  const pName = new Map(products.map((p) => [p.id as string, p]));
  const wName = new Map(((whR.data ?? []) as Row[]).map((w) => [w.id as string, w.name as string]));
  const batchNo = new Map<string, string>();
  const movements = (movR.data ?? []) as Row[];
  if (movements.length) {
    const { data } = await supabase.from("stock_batches").select("id,batch_no").in("id", movements.map((m) => m.batch_id));
    ((data ?? []) as Row[]).forEach((b) => batchNo.set(b.id, b.batch_no));
  }
  const trend = ((trendR.data ?? []) as Row[]).map((r) => ({
    label: new Intl.DateTimeFormat(INTL_LOCALE[locale], { month: "short", timeZone: "UTC" }).format(new Date(r.month + "T00:00:00Z")),
    closing: num(r.closing_value), inn: num(r.stock_in), out: num(r.stock_out),
  }));
  const hasTrend = trend.some((r) => r.inn !== 0 || r.out !== 0 || r.closing !== 0);

  const slug = ctx.org.slug;
  const tabs = ops
    ? [
        can("purchases.write") && {
          id: "receive", label: t("inv.tab_receive"),
          content: (
            <div className="space-y-6">
              <p className="text-sm text-neutral-500">{t("inv.receive_help")}</p>
              <PurchaseForm slug={slug} today={today(ctx.timezone)} suppliers={ops.suppliers} products={ops.products} warehouses={ops.warehouses} currency={ctx.currency} />
              {can("contacts.write") && <div className="border-t border-neutral-100 pt-5"><QuickSupplierForm slug={slug} /></div>}
            </div>
          ),
        },
        { id: "opening", label: t("inv.tab_opening"), content: (<div className="space-y-4"><p className="text-sm text-neutral-500">{t("inv.opening_help")}</p><OpeningStockForm slug={slug} today={today(ctx.timezone)} products={ops.products} warehouses={ops.warehouses} /></div>) },
        { id: "consume", label: t("inv.tab_consume"), content: (<div className="space-y-4"><p className="text-sm text-neutral-500">{t("inv.consume_help")}</p><StockOutForm slug={slug} today={today(ctx.timezone)} products={ops.products} warehouses={ops.warehouses} batches={ops.batches} costCenters={ops.costCenters} reasons={["consumption"]} />{can("finance.write") && <div className="border-t border-neutral-100 pt-5"><QuickCostCenterForm slug={slug} /></div>}</div>) },
        {
          id: "adjust", label: t("inv.tab_adjust"),
          content: (
            <div className="grid gap-8 xl:grid-cols-2">
              <div className="space-y-4"><h3 className="font-semibold text-neutral-900">{t("inv.adjust_increase")}</h3><p className="text-sm text-neutral-500">{t("inv.adjust_increase_help")}</p><AdjustInForm slug={slug} today={today(ctx.timezone)} products={ops.products} warehouses={ops.warehouses} /></div>
              <div className="space-y-4"><h3 className="font-semibold text-neutral-900">{t("inv.adjust_decrease")}</h3><StockOutForm slug={slug} today={today(ctx.timezone)} products={ops.products} warehouses={ops.warehouses} batches={ops.batches} costCenters={[]} reasons={["write_off"]} /></div>
            </div>
          ),
        },
        { id: "transfer", label: t("inv.tab_transfer"), content: (<div className="space-y-4"><p className="text-sm text-neutral-500">{t("inv.transfer_help")}</p><TransferForm slug={slug} today={today(ctx.timezone)} products={ops.products} warehouses={ops.warehouses} batches={ops.batches} /></div>) },
      ].filter(Boolean) as { id: string; label: string; content: React.ReactNode }[]
    : [];

  const kpi = (l: string, v: string, tone?: "warn") => (
    <div className="rounded-2xl border border-neutral-200/70 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <p className="text-sm font-medium text-neutral-500">{l}</p>
      <p className={`mt-1 text-[1.65rem] font-semibold leading-tight tabular-nums ${tone === "warn" ? "text-amber-600" : "text-neutral-900"}`}>{v}</p>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle action={<>{ctx.permissions.has("inventory.write") && <ImportLink href={`/${ctx.org.slug}/import?type=products`} />}<ExportLink href={`/${ctx.org.slug}/export/stock`}>Anbar qalığı — Excel</ExportLink></>} sub={ctx.org.name}>{t("inv.title")}</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpi(t("inv.kpi_products"), formatNumber(active.length, locale, 0))}
        {kpi(t("inv.kpi_value"), money(totalValue))}
        {kpi(t("inv.kpi_low"), formatNumber(low.length, locale, 0), low.length ? "warn" : undefined)}
        {kpi(t("inv.kpi_expiring"), formatNumber(expiring.length, locale, 0), expiring.length ? "warn" : undefined)}
      </section>

      {ops && (ops.products.length === 0 || ops.warehouses.length === 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {ops.products.length === 0 && <span>{t("inv.no_products")} <Link href={`/${slug}/products`} className="font-semibold underline">{t("nav.products")}</Link></span>}
          {ops.warehouses.length === 0 && <span>{t("inv.no_warehouses")} <Link href={`/${slug}/warehouses`} className="font-semibold underline">{t("nav.warehouses")}</Link></span>}
        </div>
      )}

      {tabs.length > 0 && (
        <Card title={t("inv.operations")}>
          <Tabs tabs={tabs} />
        </Card>
      )}

      <section className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title={t("inv.trend")} help={t("inv.trend_help")}>
            {!hasTrend ? (
              <p className="py-10 text-center text-sm text-neutral-500">{t("dash.no_data")}</p>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
                  <span><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-green-600" />{t("inv.stock_in")}: <b className="tabular-nums">{money(trend.reduce((s, r) => s + r.inn, 0))}</b></span>
                  <span><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-amber-500" />{t("inv.stock_out")}: <b className="tabular-nums">{money(trend.reduce((s, r) => s + r.out, 0))}</b></span>
                  <span>{t("inv.closing_value")}: <b className="tabular-nums">{money(trend[trend.length - 1].closing)}</b></span>
                </div>
                <BarChart data={trend.map((r) => ({ label: r.label, a: r.inn, b: r.out }))} aName={t("inv.stock_in")} bName={t("inv.stock_out")}
                  aColor="#16a34a" bColor="#f59e0b" fmtAxis={compact} fmtLabel={label} fmtFull={money}
                  yTitle={t("dash.axis_amount", { currency: ctx.currency })} xTitle={t("dash.axis_month")} />
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead><tr className="text-neutral-400"><th className="py-1 pr-3 text-left font-medium" />{trend.map((r) => <th key={r.label} className="px-2 py-1 text-right font-medium">{r.label}</th>)}</tr></thead>
                    <tbody>
                      <tr><td className="py-1 pr-3 font-medium text-neutral-600">{t("inv.closing_value")}</td>{trend.map((r, i) => <td key={i} className="px-2 py-1 text-right text-neutral-800">{formatNumber(r.closing, locale, 2)}</td>)}</tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </div>
        <Card title={t("dash.alerts")}>
          <div className="space-y-5 text-sm">
            <div>
              <p className="mb-2 flex items-center justify-between font-semibold text-neutral-800">{t("inv.low_stock_list")}<Badge tone={low.length ? "amber" : "neutral"}>{low.length}</Badge></p>
              {low.length === 0 ? <p className="text-xs text-neutral-400">{t("inv.low_stock_none")}</p> : (
                <ul className="space-y-2">{low.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex justify-between gap-3"><Link href={`/${slug}/products/${p.id}`} className="truncate font-medium text-neutral-800 hover:text-green-700">{p.name}</Link>
                    <span className="shrink-0 tabular-nums text-neutral-500">{qty(num(p.qty_on_hand))} / {qty(num(p.min_stock))} {p.unit}</span></li>
                ))}</ul>
              )}
            </div>
            <div>
              <p className="mb-2 flex items-center justify-between font-semibold text-neutral-800">{t("inv.expiring_list")}<Badge tone={expiring.length ? "red" : "neutral"}>{expiring.length}</Badge></p>
              {expiring.length === 0 ? <p className="text-xs text-neutral-400">{t("inv.no_expiring")}</p> : (
                <ul className="space-y-2">{expiring.slice(0, 6).map((b) => (
                  <li key={b.id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate"><span className="font-medium text-neutral-800">{pName.get(b.product_id)?.name ?? "—"}</span> <span className="text-neutral-500">· {b.batch_no} · {wName.get(b.warehouse_id) ?? ""}</span></span>
                    <span className="shrink-0 text-right text-xs"><span className="tabular-nums text-neutral-600">{formatDate(b.expiry_date, locale)}</span>{b.expiry_date < todayIso && <> <Badge tone="red">{t("inv.expired")}</Badge></>}</span>
                  </li>
                ))}</ul>
              )}
            </div>
          </div>
        </Card>
      </section>

      <Card title={t("inv.recent")}>
        <Table head={[t("common.date"), t("mov.type"), t("common.product"), t("common.warehouse"), t("mov.batch"), t("mov.qty"), t("mov.value")]} empty={movements.length === 0 ? t("common.empty") : undefined}>
          {movements.map((m) => {
            const q = num(m.quantity);
            return (
              <tr key={m.id} className="hover:bg-neutral-50/70">
                <Td>{formatDate(m.movement_date, locale)}</Td>
                <Td><Badge tone={q > 0 ? "green" : "amber"}>{t(`mov.type.${m.movement_type}`)}</Badge></Td>
                <Td>{pName.get(m.product_id)?.name ?? "—"}</Td>
                <Td>{wName.get(m.warehouse_id) ?? "—"}</Td>
                <Td>{batchNo.get(m.batch_id) ?? "—"}</Td>
                <Td right><span className={q > 0 ? "text-green-700" : "text-red-600"}>{q > 0 ? "+" : "−"}{qty(Math.abs(q))} {pName.get(m.product_id)?.unit}</span></Td>
                <Td right>{money(Math.abs(num(m.total_value)))}</Td>
              </tr>
            );
          })}
        </Table>
        <div className="pt-3 text-right"><Link href={`/${slug}/stock-movements`} className="text-sm font-medium text-green-700 hover:underline">{t("inv.view_all")} →</Link></div>
      </Card>
    </div>
  );
}
