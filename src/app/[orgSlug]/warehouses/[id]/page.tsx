import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber, formatDate } from "@/i18n";
import { Card, Badge, Table, Td, PageTitle, Field, StatCard } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { loadOperationData, num, today, type Row } from "@/lib/inventory-data";
import { updateWarehouse, setWarehouseActive } from "@/app/business-actions";
import { TransferForm } from "@/components/business-forms";

export default async function WarehousePage({ params }: { params: Promise<{ orgSlug: string; id: string }> }) {
  const { orgSlug, id } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx || !ctx.permissions.has("inventory.read") || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { locale, t } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const canWrite = ctx.permissions.has("inventory.write");
  const { data: w } = await supabase.from("warehouses").select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!w) notFound();

  const [batchR, prodR, ops] = await Promise.all([
    supabase.from("stock_batches").select("id,product_id,batch_no,expiry_date,qty_on_hand").eq("warehouse_id", id).gt("qty_on_hand", 0).order("expiry_date", { nullsFirst: false }),
    supabase.from("products").select("id,name,sku,unit,qty_on_hand,inventory_value"),
    canWrite ? loadOperationData(supabase, locale) : Promise.resolve(null),
  ]);
  const prods = new Map(((prodR.data ?? []) as Row[]).map((p) => [p.id as string, p]));
  const avg = (pid: string) => { const p = prods.get(pid); return p && num(p.qty_on_hand) > 0 ? num(p.inventory_value) / num(p.qty_on_hand) : 0; };
  const batches = (batchR.data ?? []) as Row[];
  const byProduct = new Map<string, number>();
  batches.forEach((b) => byProduct.set(b.product_id, (byProduct.get(b.product_id) ?? 0) + num(b.qty_on_hand)));
  const totalValue = [...byProduct.entries()].reduce((s, [pid, q]) => s + q * avg(pid), 0);
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const todayIso = today(ctx.timezone);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <Link href={`/${slug}/warehouses`} className="text-sm text-neutral-500 hover:text-neutral-800">← {t("common.back")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle sub={w.location ?? undefined}>{w.name}</PageTitle>
        <div className="flex items-center gap-3">
          {!w.is_active && <Badge>{t("common.archived")}</Badge>}
          {canWrite && (
            <ActionForm action={setWarehouseActive} variant={w.is_active ? "danger" : "outline"} bare submitLabel={w.is_active ? t("common.archive") : t("common.restore")}
              confirm={w.is_active ? t("confirm.archive_warehouse") : t("confirm.restore_warehouse")} className="flex">
              <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={w.id} /><input type="hidden" name="active" value={w.is_active ? "false" : "true"} />
            </ActionForm>
          )}
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        <StatCard label={t("wh.products")} value={formatNumber(byProduct.size, locale, 0)} />
        <StatCard label={t("wh.value")} value={money(totalValue)} />
      </section>

      <Card title={t("wh.stock")}>
        <Table head={[t("common.product"), t("inv.on_hand"), t("inv.avg_cost"), t("wh.value")]} empty={byProduct.size === 0 ? t("prod.no_stock") : undefined}>
          {[...byProduct.entries()].map(([pid, q]) => {
            const p = prods.get(pid);
            return (
              <tr key={pid}>
                <Td><Link href={`/${slug}/products/${pid}`} className="font-medium text-neutral-900 hover:text-green-700">{p?.name ?? "—"}</Link></Td>
                <Td right>{formatNumber(q, locale, 3)} {p?.unit}</Td><Td right>{money(avg(pid))}</Td><Td right>{money(q * avg(pid))}</Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <Card title={t("inv.batches")}>
        <Table head={[t("common.product"), t("inv.batch_no"), t("inv.expiry"), t("inv.on_hand")]} empty={batches.length === 0 ? t("prod.no_stock") : undefined}>
          {batches.map((b) => (
            <tr key={b.id}>
              <Td>{prods.get(b.product_id)?.name ?? "—"}</Td><Td>{b.batch_no}</Td>
              <Td>{b.expiry_date ? <>{formatDate(b.expiry_date, locale)} {b.expiry_date < todayIso && <Badge tone="red">{t("inv.expired")}</Badge>}</> : "—"}</Td>
              <Td right>{formatNumber(num(b.qty_on_hand), locale, 3)} {prods.get(b.product_id)?.unit}</Td>
            </tr>
          ))}
        </Table>
      </Card>

      {canWrite && ops && (
        <>
          <Card title={t("inv.tab_transfer")} help={t("inv.transfer_help")}>
            <TransferForm slug={slug} today={today(ctx.timezone)} products={ops.products} warehouses={ops.warehouses} batches={ops.batches} defaultFrom={w.id} />
          </Card>
          <Card title={t("wh.edit")}>
            <ActionForm action={updateWarehouse} submitLabel={t("common.save")}>
              <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={w.id} />
              <div className="grid gap-4 sm:grid-cols-2"><Field label={t("common.name")} name="name" required defaultValue={w.name} /><Field label={t("common.location")} name="location" defaultValue={w.location ?? ""} /></div>
            </ActionForm>
          </Card>
        </>
      )}
    </div>
  );
}
