import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber } from "@/i18n";
import { Card, Badge, Table, Td, PageTitle, ExportLink, ImportLink, Field, Select } from "@/components/ui";
import { ActionForm } from "@/components/form";
import Pagination from "@/components/pagination";
import { cleanSearch, num, type Row } from "@/lib/inventory-data";
import { createProduct, createCategory, updateCategory, deleteCategory } from "@/app/business-actions";
import { AttributeFields } from "@/components/attribute-fields";
import { attrText, businessConfig } from "@/config/business-types";

const PAGE = 15;

export default async function ProductsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx || !ctx.permissions.has("inventory.read")) notFound();
  const { locale, t } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const canWrite = ctx.permissions.has("inventory.write");
  const slug = ctx.org.slug;
  const biz = businessConfig(ctx.businessType);
  // Up to two type-specific columns (e.g. crop + variety, class + active ingredient).
  const attrCols = biz.productAttributes.slice(0, 2);

  const q = cleanSearch(sp.q ?? "");
  const cat = sp.cat ?? "";
  const status = sp.status === "archived" || sp.status === "all" ? sp.status : "active";
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);

  let query = supabase.from("products")
    .select("id,name,sku,unit,kind,min_stock,qty_on_hand,inventory_value,is_active,category_id,attributes", { count: "exact" })
    .order("name").range((page - 1) * PAGE, page * PAGE - 1);
  if (status !== "all") query = query.eq("is_active", status === "active");
  if (cat === "none") query = query.is("category_id", null);
  else if (/^[0-9a-f-]{36}$/i.test(cat)) query = query.eq("category_id", cat);
  if (q) query = query.or([`name.ilike.%${q}%`, `sku.ilike.%${q}%`, ...attrCols.filter((f) => f.kind === "text").map((f) => `attributes->>${f.key}.ilike.%${q}%`)].join(","));

  const [{ data, count }, catR] = await Promise.all([query, supabase.from("product_categories").select("id,name").order("name")]);
  const rows = (data ?? []) as Row[];
  const cats = (catR.data ?? []) as Row[];
  const catName = new Map(cats.map((c) => [c.id as string, c.name as string]));
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => `/${slug}/products?${new URLSearchParams({ ...(q && { q }), ...(cat && { cat }), status, page: String(p) })}`;
  const money = (n: number) => formatMoney(n, locale, ctx.currency);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle action={<>{ctx.permissions.has("inventory.write") && <ImportLink href={`/${ctx.org.slug}/import?type=products`} />}<ExportLink href={`/${ctx.org.slug}/export/stock`}>Anbar qalığı — Excel</ExportLink></>} sub={`${ctx.org.name} · ${biz.label}`}>{biz.labels?.products ?? t("prod.title")}</PageTitle>

      <Card>
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end">
          <Field label={t("common.search")} name="q" defaultValue={q} placeholder={t("prod.search")} />
          <Select label={t("prod.category")} name="cat" defaultValue={cat} options={[{ value: "none", label: t("prod.no_category") }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} placeholder={t("common.all")} />
          <Select label={t("prod.status")} name="status" defaultValue={status} options={[{ value: "active", label: t("common.active") }, { value: "archived", label: t("common.archived") }, { value: "all", label: t("common.all") }]} />
          <div className="flex gap-2">
            <button className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800">{t("common.filter")}</button>
            <Link href={`/${slug}/products`} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">{t("common.reset")}</Link>
          </div>
        </form>
      </Card>

      <Card>
        <Table head={[t("common.name"), ...attrCols.map((f) => f.label), t("prod.sku"), t("prod.category"), ...(attrCols.length ? [] : [t("prod.kind")]), t("inv.on_hand"), t("inv.min"), t("inv.avg_cost"), t("common.value"), t("common.status")]}
          empty={rows.length === 0 ? (q || cat || status !== "active" ? t("prod.no_results") : t("inv.no_products")) : undefined}>
          {rows.map((p) => {
            const qty = num(p.qty_on_hand);
            const low = p.is_active && num(p.min_stock) > 0 && qty <= num(p.min_stock);
            return (
              <tr key={p.id} className="hover:bg-neutral-50/70">
                <Td><Link href={`/${slug}/products/${p.id}`} className="font-medium text-neutral-900 hover:text-green-700">{p.name}</Link></Td>
                {attrCols.map((f) => <Td key={f.key}>{attrText(f, (p.attributes ?? {})[f.key])}</Td>)}
                <Td>{p.sku ?? "—"}</Td>
                <Td>{p.category_id ? catName.get(p.category_id) ?? "—" : "—"}</Td>
                {attrCols.length === 0 && <Td>{t(`kind.${p.kind}`)}</Td>}
                <Td right><span className={low ? "font-semibold text-amber-600" : ""}>{formatNumber(qty, locale, 3)} {p.unit}</span></Td>
                <Td right>{formatNumber(num(p.min_stock), locale, 3)}</Td>
                <Td right>{qty > 0 ? money(num(p.inventory_value) / qty) : "—"}</Td>
                <Td right>{money(num(p.inventory_value))}</Td>
                <Td>{p.is_active ? low ? <Badge tone="amber">{t("inv.low_stock")}</Badge> : <Badge tone="green">{t("common.active")}</Badge> : <Badge>{t("common.archived")}</Badge>}</Td>
              </tr>
            );
          })}
        </Table>
        <Pagination page={page} pages={pages} total={total} hrefFor={href} />
      </Card>

      {canWrite && (
        <section className="grid gap-4 xl:grid-cols-2">
          <Card title={t("prod.new")}>
            <ActionForm action={createProduct} submitLabel={t("common.create")}>
              <input type="hidden" name="slug" value={slug} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("common.name")} name="name" required />
                <Field label={t("prod.sku")} name="sku" />
                <Field label={t("prod.unit")} name="unit" required maxLength={16} defaultValue={biz.defaultUnit} />
                <Select label={t("prod.kind")} name="kind" defaultValue={biz.defaultKind} options={[{ value: "input", label: t("kind.input") }, { value: "produce", label: t("kind.produce") }, { value: "other", label: t("kind.other") }]} />
                <Select label={t("prod.category")} name="categoryId" options={cats.map((c) => ({ value: c.id, label: c.name }))} placeholder={t("prod.no_category")} />
                <Field label={t("prod.min_stock")} name="minStock" type="number" step="0.001" min="0" defaultValue="0" />
                <AttributeFields fields={biz.productAttributes} />
              </div>
            </ActionForm>
          </Card>
          <Card title={t("prod.categories")} help={t("prod.cat_manage")}>
            <div className="space-y-3">
              {cats.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-2">
                  <ActionForm action={updateCategory} submitLabel={t("common.rename")} variant="outline" bare className="flex min-w-0 flex-1 items-center gap-2">
                    <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={c.id} />
                    <input name="name" defaultValue={c.name} required maxLength={80} aria-label={t("common.name")} className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm outline-none focus:border-green-600" />
                  </ActionForm>
                  <ActionForm action={deleteCategory} submitLabel={t("common.delete")} variant="danger" bare confirm={t("confirm.delete_category")} className="flex">
                    <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={c.id} />
                  </ActionForm>
                </div>
              ))}
              <ActionForm action={createCategory} submitLabel={t("common.add")} className="flex items-end gap-2 border-t border-neutral-100 pt-4">
                <input type="hidden" name="slug" value={slug} />
                <div className="flex-1"><Field label={t("prod.new_category")} name="name" required /></div>
              </ActionForm>
            </div>
          </Card>
        </section>
      )}
    </div>
  );
}
