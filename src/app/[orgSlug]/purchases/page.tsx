import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, Table, Td, PageTitle, ExportLink, Badge, StatCard } from "@/components/ui";
import { PurchaseForm, QuickSupplierForm, PaymentForm } from "@/components/business-forms";
import { loadOperationData, num, today, type Row } from "@/lib/inventory-data";
import { CancelButton, CancelHistory } from "@/components/cancel";

export default async function PurchasesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await requireModule(orgSlug, "purchases");
  const { locale, t } = await getT();
  const biz = businessConfig(ctx.businessType);
  const supabase = await createOrgClient(ctx.org.id);
  const can = (p: string) => ctx.permissions.has(p);
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const todayIso = today(ctx.timezone);
  const monthStart = todayIso.slice(0, 8) + "01";

  const [purR, supR, ops] = await Promise.all([
    supabase.from("purchase_balances").select("id,supplier_id,purchase_date,due_date,total_amount,paid_amount,outstanding_amount,is_opening").order("purchase_date", { ascending: false }).limit(100),
    can("contacts.read") ? supabase.from("suppliers").select("id,name").order("name") : Promise.resolve({ data: [] as Row[] }),
    can("purchases.write") && can("inventory.read") ? loadOperationData(supabase, locale) : Promise.resolve(null),
  ]);
  const purchases = (purR.data ?? []) as Row[];
  const supName = new Map(((supR.data ?? []) as Row[]).map((s) => [s.id as string, s.name as string]));
  const month = purchases.filter((p) => p.purchase_date >= monthStart && !p.is_opening);
  const debt = purchases.reduce((a, p) => a + num(p.outstanding_amount), 0);
  const overdue = purchases.filter((p) => num(p.outstanding_amount) > 0 && p.due_date && p.due_date < todayIso);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle action={<><ExportLink href={`/${ctx.org.slug}/export/purchases?from=${today(ctx.timezone).slice(0, 4)}-01-01&to=${today(ctx.timezone)}`}>Excel (bu il)</ExportLink><ExportLink href={`/${ctx.org.slug}/reports`}>Digər dövr…</ExportLink></>} sub={`${ctx.org.name} · ${biz.label}`}>{biz.labels?.purchases ?? t("pur.title")}</PageTitle>
      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Bu ay satınalma" value={money(month.reduce((a, p) => a + num(p.total_amount), 0))} />
        <StatCard label="Təchizatçı borcu" value={money(debt)} tone={debt > 0 ? "warn" : undefined} />
        <StatCard label="Vaxtı keçmiş ödənişlər" value={formatNumber(overdue.length, locale, 0)} tone={overdue.length ? "warn" : undefined} />
      </section>

      <Card title="Son satınalmalar">
        <Table head={[t("common.date"), t("common.supplier"), t("pur.due"), t("common.total"), t("common.paid"), t("common.outstanding"), t("common.status"), ...(can("purchases.write") && can("finance.write") ? [""] : [])]} empty={purchases.length === 0 ? "Hələ satınalma qeyd edilməyib." : undefined}>
          {purchases.slice(0, 25).map((p) => (
            <tr key={p.id} className="hover:bg-neutral-50/70">
              <Td>{formatDate(p.purchase_date, locale)}</Td>
              <Td>{supName.get(p.supplier_id) ?? "—"}{p.is_opening && <span className="ml-1 text-xs text-neutral-500">(əvvəlki borc)</span>}</Td>
              <Td>{p.due_date ? formatDate(p.due_date, locale) : "—"}</Td>
              <Td right>{money(num(p.total_amount))}</Td>
              <Td right>{money(num(p.paid_amount))}</Td>
              <Td right>{money(num(p.outstanding_amount))}</Td>
              <Td>{num(p.outstanding_amount) <= 0 ? <Badge tone="green">{t("dash.status.paid")}</Badge> : p.due_date && p.due_date < todayIso ? <Badge tone="red">{t("dash.overdue")}</Badge> : num(p.paid_amount) > 0 ? <Badge tone="amber">{t("dash.status.partial")}</Badge> : <Badge tone="red">{t("dash.status.unpaid")}</Badge>}</Td>
              {can("purchases.write") && can("finance.write") && <Td right><CancelButton slug={ctx.org.slug} kind="purchase" id={p.id} /></Td>}
            </tr>
          ))}
        </Table>
      </Card>

      {ops && (
        <section className="grid gap-4 xl:grid-cols-2">
          <Card title={t("pur.new")} help={biz.site
            ? `Toxum, şitil, gübrə, dərman, plyonka, yanacaq alışını qeyd edin — anbara mədaxil olunur. Tam ödənilməyən (nisyə) alış təchizatçı borcuna yazılır. Resurs ${biz.site.plural.toLowerCase()} üzrə sərf olunanda xərc sayılır.`
            : t("pur.help")}>
            <PurchaseForm slug={ctx.org.slug} today={todayIso} suppliers={ops.suppliers} products={ops.products} warehouses={ops.warehouses} currency={ctx.currency} />
            {can("contacts.write") && <div className="mt-5 border-t border-neutral-100 pt-5"><QuickSupplierForm slug={ctx.org.slug} /></div>}
          </Card>
          {can("finance.write") && (
            <Card title="Təchizatçıya ödəniş" help={t("pay.help")}>
              <PaymentForm only="supplier_payment" slug={ctx.org.slug} today={todayIso} sales={[]}
                purchases={purchases.filter((p) => num(p.outstanding_amount) > 0).map((p) => ({ value: p.id, label: `${formatDate(p.purchase_date, locale)} · ${supName.get(p.supplier_id) ?? "—"} · ${money(num(p.outstanding_amount))}` }))} />
            </Card>
          )}
        </section>
      )}

      <CancelHistory orgId={ctx.org.id} kinds={["purchase"]} currency={ctx.currency} />
    </div>
  );
}
