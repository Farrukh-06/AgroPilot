import Link from "next/link";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, Table, Td, PageTitle, Field, Select, Badge, StatCard, TextArea } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { SiteCycleSelect } from "@/components/site-cycle-select";
import { recordIrrigation, deleteIrrigation, saveIrrigationPlan, deleteIrrigationPlan } from "@/app/business-actions";
import { num, today, type Row } from "@/lib/inventory-data";

const DAY = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

type Due = { state: "none" | "never" | "overdue" | "today" | "soon" | "later"; next?: string; days?: number };

export default async function IrrigationPage({ params, searchParams }: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ site?: string }>;
}) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await requireModule(orgSlug, "irrigation");
  const { locale } = await getT();
  const biz = businessConfig(ctx.businessType);
  const site = biz.site!;
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const canWrite = ctx.permissions.has("production.write");
  const canStock = ctx.permissions.has("inventory.write");
  const canMoney = ctx.permissions.has("finance.read");
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const n2 = (v: unknown, d = 2) => formatNumber(num(v), locale, d);
  const todayIso = today(ctx.timezone);
  const monthStart = todayIso.slice(0, 8) + "01";
  const siteFilter = sp.site && /^[0-9a-f-]{36}$/i.test(sp.site) ? sp.site : "";

  let eq = supabase.from("irrigation_events")
    .select("id,cost_center_id,crop_cycle_id,irrigated_on,duration_min,water_m3,ec,ph,product_id,product_name,quantity_used,operator,notes,expense_id")
    .eq("organization_id", ctx.org.id).order("irrigated_on", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  if (siteFilter) eq = eq.eq("cost_center_id", siteFilter);

  const [evR, lastR, planR, sitesR, cyclesR, prodR, whR] = await Promise.all([
    eq,
    // Latest watering per site for the schedule, independent of the journal filter.
    supabase.from("irrigation_events").select("cost_center_id,irrigated_on").eq("organization_id", ctx.org.id)
      .gte("irrigated_on", addDays(todayIso, -120)).order("irrigated_on", { ascending: false }).limit(1000),
    supabase.from("irrigation_plans").select("id,cost_center_id,every_days,duration_min,water_m3,notes").eq("organization_id", ctx.org.id),
    supabase.from("cost_centers").select("id,name").eq("organization_id", ctx.org.id).eq("type", ctx.businessType).order("name"),
    supabase.from("crop_cycles").select("id,crop,variety,stage,cost_center_id").eq("organization_id", ctx.org.id).neq("stage", "completed").order("crop"),
    canStock ? supabase.from("products").select("id,name,unit,qty_on_hand,product_categories(name)").eq("organization_id", ctx.org.id).eq("is_active", true).order("name") : Promise.resolve({ data: [] as Row[] }),
    canStock ? supabase.from("warehouses").select("id,name").eq("organization_id", ctx.org.id).eq("is_active", true).order("name") : Promise.resolve({ data: [] as Row[] }),
  ]);
  const list = (evR.data ?? []) as Row[];
  const sites = (sitesR.data ?? []) as Row[];
  const cycles = (cyclesR.data ?? []) as Row[];
  const products = (prodR.data ?? []) as Row[];
  const warehouses = (whR.data ?? []) as Row[];
  const siteName = new Map(sites.map((s) => [s.id as string, s.name as string]));
  const cycleById = new Map(cycles.map((c) => [c.id as string, c]));
  const planBySite = new Map(((planR.data ?? []) as Row[]).map((p) => [p.cost_center_id as string, p]));
  const lastBySite = new Map<string, string>();
  for (const r of (lastR.data ?? []) as Row[]) if (!lastBySite.has(r.cost_center_id)) lastBySite.set(r.cost_center_id, r.irrigated_on);
  const unit = new Map(products.map((p) => [p.id as string, p.unit as string]));

  const dueOf = (siteId: string): Due => {
    const plan = planBySite.get(siteId);
    if (!plan) return { state: "none" };
    const last = lastBySite.get(siteId);
    if (!last) return { state: "never", next: todayIso, days: 0 };
    const next = addDays(last, plan.every_days);
    const days = daysBetween(todayIso, next);
    return { next, days, state: days < 0 ? "overdue" : days === 0 ? "today" : days === 1 ? "soon" : "later" };
  };
  const schedule = sites.map((s) => ({ s, plan: planBySite.get(s.id), last: lastBySite.get(s.id), due: dueOf(s.id) }));
  const dueNow = schedule.filter((x) => x.due.state === "overdue" || x.due.state === "today" || x.due.state === "never");
  const overdue = schedule.filter((x) => x.due.state === "overdue");

  const thisMonth = list.filter((r) => r.irrigated_on >= monthStart);
  const monthWater = thisMonth.reduce((a, r) => a + num(r.water_m3), 0);
  let monthCost = 0;
  if (canMoney) {
    const ids = thisMonth.filter((r) => r.expense_id).map((r) => r.expense_id as string);
    if (ids.length) {
      const { data } = await supabase.from("expenses").select("amount").eq("organization_id", ctx.org.id).in("id", ids);
      monthCost = ((data ?? []) as Row[]).reduce((a, e) => a + num(e.amount), 0);
    }
  }

  // Fertilizers first in the fertigation list.
  const isFert = (p: Row) => /gübrə|gubre|fertil|удобр/i.test(`${(p.product_categories as Row | null)?.name ?? ""} ${p.name}`);
  const productOpts = [...products.filter(isFert), ...products.filter((p) => !isFert(p))].map((p) => ({
    value: p.id, label: `${p.name} · qalıq ${n2(p.qty_on_hand)} ${p.unit}`,
  }));
  const cycleLabel = (c: Row | undefined) => c ? `${c.crop}${c.variety ? ` · ${c.variety}` : ""}${c.cost_center_id ? ` — ${siteName.get(c.cost_center_id) ?? ""}` : ""}` : "";

  const dueBadge = (d: Due) => {
    switch (d.state) {
      case "none": return <Badge>Qrafik yoxdur</Badge>;
      case "never": return <Badge tone="amber">Hələ suvarılmayıb</Badge>;
      case "overdue": return <Badge tone="red">{-d.days!} gün gecikir</Badge>;
      case "today": return <Badge tone="amber">Bu gün</Badge>;
      case "soon": return <Badge tone="green">Sabah</Badge>;
      default: return <Badge tone="green">{d.days} gün sonra</Badge>;
    }
  };
  const amount = (r: Row) => [r.duration_min ? `${r.duration_min} dəq` : "", r.water_m3 != null ? `${n2(r.water_m3)} m³` : ""].filter(Boolean).join(" · ") || "—";
  const chip = (on: boolean, href: string, label: string) => (
    <Link key={href} href={href} className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${on ? "border-primary bg-green-50 text-green-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>{label}</Link>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle sub={`${ctx.org.name} · ${biz.label}`}>Suvarma</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bu gün suvarılmalı" value={formatNumber(dueNow.length, locale, 0)} tone={dueNow.length ? "warn" : undefined} />
        <StatCard label="Bu ay suvarma" value={formatNumber(thisMonth.length, locale, 0)} />
        <StatCard label="Bu ay su" value={`${n2(monthWater, 1)} m³`} />
        {canMoney ? <StatCard label="Bu ay gübrə (suvarma ilə)" value={money(monthCost)} />
          : <StatCard label="Son suvarma" value={list[0] ? formatDate(list[0].irrigated_on, locale) : "—"} />}
      </section>

      {sites.length === 0 ? (
        <Card title="Suvarma qrafiki">
          <p className="text-sm text-neutral-500">Əvvəlcə <Link href={`/${slug}/production`} className="text-green-700 hover:underline">{site.singular.toLowerCase()}</Link> əlavə edin.</p>
        </Card>
      ) : (
        <Card title="Suvarma qrafiki" help={`Hər ${site.singular.toLowerCase()} üçün neçə gündən bir suvarılacağını yazın. Növbəti tarix son suvarmadan hesablanır.`}>
          {overdue.length > 0 && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="irrigation-overdue">
              Gecikən suvarma: <b>{overdue.map((x) => x.s.name).join(", ")}</b>
            </p>
          )}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="irrigation-schedule">
            {schedule.map(({ s, plan, last, due }) => (
              <li key={s.id} className={`rounded-xl border p-4 ${due.state === "overdue" ? "border-red-200 bg-red-50/40" : due.state === "today" || due.state === "never" ? "border-amber-200 bg-amber-50/40" : "border-neutral-200"}`} data-testid="schedule-site">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-neutral-900">{s.name}</span>
                  {dueBadge(due)}
                </div>
                <dl className="mt-2 space-y-0.5 text-sm text-neutral-600">
                  <div>{plan ? <>Hər <b>{plan.every_days}</b> gündən bir{amount(plan) !== "—" && <> · {amount(plan)}</>}</> : "Qrafik təyin edilməyib"}</div>
                  <div>Son suvarma: {last ? formatDate(last, locale) : "—"}</div>
                  {due.next && <div>Növbəti: <b>{formatDate(due.next, locale)}</b></div>}
                  {plan?.notes && <div className="text-xs text-neutral-500">{plan.notes}</div>}
                </dl>
                {canWrite && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium text-green-700 hover:underline">{plan ? "Qrafiki dəyiş" : "Qrafik təyin et"}</summary>
                    <div className="mt-3 space-y-3">
                      <ActionForm action={saveIrrigationPlan} submitLabel="Yadda saxla">
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="siteId" value={s.id} />
                        <div className="grid grid-cols-3 gap-2">
                          <Field label="Hər neçə gün" name="every" type="number" min="1" max="60" step="1" required defaultValue={String(plan?.every_days ?? 2)} />
                          <Field label="Dəqiqə" name="duration" type="number" min="1" max="1440" step="1" defaultValue={plan?.duration_min != null ? String(plan.duration_min) : undefined} />
                          <Field label="Su, m³" name="water" type="number" min="0" step="0.01" defaultValue={plan?.water_m3 != null ? String(plan.water_m3) : undefined} />
                        </div>
                        <Field label="Qeyd" name="notes" maxLength={300} defaultValue={plan?.notes ?? undefined} placeholder="Səhər 07:00, damcı xətti 2…" />
                      </ActionForm>
                      {plan && (
                        <ActionForm action={deleteIrrigationPlan} submitLabel="Qrafiki sil" variant="subtle" bare confirm={`${s.name} üçün suvarma qrafiki silinsin? Jurnal qeydləri qalır.`}>
                          <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={plan.id} />
                        </ActionForm>
                      )}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {canWrite && sites.length > 0 && (
        <Card title="Suvarmanı qeyd et" help="Hər suvarmanı həmin gün yazın. Suya gübrə qatılıbsa, onu anbardan seçin: gübrə anbardan silinir və xərci həmin yerə yazılır.">
          <ActionForm action={recordIrrigation} submitLabel="Yadda saxla">
            <input type="hidden" name="slug" value={slug} />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SiteCycleSelect siteLabel={site.singular} cycleLabel="Əkin (istəyə bağlı)"
                sites={sites.map((s) => ({ value: s.id as string, label: s.name as string }))}
                cycles={cycles.map((c) => ({ value: c.id as string, label: cycleLabel(c), siteId: (c.cost_center_id as string | null) ?? null }))}
                defaultSite={siteFilter || (sites.length === 1 ? sites[0].id : dueNow[0]?.s.id)} />
              <Field label="Tarix" name="date" type="date" required defaultValue={todayIso} />
              <Field label="Müddət (dəqiqə)" name="duration" type="number" min="1" max="1440" step="1" />
              <Field label="Su (m³)" name="water" type="number" min="0" step="0.01" />
              <Field label="EC (mS/sm)" name="ec" type="number" min="0" max="20" step="0.01" placeholder="İstəyə bağlı" />
              <Field label="pH" name="ph" type="number" min="0" max="14" step="0.01" placeholder="İstəyə bağlı" />
            </div>
            {canStock && warehouses.length > 0 && products.length > 0 && (
              <fieldset className="space-y-3 rounded-xl border border-neutral-200 p-4">
                <legend className="px-1 text-sm font-medium text-neutral-800">Suya qatılan gübrə (istəyə bağlı)</legend>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Select label="Gübrə (anbardan)" name="productId" options={productOpts} placeholder="—" />
                  <Field label="Miqdar (öz vahidində)" name="qty" type="number" step="0.001" min="0" />
                  <Select label="Anbar" name="warehouseId" options={warehouses.map((w) => ({ value: w.id, label: w.name }))} defaultValue={warehouses.length === 1 ? warehouses[0].id : undefined} placeholder="—" />
                </div>
              </fieldset>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="İcraçı" name="operator" maxLength={80} placeholder="Kim suvardı" />
              <TextArea label="Qeyd" name="notes" />
            </div>
          </ActionForm>
        </Card>
      )}

      <Card title="Jurnal">
        <div className="mb-4 flex flex-wrap gap-1" data-testid="irrigation-filters">
          {chip(!siteFilter, `/${slug}/irrigation`, `Bütün ${site.plural.toLowerCase()}`)}
          {sites.map((s) => chip(siteFilter === s.id, `/${slug}/irrigation?site=${s.id}`, s.name))}
        </div>
        <Table head={["Tarix", site.singular, "Miqdar", "EC / pH", "Gübrə", ""]} empty={list.length === 0 ? "Hələ suvarma qeyd edilməyib." : undefined}>
          {list.map((r) => (
            <tr key={r.id} className="align-top hover:bg-neutral-50/70" data-testid="irrigation-row">
              <Td>{formatDate(r.irrigated_on, locale)}{r.operator && <span className="block text-xs text-neutral-500">{r.operator}</span>}</Td>
              <td className="min-w-[9rem] max-w-[16rem] px-3 py-2">
                <span className="font-medium text-neutral-900">{siteName.get(r.cost_center_id) ?? "—"}</span>
                {r.crop_cycle_id && cycleById.get(r.crop_cycle_id) && <span className="block text-xs text-neutral-500">{cycleById.get(r.crop_cycle_id)!.crop}</span>}
                {r.notes && <span className="block text-xs text-neutral-500">{r.notes}</span>}
              </td>
              <Td>{amount(r)}</Td>
              <Td>{r.ec != null || r.ph != null ? `${r.ec != null ? `EC ${n2(r.ec)}` : ""}${r.ec != null && r.ph != null ? " · " : ""}${r.ph != null ? `pH ${n2(r.ph, 1)}` : ""}` : "—"}</Td>
              <Td>{r.product_name ? <>{r.product_name}{r.quantity_used != null && <span className="block text-xs text-neutral-500">{formatNumber(num(r.quantity_used), locale, 3)} {unit.get(r.product_id) ?? ""}</span>}</> : "—"}</Td>
              <Td right>
                {canWrite && (!r.expense_id || ctx.permissions.has("finance.write")) && (
                  <ActionForm action={deleteIrrigation} submitLabel="Sil" variant="subtle" bare className="flex flex-col items-end gap-1 [&_[role=alert]]:w-56 [&_[role=alert]]:whitespace-normal [&_[role=alert]]:text-xs"
                    confirm={r.expense_id ? "Bu qeyd silinsin? Anbardan silinən gübrə geri qaytarılacaq və xərci ləğv olunacaq." : "Bu suvarma qeydi silinsin?"}>
                    <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={r.id} />
                  </ActionForm>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
