import Link from "next/link";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, Table, Td, PageTitle, Field, Select, Badge, StatCard, TextArea, inputCls } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { recordTreatment, deleteTreatment } from "@/app/business-actions";
import { num, today, type Row } from "@/lib/inventory-data";

const DAY = 86_400_000;
const daysUntil = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const DOSE_UNITS = ["ml/10 l", "q/10 l", "ml/l", "q/l", "l/ha", "kq/ha", "ml/100 m²", "q/100 m²"];

export default async function TreatmentsPage({ params, searchParams }: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ site?: string }>;
}) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await requireModule(orgSlug, "treatments");
  const { locale } = await getT();
  const biz = businessConfig(ctx.businessType);
  const site = biz.site!;
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const canWrite = ctx.permissions.has("production.write");
  const canStock = ctx.permissions.has("inventory.write");
  const canMoney = ctx.permissions.has("finance.read");
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const todayIso = today(ctx.timezone);
  const monthStart = todayIso.slice(0, 8) + "01";
  const siteFilter = sp.site && /^[0-9a-f-]{36}$/i.test(sp.site) ? sp.site : "";

  let tq = supabase.from("crop_treatments")
    .select("id,crop_cycle_id,cost_center_id,treated_on,product_name,active_ingredient,target,dose,dose_unit,quantity_used,product_id,phi_days,safe_harvest_on,operator,notes,expense_id")
    .eq("organization_id", ctx.org.id).order("treated_on", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  if (siteFilter) tq = tq.eq("cost_center_id", siteFilter);

  const [trR, cyclesR, sitesR, prodR, whR] = await Promise.all([
    tq,
    supabase.from("crop_cycles").select("id,crop,variety,stage,cost_center_id").eq("organization_id", ctx.org.id).order("crop"),
    supabase.from("cost_centers").select("id,name").eq("organization_id", ctx.org.id).eq("type", ctx.businessType).order("name"),
    supabase.from("products").select("id,name,unit,qty_on_hand,attributes,product_categories(name)").eq("organization_id", ctx.org.id).eq("is_active", true).order("name"),
    canStock ? supabase.from("warehouses").select("id,name").eq("organization_id", ctx.org.id).eq("is_active", true).order("name") : Promise.resolve({ data: [] as Row[] }),
  ]);
  const list = (trR.data ?? []) as Row[];
  const cycles = (cyclesR.data ?? []) as Row[];
  const sites = (sitesR.data ?? []) as Row[];
  const products = (prodR.data ?? []) as Row[];
  const warehouses = (whR.data ?? []) as Row[];
  const siteName = new Map(sites.map((s) => [s.id as string, s.name as string]));
  const cycleById = new Map(cycles.map((c) => [c.id as string, c]));
  const unit = new Map(products.map((p) => [p.id as string, p.unit as string]));
  const cycleLabel = (c: Row | undefined) => c ? `${c.crop}${c.variety ? ` · ${c.variety}` : ""}${c.cost_center_id ? ` — ${siteName.get(c.cost_center_id) ?? ""}` : ""}` : "—";
  const active = cycles.filter((c) => c.stage !== "completed");

  // Plant-protection products first: the ones with a waiting period or an active ingredient.
  const isPpp = (p: Row) => !!(p.attributes?.phi_days || p.attributes?.active_ingredient) || /mühafizə|pestisid|dərman/i.test((p.product_categories as Row | null)?.name ?? "");
  const ppp = products.filter(isPpp);
  const productOpts = [...ppp, ...products.filter((p) => !isPpp(p))].map((p) => ({
    value: p.id,
    label: `${p.name}${p.attributes?.phi_days ? ` · gözləmə ${p.attributes.phi_days} gün` : ""} · qalıq ${formatNumber(num(p.qty_on_hand), locale, 2)} ${p.unit}`,
  }));

  // Crops that may not be harvested yet: the latest safe date per cycle (unfiltered, all greenhouses).
  const { data: lockedR } = await supabase.from("crop_treatments").select("crop_cycle_id,product_name,treated_on,safe_harvest_on")
    .eq("organization_id", ctx.org.id).gt("safe_harvest_on", todayIso).order("safe_harvest_on", { ascending: false });
  const locked = new Map<string, Row>();
  for (const r of (lockedR ?? []) as Row[]) if (!locked.has(r.crop_cycle_id)) locked.set(r.crop_cycle_id, r);

  // Cost of the products used, from the expenses the log booked.
  let monthCost = 0;
  if (canMoney) {
    const ids = list.filter((r) => r.expense_id && r.treated_on >= monthStart).map((r) => r.expense_id as string);
    if (ids.length) {
      const { data } = await supabase.from("expenses").select("amount").eq("organization_id", ctx.org.id).in("id", ids);
      monthCost = ((data ?? []) as Row[]).reduce((a, e) => a + num(e.amount), 0);
    }
  }
  const thisMonth = list.filter((r) => r.treated_on >= monthStart);
  const chip = (on: boolean, href: string, label: string) => (
    <Link key={href} href={href} className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${on ? "border-primary bg-green-50 text-green-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>{label}</Link>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle sub={`${ctx.org.name} · ${biz.label}`}>Dərmanlama jurnalı</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bu ay dərmanlama" value={formatNumber(thisMonth.length, locale, 0)} />
        <StatCard label="Hazırda yığmaq olmaz" value={formatNumber(locked.size, locale, 0)} tone={locked.size ? "warn" : undefined} />
        {canMoney && <StatCard label="Bu ay preparat sərfi" value={money(monthCost)} />}
        <StatCard label="Son dərmanlama" value={list[0] ? formatDate(list[0].treated_on, locale) : "—"} />
      </section>

      {locked.size > 0 && (
        <section className="rounded-xl border border-red-200 bg-red-50/70 p-5" data-testid="phi-locked">
          <h2 className="text-base font-semibold text-red-800">Gözləmə müddəti: bu əkinlərdə hələ yığım olmaz</h2>
          <p className="mt-1 text-sm text-red-700">Dərmanlamadan sonra preparatın qalığı məhsulda qalır. Göstərilən tarixdən əvvəl yığılan məhsul satış və ixrac üçün təhlükəlidir.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {[...locked].map(([cid, r]) => {
              const left = daysUntil(todayIso, r.safe_harvest_on);
              return (
                <li key={cid} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm">
                  <span className="block font-medium text-neutral-900">{cycleLabel(cycleById.get(cid))}</span>
                  <span className="text-red-700">{formatDate(r.safe_harvest_on, locale)} tarixindən yığmaq olar · <b>{left} gün qalıb</b></span>
                  <span className="block text-xs text-neutral-500">{r.product_name}, {formatDate(r.treated_on, locale)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {canWrite && (
        <Card title="Dərmanlamanı qeyd et" help="Hər çiləməni elə həmin gün yazın. Gözləmə müddəti bitənə qədər həmin əkində yığım qeydə alınmayacaq. Gözləmə müddəti və dozalar sizin daxil etdiyiniz məlumata əsaslanır və yalnız xatırlatma xarakterlidir: həmişə preparatın etiketinə və aqronomun tövsiyəsinə əməl edin.">
          {active.length === 0 ? (
            <p className="text-sm text-neutral-500">Əvvəlcə <Link href={`/${slug}/crops`} className="text-green-700 hover:underline">aktiv əkin</Link> əlavə edin.</p>
          ) : (
            <ActionForm action={recordTreatment} submitLabel="Yadda saxla">
              <input type="hidden" name="slug" value={slug} />
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="sm:col-span-2"><Select label="Əkin" name="cycleId" required options={active.map((c) => ({ value: c.id, label: cycleLabel(c) }))} placeholder="Seçin…" /></div>
                <Field label="Tarix" name="date" type="date" required defaultValue={todayIso} />
                <Field label="Gözləmə müddəti (gün)" name="phi" type="number" min="0" step="1" placeholder="Preparatın kartından" />
                <div className="sm:col-span-2"><Select label="Preparat (anbardan)" name="productId" options={productOpts} placeholder="Siyahıda yoxdur — adını yazın" /></div>
                <Field label="Preparatın adı (siyahıda yoxdursa)" name="productName" maxLength={120} />
                <Field label="Təsiredici maddə" name="active" maxLength={120} placeholder="Preparatın kartından" />
                <div className="sm:col-span-2"><Field label="Hədəf (zərərverici / xəstəlik)" name="target" maxLength={120} placeholder="Ağqanad, fitoftoroz, gənə…" /></div>
                <div className="grid grid-cols-[1fr_1fr] gap-2 sm:col-span-2">
                  <Field label="Doza" name="dose" type="number" step="0.001" min="0" />
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-neutral-700">Vahid</span>
                    <input name="doseUnit" list="dose-units" maxLength={20} defaultValue="ml/10 l" className={inputCls} />
                    <datalist id="dose-units">{DOSE_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
                  </label>
                </div>
              </div>
              {canStock && warehouses.length > 0 && (
                <fieldset className="space-y-3 rounded-xl border border-neutral-200 p-4">
                  <legend className="px-1 text-sm font-medium text-neutral-800">Anbardan sərf (istəyə bağlı)</legend>
                  <p className="text-xs text-neutral-500">Sərf olunan miqdarı yazsanız, preparat anbardan silinir və dəyəri həmin {site.singular.toLowerCase()} üzrə xərc kimi yazılır və maya dəyərinə daxil olur. Miqdar preparatın öz vahidindədir (l, kq, ədəd).</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Sərf olunan miqdar" name="qty" type="number" step="0.001" min="0" />
                    <Select label="Anbar" name="warehouseId" options={warehouses.map((w) => ({ value: w.id, label: w.name }))} defaultValue={warehouses.length === 1 ? warehouses[0].id : undefined} placeholder="—" />
                  </div>
                </fieldset>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="İcraçı" name="operator" maxLength={80} placeholder="Kim çilədi" />
                <TextArea label="Qeyd (hava, texnika, müşahidə…)" name="notes" />
              </div>
            </ActionForm>
          )}
        </Card>
      )}

      <Card title="Jurnal">
        <div className="mb-4 flex flex-wrap gap-1" data-testid="treatment-filters">
          {chip(!siteFilter, `/${slug}/treatments`, `Bütün ${site.plural.toLowerCase()}`)}
          {sites.map((s) => chip(siteFilter === s.id, `/${slug}/treatments?site=${s.id}`, s.name))}
        </div>
        <Table head={["Tarix", "Əkin", "Preparat", "Hədəf", "Doza / sərf", "Yığım", ""]} empty={list.length === 0 ? "Hələ dərmanlama qeyd edilməyib." : undefined}>
          {list.map((r) => {
            const safe = r.safe_harvest_on > todayIso;
            return (
              <tr key={r.id} className="align-top hover:bg-neutral-50/70" data-testid="treatment-row">
                <Td>{formatDate(r.treated_on, locale)}{r.operator && <span className="block text-xs text-neutral-500">{r.operator}</span>}</Td>
                <td className="min-w-[10rem] max-w-[16rem] px-3 py-2">{cycleLabel(cycleById.get(r.crop_cycle_id))}</td>
                <td className="min-w-[10rem] max-w-[16rem] px-3 py-2">
                  <span className="font-medium text-neutral-900">{r.product_name}</span>
                  {r.active_ingredient && <span className="block text-xs text-neutral-500">{r.active_ingredient}</span>}
                </td>
                <td className="max-w-[12rem] px-3 py-2 text-neutral-700">{r.target ?? "—"}</td>
                <Td>
                  {r.dose != null ? `${formatNumber(num(r.dose), locale, 3)} ${r.dose_unit ?? ""}` : "—"}
                  {r.quantity_used != null && <span className="block text-xs text-neutral-500">anbardan {formatNumber(num(r.quantity_used), locale, 3)} {unit.get(r.product_id) ?? ""}</span>}
                </Td>
                <Td>
                  {r.phi_days === 0 ? <span className="text-xs text-neutral-500">gözləmə yoxdur</span>
                    : safe ? <Badge tone="red">{formatDate(r.safe_harvest_on, locale)}-dək olmaz</Badge>
                    : <Badge tone="green">{formatDate(r.safe_harvest_on, locale)}-dən olar</Badge>}
                  <span className="block text-xs text-neutral-500">{r.phi_days} gün</span>
                </Td>
                <Td right>
                  {canWrite && (!r.expense_id || ctx.permissions.has("finance.write")) && (
                    <ActionForm action={deleteTreatment} submitLabel="Sil" variant="subtle" bare className="flex flex-col items-end gap-1 [&_[role=alert]]:w-56 [&_[role=alert]]:whitespace-normal [&_[role=alert]]:text-xs"
                      confirm={r.expense_id ? "Bu qeyd silinsin? Anbardan silinən preparat geri qaytarılacaq və xərci ləğv olunacaq." : "Bu dərmanlama qeydi silinsin?"}>
                      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={r.id} />
                    </ActionForm>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
