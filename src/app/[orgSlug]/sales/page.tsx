import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, Table, Td, PageTitle, ExportLink, Badge, StatCard } from "@/components/ui";
import { SaleForm, QuickCustomerForm, PaymentForm } from "@/components/business-forms";
import { loadOperationData, num, today, type Row } from "@/lib/inventory-data";
import { dayOffset } from "@/lib/dates";
import { CancelButton, CancelHistory } from "@/components/cancel";

export default async function SalesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await requireModule(orgSlug, "sales");
  const { locale, t } = await getT();
  const biz = businessConfig(ctx.businessType);
  const supabase = await createOrgClient(ctx.org.id);
  const can = (p: string) => ctx.permissions.has(p);
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const monthStart = today(ctx.timezone).slice(0, 8) + "01";
  const since90 = dayOffset(-90, ctx.timezone);

  const [salesR, recvR, custR, itemsR, ops] = await Promise.all([
    supabase.from("sale_balances").select("id,customer_id,sale_date,due_date,total_amount,paid_amount,outstanding_amount,is_opening").order("sale_date", { ascending: false }).limit(100),
    can("contacts.read") ? supabase.from("customer_balances").select("outstanding_amount,overdue_amount").gt("outstanding_amount", 0).limit(5000) : Promise.resolve({ data: [] as Row[] }),
    can("contacts.read") ? supabase.from("customers").select("id,name").order("name") : Promise.resolve({ data: [] as Row[] }),
    supabase.from("sale_items").select("product_id,quantity,line_total,line_cogs,sales!inner(sale_date)").gte("sales.sale_date", since90).limit(2000),
    can("sales.write") && can("inventory.read") ? loadOperationData(supabase, locale) : Promise.resolve(null),
  ]);
  const sales = (salesR.data ?? []) as Row[];
  const customers = (custR.data ?? []) as Row[];
  const custName = new Map(customers.map((c) => [c.id as string, c.name as string]));
  // Debts carried over from before AgroPilot are balances, not sales.
  const month = sales.filter((s) => s.sale_date >= monthStart && !s.is_opening);
  const monthTotal = month.reduce((a, s) => a + num(s.total_amount), 0);
  const recv = (recvR.data ?? []) as Row[];
  const receivable = can("contacts.read") ? recv.reduce((a, s) => a + num(s.outstanding_amount), 0) : sales.reduce((a, s) => a + num(s.outstanding_amount), 0);
  const overdueRecv = recv.reduce((a, s) => a + num(s.overdue_amount), 0);

  // best sellers over the last 90 days
  const items = (itemsR.data ?? []) as Row[];
  const byProduct = new Map<string, { qty: number; revenue: number; margin: number }>();
  for (const i of items) {
    const g = byProduct.get(i.product_id) ?? { qty: 0, revenue: 0, margin: 0 };
    g.qty += num(i.quantity); g.revenue += num(i.line_total); g.margin += num(i.line_total) - num(i.line_cogs);
    byProduct.set(i.product_id, g);
  }
  const top = [...byProduct].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 8);
  let pInfo = new Map<string, Row>();
  if (top.length) {
    const { data } = await supabase.from("products").select("id,name,unit").in("id", top.map(([id]) => id));
    pInfo = new Map(((data ?? []) as Row[]).map((p) => [p.id as string, p]));
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle action={<><ExportLink href={`/${ctx.org.slug}/export/sales?from=${today(ctx.timezone).slice(0, 4)}-01-01&to=${today(ctx.timezone)}`}>Excel (bu il)</ExportLink><ExportLink href={`/${ctx.org.slug}/reports`}>Digər dövr…</ExportLink></>} sub={`${ctx.org.name} · ${biz.label}`}>{t("sale.title")}</PageTitle>
      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Bu ay satış" value={money(monthTotal)} />
        <StatCard label="Bu ay satış sayı" value={formatNumber(month.length, locale, 0)} />
        <StatCard label="Müştəri borcları" value={money(receivable)} tone={receivable > 0 ? "warn" : undefined} />
      </section>
      {can("contacts.read") && receivable > 0 && (
        <p className="-mt-2 text-sm text-neutral-600">
          {overdueRecv > 0 && <span className="font-medium text-red-700">Vaxtı keçmiş: {money(overdueRecv)}. </span>}
          <a href={`/${ctx.org.slug}/customers`} className="font-medium text-green-700 hover:underline">Borcları müştərilər üzrə gör və ödəniş qəbul et →</a>
        </p>
      )}

      <section className="grid gap-4 2xl:grid-cols-3">
        <div className="2xl:col-span-2">
          <Card title="Son satışlar">
            <Table head={[t("common.date"), t("common.customer"), t("common.total"), t("common.paid"), t("common.outstanding"), t("common.status"), ...(can("sales.write") && can("finance.write") ? [""] : [])]} empty={sales.length === 0 ? "Hələ satış qeyd edilməyib." : undefined}>
              {sales.slice(0, 25).map((s) => (
                <tr key={s.id} className="hover:bg-neutral-50/70">
                  <Td>{formatDate(s.sale_date, locale)}</Td>
                  <Td>{s.customer_id ? <a href={`/${ctx.org.slug}/customers/${s.customer_id}`} className="hover:underline">{custName.get(s.customer_id) ?? "—"}</a> : t("sale.walk_in")}{s.is_opening && <span className="ml-1 text-xs text-neutral-500">(əvvəlki borc)</span>}</Td>
                  <Td right>{money(num(s.total_amount))}</Td>
                  <Td right>{money(num(s.paid_amount))}</Td>
                  <Td right>{money(num(s.outstanding_amount))}</Td>
                  <Td>{num(s.outstanding_amount) <= 0 ? <Badge tone="green">{t("dash.status.paid")}</Badge> : num(s.paid_amount) > 0 ? <Badge tone="amber">{t("dash.status.partial")}</Badge> : <Badge tone="red">{t("dash.status.unpaid")}</Badge>}</Td>
                  {can("sales.write") && can("finance.write") && <Td right><CancelButton slug={ctx.org.slug} kind="sale" id={s.id} /></Td>}
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        <Card title="Ən çox satılanlar" help="Son 90 gün">
          {top.length === 0 ? <p className="py-6 text-center text-sm text-neutral-500">{t("dash.no_data")}</p> : (
            <ul className="space-y-3">
              {top.map(([id, g]) => (
                <li key={id} className="flex items-start justify-between gap-3 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium text-neutral-800">{pInfo.get(id)?.name ?? "—"}</span><span className="text-xs text-neutral-500">{formatNumber(g.qty, locale, 2)} {pInfo.get(id)?.unit ?? ""} · marja {money(g.margin)}</span></span>
                  <span className="shrink-0 font-semibold tabular-nums">{money(g.revenue)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {ops && (
        <section className="grid gap-4 xl:grid-cols-2">
          <Card title={t("sale.new")} help={t("sale.help")}>
            <SaleForm slug={ctx.org.slug} today={today(ctx.timezone)} customers={customers.map((c) => ({ value: c.id, label: c.name }))} products={ops.products} warehouses={ops.warehouses} currency={ctx.currency} />
            {can("contacts.write") && <div className="mt-5 border-t border-neutral-100 pt-5"><QuickCustomerForm slug={ctx.org.slug} /></div>}
          </Card>
          {can("finance.write") && (
            <Card title="Müştəridən ödəniş" help={t("pay.help")}>
              <PaymentForm only="customer_receipt" slug={ctx.org.slug} today={today(ctx.timezone)} purchases={[]}
                sales={sales.filter((s) => num(s.outstanding_amount) > 0).map((s) => ({ value: s.id, label: `${formatDate(s.sale_date, locale)} · ${s.customer_id ? custName.get(s.customer_id) ?? "—" : t("sale.walk_in")} · ${money(num(s.outstanding_amount))}` }))} />
            </Card>
          )}
        </section>
      )}

      <CancelHistory orgId={ctx.org.id} kinds={["sale"]} currency={ctx.currency} />
    </div>
  );
}
