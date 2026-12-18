import Link from "next/link";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatMoney, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig, AREA_UNITS } from "@/config/business-types";
import { Card, Table, Td, PageTitle, Field, Select, StatCard, Badge } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { createSite, updateSite } from "@/app/business-actions";
import { num, type Row } from "@/lib/inventory-data";
import { thisYear } from "@/lib/dates";

export default async function ProductionPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await requireModule(orgSlug, "production");
  const { locale } = await getT();
  const biz = businessConfig(ctx.businessType);
  const site = biz.site!;
  const supabase = await createOrgClient(ctx.org.id);
  const canWrite = ctx.permissions.has("production.write");
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const year = thisYear(ctx.timezone);
  const yearStart = `${year}-01-01`;

  const [sitesR, cyclesR, expR, harvR] = await Promise.all([
    supabase.from("cost_centers").select("id,name,area,area_unit,notes,is_active").eq("type", ctx.businessType).order("name"),
    supabase.from("crop_cycles").select("id,cost_center_id,crop,stage,area"),
    ctx.permissions.has("finance.read")
      ? supabase.from("expenses").select("cost_center_id,category,amount").not("cost_center_id", "is", null).gte("expense_date", yearStart)
      : Promise.resolve({ data: null as Row[] | null }),
    supabase.from("harvests").select("crop_cycle_id,quantity,unit").gte("harvest_date", yearStart),
  ]);
  const sites = (sitesR.data ?? []) as Row[];
  const cycles = (cyclesR.data ?? []) as Row[];
  const cycleSite = new Map(cycles.map((c) => [c.id as string, c.cost_center_id as string | null]));
  const exps = (expR.data ?? []) as Row[];
  const harvests = (harvR.data ?? []) as Row[];

  const stats = new Map<string, { active: string[]; inputs: number; other: number; harvest: Map<string, number> }>();
  for (const s of sites) stats.set(s.id, { active: [], inputs: 0, other: 0, harvest: new Map() });
  for (const c of cycles) if (c.stage !== "completed" && c.cost_center_id) stats.get(c.cost_center_id)?.active.push(c.crop);
  for (const e of exps) {
    const st = stats.get(e.cost_center_id); if (!st) continue;
    if (e.category === "production_inputs") st.inputs += num(e.amount); else st.other += num(e.amount);
  }
  for (const h of harvests) {
    const sid = cycleSite.get(h.crop_cycle_id); const st = sid ? stats.get(sid) : undefined; if (!st) continue;
    st.harvest.set(h.unit, (st.harvest.get(h.unit) ?? 0) + num(h.quantity));
  }

  const totalArea = sites.filter((s) => s.area_unit === site.unit).reduce((a, s) => a + num(s.area), 0);
  const activeCount = cycles.filter((c) => c.stage !== "completed").length;
  const totalCost = [...stats.values()].reduce((a, s) => a + s.inputs + s.other, 0);
  const unitOpts = Object.entries(AREA_UNITS).map(([value, label]) => ({ value, label }));

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle sub={`${ctx.org.name} · ${biz.label}`}>{site.plural}</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={`${site.plural} sayı`} value={formatNumber(sites.length, locale, 0)} />
        <StatCard label="Ümumi sahə" value={`${formatNumber(totalArea, locale, 2)} ${AREA_UNITS[site.unit]}`} />
        <StatCard label="Aktiv əkinlər" value={formatNumber(activeCount, locale, 0)} />
        <StatCard label={`Xərclər (${year})`} value={ctx.permissions.has("finance.read") ? money(totalCost) : "—"} />
      </section>

      <Card title={site.plural} help="Resurs sərfi və xərclər bu il üzrə hesablanır. Resurs sərfini “Ehtiyatlar → Sərf” bölməsində müvafiq yerə bağlayın.">
        <Table head={["Ad", "Sahə", "Aktiv əkinlər", "Resurs sərfi", "Digər xərclər", "Yığım (bu il)", ""]} empty={sites.length === 0 ? `Hələ ${site.singular.toLowerCase()} əlavə edilməyib.` : undefined}>
          {sites.map((s) => {
            const st = stats.get(s.id)!;
            return (
              <tr key={s.id} className="align-top hover:bg-neutral-50/70">
                <Td><span className="font-medium text-neutral-900">{s.name}</span>{s.notes && <p className="max-w-[16rem] truncate text-xs text-neutral-500">{s.notes}</p>}</Td>
                <Td right>{s.area != null ? `${formatNumber(num(s.area), locale, 2)} ${AREA_UNITS[s.area_unit as keyof typeof AREA_UNITS] ?? ""}` : "—"}</Td>
                <Td>{st.active.length ? <span className="flex flex-wrap gap-1">{[...new Set(st.active)].slice(0, 4).map((c) => <Badge key={c} tone="green">{c}</Badge>)}</span> : "—"}</Td>
                <Td right>{money(st.inputs)}</Td>
                <Td right>{money(st.other)}</Td>
                <Td right>{st.harvest.size ? [...st.harvest].map(([u, q]) => `${formatNumber(q, locale, 2)} ${u}`).join(", ") : "—"}</Td>
                <Td>
                  {canWrite && (
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-green-700">Düzəliş et</summary>
                      <ActionForm action={updateSite} submitLabel="Yadda saxla" className="mt-3 grid w-72 gap-2">
                        <input type="hidden" name="slug" value={ctx.org.slug} /><input type="hidden" name="id" value={s.id} />
                        <Field label="Ad" name="name" required defaultValue={s.name} maxLength={80} />
                        <div className="grid grid-cols-2 gap-2">
                          <Field label="Sahə" name="area" type="number" step="0.01" min="0" defaultValue={s.area != null ? String(s.area) : ""} />
                          <Select label="Vahid" name="areaUnit" options={unitOpts} defaultValue={s.area_unit ?? site.unit} />
                        </div>
                        <Field label="Qeyd" name="notes" defaultValue={s.notes ?? ""} maxLength={500} />
                      </ActionForm>
                    </details>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <section className="grid gap-4 xl:grid-cols-2">
        {canWrite && (
          <Card title={`Yeni ${site.singular.toLowerCase()}`}>
            <ActionForm action={createSite} submitLabel="Əlavə et">
              <input type="hidden" name="slug" value={ctx.org.slug} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Ad" name="name" required maxLength={80} placeholder={`${site.singular} ${sites.length + 1}`} />
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Sahə" name="area" type="number" step="0.01" min="0" />
                  <Select label="Vahid" name="areaUnit" options={unitOpts} defaultValue={site.unit} />
                </div>
              </div>
              <Field label="Qeyd (örtük, torpaq, suvarma…)" name="notes" maxLength={500} />
            </ActionForm>
          </Card>
        )}
        <Card title="Növbəti addımlar">
          <ul className="space-y-2 text-sm text-neutral-600">
            <li>• <Link className="font-medium text-green-700 hover:underline" href={`/${ctx.org.slug}/crops`}>Əkinlər və yığım</Link> — hər {site.singular.toLowerCase()} üçün bitki, sort, mərhələ və məhsul yığımını qeyd edin.</li>
            <li>• <Link className="font-medium text-green-700 hover:underline" href={`/${ctx.org.slug}/inventory`}>Ehtiyatlar → Sərf</Link> — gübrə, toxum və dərmanların sərfini {site.singular.toLowerCase()} üzrə yazın.</li>
            <li>• <Link className="font-medium text-green-700 hover:underline" href={`/${ctx.org.slug}/expenses`}>Xərclər</Link> — işçi, enerji, su kimi xərcləri {site.singular.toLowerCase()} üzrə bölün.</li>
          </ul>
        </Card>
      </section>
    </div>
  );
}
