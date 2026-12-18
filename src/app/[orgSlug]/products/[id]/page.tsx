import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber, formatDate } from "@/i18n";
import { Card, Badge, Table, Td, PageTitle, Field, Select, StatCard } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { num, today, type Row } from "@/lib/inventory-data";
import { updateProduct, setProductActive } from "@/app/business-actions";
import { AttributeFields } from "@/components/attribute-fields";
import { attrText, businessConfig } from "@/config/business-types";

export default async function ProductPage({ params }: { params: Promise<{ orgSlug: string; id: string }> }) {
  const { orgSlug, id } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx || !ctx.permissions.has("inventory.read") || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { locale, t } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const canWrite = ctx.permissions.has("inventory.write");

  const { data: p } = await supabase.from("products").select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!p) notFound();
  const [catR, batchR, movR, whR] = await Promise.all([
    supabase.from("product_categories").select("id,name").order("name"),
    supabase.from("stock_batches").select("id,warehouse_id,batch_no,expiry_date,qty_on_hand").eq("product_id", id).gt("qty_on_hand", 0).order("expiry_date", { nullsFirst: false }),
    supabase.from("stock_movements").select("id,movement_date,movement_type,quantity,unit_cost,total_value,warehouse_id,batch_id,created_at").eq("product_id", id)
      .order("movement_date", { ascending: false }).order("created_at", { ascending: false }).limit(25),
    supabase.from("warehouses").select("id,name"),
  ]);
  const cats = (catR.data ?? []) as Row[];
  const wName = new Map(((whR.data ?? []) as Row[]).map((w) => [w.id as string, w.name as string]));
  const batches = (batchR.data ?? []) as Row[];
  const movs = (movR.data ?? []) as Row[];
  const bNo = new Map<string, string>();
  if (movs.length) {
    const { data } = await supabase.from("stock_batches").select("id,batch_no").in("id", movs.map((m) => m.batch_id));
    ((data ?? []) as Row[]).forEach((b) => bNo.set(b.id, b.batch_no));
  }
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const qty = num(p.qty_on_hand);
  const todayIso = today(ctx.timezone);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <Link href={`/${slug}/products`} className="text-sm text-neutral-500 hover:text-neutral-800">← {t("common.back")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle sub={[p.sku, t(`kind.${p.kind}`), ...businessConfig(ctx.businessType).productAttributes.filter((f) => (p.attributes ?? {})[f.key] != null).map((f) => `${f.label}: ${attrText(f, p.attributes[f.key])}`)].filter(Boolean).join(" · ")}>{p.name}</PageTitle>
        <div className="flex items-center gap-3">
          {!p.is_active && <Badge>{t("common.archived")}</Badge>}
          {canWrite && (
            <ActionForm action={setProductActive} variant={p.is_active ? "danger" : "outline"} bare submitLabel={p.is_active ? t("common.archive") : t("common.restore")}
              confirm={p.is_active ? t("confirm.archive_product") : t("confirm.restore_product")} className="flex">
              <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={p.is_active ? "false" : "true"} />
            </ActionForm>
          )}
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard label={t("prod.total_stock")} value={`${formatNumber(qty, locale, 3)} ${p.unit}`} />
        <StatCard label={t("inv.avg_cost")} value={qty > 0 ? money(num(p.inventory_value) / qty) : "—"} />
        <StatCard label={t("common.value")} value={money(num(p.inventory_value))} />
      </section>

      {canWrite && (
        <Card title={t("prod.edit_title")}>
          <ActionForm action={updateProduct} submitLabel={t("common.save")}>
            <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={p.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("common.name")} name="name" required defaultValue={p.name} />
              <Field label={t("prod.sku")} name="sku" defaultValue={p.sku ?? ""} />
              <Select label={t("prod.category")} name="categoryId" defaultValue={p.category_id ?? ""} options={cats.map((c) => ({ value: c.id, label: c.name }))} placeholder={t("prod.no_category")} />
              <Select label={t("prod.kind")} name="kind" defaultValue={p.kind} options={[{ value: "input", label: t("kind.input") }, { value: "produce", label: t("kind.produce") }, { value: "other", label: t("kind.other") }]} />
              <Field label={t("prod.min_stock")} name="minStock" type="number" step="0.001" min="0" defaultValue={String(num(p.min_stock))} />
              <AttributeFields fields={businessConfig(ctx.businessType).productAttributes} values={p.attributes ?? {}} />
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-neutral-700">{t("common.unit")}</span>
                <input value={p.unit} disabled className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-500" />
                <span className="mt-1 block text-xs text-neutral-400">{t("prod.unit_locked")}</span>
              </label>
            </div>
          </ActionForm>
        </Card>
      )}

      <Card title={t("prod.stock_by_batch")}>
        <Table head={[t("common.warehouse"), t("inv.batch_no"), t("inv.expiry"), t("inv.on_hand")]} empty={batches.length === 0 ? t("prod.no_stock") : undefined}>
          {batches.map((b) => (
            <tr key={b.id}>
              <Td>{wName.get(b.warehouse_id) ?? "—"}</Td><Td>{b.batch_no}</Td>
              <Td>{b.expiry_date ? <>{formatDate(b.expiry_date, locale)} {b.expiry_date < todayIso && <Badge tone="red">{t("inv.expired")}</Badge>}</> : "—"}</Td>
              <Td right>{formatNumber(num(b.qty_on_hand), locale, 3)} {p.unit}</Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title={t("prod.history")}>
        <Table head={[t("common.date"), t("mov.type"), t("common.warehouse"), t("mov.batch"), t("mov.qty"), t("mov.unit_cost"), t("mov.value")]} empty={movs.length === 0 ? t("common.empty") : undefined}>
          {movs.map((m) => {
            const q = num(m.quantity);
            return (
              <tr key={m.id}>
                <Td>{formatDate(m.movement_date, locale)}</Td>
                <Td><Badge tone={q > 0 ? "green" : "amber"}>{t(`mov.type.${m.movement_type}`)}</Badge></Td>
                <Td>{wName.get(m.warehouse_id) ?? "—"}</Td><Td>{bNo.get(m.batch_id) ?? "—"}</Td>
                <Td right><span className={q > 0 ? "text-green-700" : "text-red-600"}>{q > 0 ? "+" : "−"}{formatNumber(Math.abs(q), locale, 3)}</span></Td>
                <Td right>{money(num(m.unit_cost))}</Td><Td right>{money(Math.abs(num(m.total_value)))}</Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
