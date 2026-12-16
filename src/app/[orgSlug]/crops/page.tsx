import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig, STAGES, stageLabel, stageTone, AREA_UNITS } from "@/config/business-types";
import { Card, Table, Td, PageTitle, Field, Select, Badge, StatCard, TextArea } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { createCropCycle, updateCropStage, recordHarvest, deleteHarvest } from "@/app/business-actions";
import { num, today, type Row } from "@/lib/inventory-data";

export default async function CropsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ show?: string }> }) {
  const { orgSlug } = await params;
  const { show = "active" } = await searchParams;
  const ctx = await requireModule(orgSlug, "crops");
  const { locale } = await getT();
  const biz = businessConfig(ctx.businessType);
  const site = biz.site!;
  const supabase = await createClient();
  const canWrite = ctx.permissions.has("production.write");
  const slug = ctx.org.slug;
  const todayIso = today();
  const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);

  let cq = supabase.from("crop_cycles")
    .select("id,cost_center_id,crop,variety,area,planted_on,expected_harvest_on,stage,expected_yield,yield_unit,notes")
    .order("planted_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(200);
  if (show === "active") cq = cq.neq("stage", "completed");
  else if (show === "completed") cq = cq.eq("stage", "completed");

  const [cyclesR, sitesR, harvR, allActiveR] = await Promise.all([
    cq,
    supabase.from("cost_centers").select("id,name,area_unit").eq("type", ctx.businessType).eq("is_active", true).order("name"),
    supabase.from("harvests").select("id,crop_cycle_id,harvest_date,quantity,unit,notes").order("harvest_date", { ascending: false }).order("created_at", { ascending: false }).limit(500),
    supabase.from("crop_cycles").select("id,crop,variety,stage,expected_harvest_on,yield_unit,cost_center_id").neq("stage", "completed").order("crop"),
  ]);
  const cycles = (cyclesR.data ?? []) as Row[];
  const sites = (sitesR.data ?? []) as Row[];
  const siteName = new Map(sites.map((s) => [s.id as string, s.name as string]));
  const harvests = (harvR.data ?? []) as Row[];
  const active = (allActiveR.data ?? []) as Row[];

  // harvested totals per cycle (same unit as the cycle's yield unit is the common case; others listed separately)
  const harvested = new Map<string, Map<string, number>>();
  for (const h of harvests) {
    const m = harvested.get(h.crop_cycle_id) ?? new Map<string, number>();
    m.set(h.unit, (m.get(h.unit) ?? 0) + num(h.quantity));
    harvested.set(h.crop_cycle_id, m);
  }
  const cycleById = new Map([...cycles, ...active].map((c) => [c.id as string, c]));
  const missing = harvests.filter((h) => !cycleById.has(h.crop_cycle_id)).map((h) => h.crop_cycle_id as string);
  if (missing.length) {
    const { data } = await supabase.from("crop_cycles").select("id,crop,variety,cost_center_id").in("id", [...new Set(missing)].slice(0, 200));
    ((data ?? []) as Row[]).forEach((c) => cycleById.set(c.id, c));
  }
  const upcoming = active.filter((c) => c.expected_harvest_on && c.expected_harvest_on <= in30);
  const cycleLabel = (c: Row | undefined) => (c ? `${c.crop}${c.variety ? ` · ${c.variety}` : ""}${c.cost_center_id && siteName.get(c.cost_center_id) ? ` · ${siteName.get(c.cost_center_id)}` : ""}` : "—");
  const stageOpts = STAGES.map((s) => ({ value: s.value, label: s.label }));
  const yearStart = `${new Date().getUTCFullYear()}-01-01`;
  const yearHarvest = new Map<string, number>();
  for (const h of harvests) if (h.harvest_date >= yearStart) yearHarvest.set(h.unit, (yearHarvest.get(h.unit) ?? 0) + num(h.quantity));

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle sub={`${ctx.org.name} · ${biz.label}`}>Əkinlər və məhsul yığımı</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Aktiv əkinlər" value={formatNumber(active.length, locale, 0)} />
        <StatCard label="30 gün ərzində yığım" value={formatNumber(upcoming.length, locale, 0)} tone={upcoming.length ? "warn" : undefined} />
        <StatCard label={`Yığım (${new Date().getUTCFullYear()})`} value={yearHarvest.size ? [...yearHarvest].map(([u, q]) => `${formatNumber(q, locale, 1)} ${u}`).join(", ") : "—"} />
        <StatCard label={site.plural} value={formatNumber(sites.length, locale, 0)} />
      </section>

      <Card>
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {[["active", "Aktiv"], ["completed", "Tamamlanmış"], ["all", "Hamısı"]].map(([v, l]) => (
            <Link key={v} href={`/${slug}/crops?show=${v}`} className={`rounded-lg border px-3 py-1.5 font-medium ${show === v ? "border-primary bg-green-50 text-green-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>{l}</Link>
          ))}
        </div>
        <Table head={["Bitki / sort", site.singular, "Sahə", "Əkin", "Gözlənilən yığım", "Mərhələ", "Yığılıb / plan"]} empty={cycles.length === 0 ? "Bu siyahıda əkin yoxdur." : undefined}>
          {cycles.map((c) => {
            const got = harvested.get(c.id);
            const overdue = c.stage !== "completed" && c.expected_harvest_on && c.expected_harvest_on < todayIso;
            return (
              <tr key={c.id} className="align-top hover:bg-neutral-50/70">
                <Td><span className="font-medium text-neutral-900">{c.crop}</span>{c.variety && <span className="text-neutral-500"> · {c.variety}</span>}</Td>
                <Td>{c.cost_center_id ? siteName.get(c.cost_center_id) ?? "—" : "—"}</Td>
                <Td right>{c.area != null ? `${formatNumber(num(c.area), locale, 2)} ${AREA_UNITS[site.unit]}` : "—"}</Td>
                <Td>{c.planted_on ? formatDate(c.planted_on, locale) : "—"}</Td>
                <Td>{c.expected_harvest_on ? <span className={overdue ? "font-medium text-amber-700" : ""}>{formatDate(c.expected_harvest_on, locale)}</span> : "—"}</Td>
                <Td>
                  {canWrite ? (
                    <ActionForm action={updateCropStage} submitLabel="✓" variant="outline" bare className="flex items-center gap-1">
                      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={c.id} />
                      <select name="stage" defaultValue={c.stage} aria-label="Mərhələ" className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm">
                        {stageOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </ActionForm>
                  ) : <Badge tone={stageTone(c.stage)}>{stageLabel(c.stage)}</Badge>}
                </Td>
                <Td right>
                  {got ? [...got].map(([u, q]) => `${formatNumber(q, locale, 2)} ${u}`).join(", ") : "0"}
                  {c.expected_yield != null && <span className="text-neutral-400"> / {formatNumber(num(c.expected_yield), locale, 2)} {c.yield_unit}</span>}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {canWrite && (
        <section className="grid gap-4 xl:grid-cols-2">
          <Card title="Yeni əkin">
            <ActionForm action={createCropCycle} submitLabel="Əlavə et">
              <input type="hidden" name="slug" value={slug} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Bitki" name="crop" required maxLength={80} placeholder="Pomidor" />
                <Field label="Sort / hibrid" name="variety" maxLength={80} />
                <Select label={site.singular} name="siteId" options={sites.map((s) => ({ value: s.id, label: s.name }))} placeholder="—" />
                <Field label={`Sahə (${AREA_UNITS[site.unit]})`} name="area" type="number" step="0.01" min="0" />
                <Field label="Əkin tarixi" name="plantedOn" type="date" defaultValue={todayIso} />
                <Field label="Gözlənilən yığım tarixi" name="expectedOn" type="date" />
                <Select label="Mərhələ" name="stage" options={stageOpts} defaultValue="sowing" />
                <div className="grid grid-cols-[2fr_1fr] gap-2">
                  <Field label="Gözlənilən məhsul" name="expectedYield" type="number" step="0.001" min="0" />
                  <Field label="Vahid" name="yieldUnit" required defaultValue="kq" maxLength={16} />
                </div>
              </div>
              <TextArea label="Qeyd" name="notes" />
            </ActionForm>
          </Card>
          <Card title="Məhsul yığımını qeyd et">
            {active.length === 0 ? (
              <p className="text-sm text-neutral-500">Əvvəlcə aktiv əkin əlavə edin.</p>
            ) : (
              <ActionForm action={recordHarvest} submitLabel="Yadda saxla">
                <input type="hidden" name="slug" value={slug} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2"><Select label="Əkin" name="cycleId" required options={active.map((c) => ({ value: c.id, label: cycleLabel(c) }))} placeholder="Seçin…" /></div>
                  <Field label="Tarix" name="date" type="date" required defaultValue={todayIso} />
                  <div className="grid grid-cols-[2fr_1fr] gap-2">
                    <Field label="Miqdar" name="qty" type="number" step="0.001" min="0" required />
                    <Field label="Vahid" name="unit" required defaultValue="kq" maxLength={16} />
                  </div>
                </div>
                <TextArea label="Qeyd (keyfiyyət, sort, alıcı…)" name="notes" />
              </ActionForm>
            )}
          </Card>
        </section>
      )}

      <Card title="Son yığımlar">
        <Table head={["Tarix", "Əkin", "Miqdar", "Qeyd", ""]} empty={harvests.length === 0 ? "Hələ yığım qeyd edilməyib." : undefined}>
          {harvests.slice(0, 20).map((h) => (
            <tr key={h.id} className="hover:bg-neutral-50/70">
              <Td>{formatDate(h.harvest_date, locale)}</Td>
              <Td>{cycleLabel(cycleById.get(h.crop_cycle_id))}</Td>
              <Td right>{formatNumber(num(h.quantity), locale, 3)} {h.unit}</Td>
              <td className="max-w-[18rem] truncate px-3 py-2 text-neutral-600">{h.notes ?? "—"}</td>
              <Td>
                {canWrite && (
                  <ActionForm action={deleteHarvest} submitLabel="Sil" variant="danger" bare confirm="Bu yığım qeydi silinsin?" className="flex">
                    <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={h.id} />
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
