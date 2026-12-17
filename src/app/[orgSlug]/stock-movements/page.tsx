import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber, formatDate } from "@/i18n";
import { Card, Badge, Table, Td, PageTitle, ExportLink, Field, Select } from "@/components/ui";
import Pagination from "@/components/pagination";
import { num, type Row } from "@/lib/inventory-data";
import { today } from "@/lib/dates";

const PAGE = 25;
const TYPES = ["opening", "purchase_receipt", "consumption", "sale", "write_off", "transfer_out", "transfer_in", "adjustment_in"];
const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default async function MovementsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx || !ctx.permissions.has("inventory.read")) notFound();
  const { locale, t } = await getT();
  const supabase = await createClient();
  const slug = ctx.org.slug;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const f = {
    type: TYPES.includes(sp.type ?? "") ? sp.type! : "", product: UUID.test(sp.product ?? "") ? sp.product! : "",
    wh: UUID.test(sp.wh ?? "") ? sp.wh! : "", from: DATE.test(sp.from ?? "") ? sp.from! : "", to: DATE.test(sp.to ?? "") ? sp.to! : "",
  };

  let q = supabase.from("stock_movements")
    .select("id,movement_date,movement_type,quantity,unit_cost,total_value,product_id,warehouse_id,batch_id,purchase_id,sale_id,expense_id,transfer_id,created_at", { count: "exact" })
    .order("movement_date", { ascending: false }).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (f.type) q = q.eq("movement_type", f.type);
  if (f.product) q = q.eq("product_id", f.product);
  if (f.wh) q = q.eq("warehouse_id", f.wh);
  if (f.from) q = q.gte("movement_date", f.from);
  if (f.to) q = q.lte("movement_date", f.to);

  const [{ data, count }, prodR, whR] = await Promise.all([q, supabase.from("products").select("id,name,unit").order("name"), supabase.from("warehouses").select("id,name").order("name")]);
  const rows = (data ?? []) as Row[];
  const prods = (prodR.data ?? []) as Row[];
  const pMap = new Map(prods.map((p) => [p.id as string, p]));
  const wMap = new Map(((whR.data ?? []) as Row[]).map((w) => [w.id as string, w.name as string]));
  const bNo = new Map<string, string>();
  if (rows.length) {
    const { data: b } = await supabase.from("stock_batches").select("id,batch_no").in("id", rows.map((r) => r.batch_id));
    ((b ?? []) as Row[]).forEach((x) => bNo.set(x.id, x.batch_no));
  }
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => `/${slug}/stock-movements?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(p) })}`;
  const money = (n: number) => formatMoney(n, locale, ctx.currency);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle action={<><ExportLink href={`/${ctx.org.slug}/export/movements?from=${today(ctx.timezone).slice(0, 4)}-01-01&to=${today(ctx.timezone)}`}>Excel (bu il)</ExportLink><ExportLink href={`/${ctx.org.slug}/reports`}>Digər dövr…</ExportLink></>} sub={ctx.org.name}>{t("mov.title")}</PageTitle>
      <Card>
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <Select label={t("mov.filter_type")} name="type" defaultValue={f.type} options={TYPES.map((v) => ({ value: v, label: t(`mov.type.${v}`) }))} placeholder={t("common.all")} />
          <Select label={t("mov.filter_product")} name="product" defaultValue={f.product} options={prods.map((p) => ({ value: p.id, label: p.name }))} placeholder={t("common.all")} />
          <Select label={t("mov.filter_warehouse")} name="wh" defaultValue={f.wh} options={[...wMap.entries()].map(([value, label]) => ({ value, label }))} placeholder={t("common.all")} />
          <Field label={t("mov.from")} name="from" type="date" defaultValue={f.from} />
          <Field label={t("mov.to")} name="to" type="date" defaultValue={f.to} />
          <div className="flex gap-2 lg:col-span-5">
            <button className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800">{t("common.filter")}</button>
            <Link href={`/${slug}/stock-movements`} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">{t("common.reset")}</Link>
          </div>
        </form>
      </Card>
      <Card>
        <Table head={[t("common.date"), t("mov.type"), t("common.product"), t("common.warehouse"), t("mov.batch"), t("mov.qty"), t("mov.unit_cost"), t("mov.value"), t("mov.linked")]}
          empty={rows.length === 0 ? (Object.values(f).some(Boolean) ? t("mov.no_results") : t("common.empty")) : undefined}>
          {rows.map((m) => {
            const qn = num(m.quantity);
            const p = pMap.get(m.product_id);
            return (
              <tr key={m.id} className="hover:bg-neutral-50/70">
                <Td>{formatDate(m.movement_date, locale)}</Td>
                <Td><Badge tone={qn > 0 ? "green" : "amber"}>{t(`mov.type.${m.movement_type}`)}</Badge></Td>
                <Td>{p ? <Link href={`/${slug}/products/${p.id}`} className="hover:text-green-700">{p.name}</Link> : "—"}</Td>
                <Td>{wMap.get(m.warehouse_id) ?? "—"}</Td><Td>{bNo.get(m.batch_id) ?? "—"}</Td>
                <Td right><span className={qn > 0 ? "text-green-700" : "text-red-600"}>{qn > 0 ? "+" : "−"}{formatNumber(Math.abs(qn), locale, 3)} {p?.unit}</span></Td>
                <Td right>{money(num(m.unit_cost))}</Td><Td right>{money(Math.abs(num(m.total_value)))}</Td>
                <Td>
                  <span className="flex gap-1">
                    {m.expense_id && <Badge>{t("mov.linked_expense")}</Badge>}{m.purchase_id && <Badge>{t("mov.linked_purchase")}</Badge>}
                    {m.sale_id && <Badge>{t("mov.linked_sale")}</Badge>}{m.transfer_id && <Badge>{t("inv.tab_transfer")}</Badge>}
                  </span>
                </Td>
              </tr>
            );
          })}
        </Table>
        <Pagination page={page} pages={pages} total={total} hrefFor={href} />
      </Card>
    </div>
  );
}
