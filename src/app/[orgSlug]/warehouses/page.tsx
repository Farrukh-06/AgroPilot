import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber } from "@/i18n";
import { Card, Badge, Table, Td, PageTitle, Field } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { num, type Row } from "@/lib/inventory-data";
import { createWarehouse } from "@/app/business-actions";

export default async function WarehousesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx || !ctx.permissions.has("inventory.read")) notFound();
  const { locale, t } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const [whR, batchR, prodR] = await Promise.all([
    supabase.from("warehouses").select("id,name,location,is_active").order("name"),
    supabase.from("stock_batches").select("warehouse_id,product_id,qty_on_hand").gt("qty_on_hand", 0),
    supabase.from("products").select("id,qty_on_hand,inventory_value"),
  ]);
  const avg = new Map(((prodR.data ?? []) as Row[]).map((p) => [p.id as string, num(p.qty_on_hand) > 0 ? num(p.inventory_value) / num(p.qty_on_hand) : 0]));
  const stats = new Map<string, { products: Set<string>; value: number }>();
  for (const b of (batchR.data ?? []) as Row[]) {
    const s = stats.get(b.warehouse_id) ?? { products: new Set<string>(), value: 0 };
    s.products.add(b.product_id); s.value += num(b.qty_on_hand) * (avg.get(b.product_id) ?? 0);
    stats.set(b.warehouse_id, s);
  }
  const rows = (whR.data ?? []) as Row[];

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <PageTitle sub={ctx.org.name}>{t("wh.title")}</PageTitle>
      <Card>
        <Table head={[t("common.name"), t("common.location"), t("wh.products"), t("wh.value"), t("common.status")]} empty={rows.length === 0 ? t("inv.no_warehouses") : undefined}>
          {rows.map((w) => (
            <tr key={w.id} className="hover:bg-neutral-50/70">
              <Td><Link href={`/${slug}/warehouses/${w.id}`} className="font-medium text-neutral-900 hover:text-green-700">{w.name}</Link></Td>
              <Td>{w.location ?? "—"}</Td>
              <Td right>{formatNumber(stats.get(w.id)?.products.size ?? 0, locale, 0)}</Td>
              <Td right>{formatMoney(stats.get(w.id)?.value ?? 0, locale, ctx.currency)}</Td>
              <Td>{w.is_active ? <Badge tone="green">{t("common.active")}</Badge> : <Badge>{t("common.archived")}</Badge>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      {ctx.permissions.has("inventory.write") && (
        <Card title={t("wh.new")}>
          <ActionForm action={createWarehouse} submitLabel={t("common.create")}>
            <input type="hidden" name="slug" value={slug} />
            <div className="grid gap-4 sm:grid-cols-2"><Field label={t("common.name")} name="name" required /><Field label={t("common.location")} name="location" /></div>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
