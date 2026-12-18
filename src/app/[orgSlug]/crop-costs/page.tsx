import Link from "next/link";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig, stageLabel, stageTone } from "@/config/business-types";
import { Card, PageTitle, Badge, StatCard } from "@/components/ui";
import { num, today, type Row } from "@/lib/inventory-data";

type Cycle = {
  id: string; cost_center_id: string | null; crop: string; variety: string | null; stage: string; planted_on: string | null;
  d0: string; d1: string; expected_yield: number | null; yield_unit: string | null;
  direct_cost: number; shared_cost: number; by_category: Record<string, number> | null;
  kg: number; other: Record<string, number> | null; avg_price: number | null;
};
const CAT_COLOR: Record<string, string> = {
  production_inputs: "#3f7d4e", salaries: "#c9a227", utilities: "#4f7cac", rent: "#8a6db1", maintenance: "#b5654a",
  transportation: "#6b9e9a", production_other: "#9aa36b", other: "#9ca3af",
};

export default async function CropCostsPage({ params, searchParams }: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { orgSlug } = await params;
  const { show = "season" } = await searchParams;
  const ctx = await requireModule(orgSlug, "crop-costs");
  const { locale, t } = await getT();
  const biz = businessConfig(ctx.businessType);
  const site = biz.site!;
  const slug = ctx.org.slug;
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const perKg = (n: number) => `${formatMoney(n, locale, ctx.currency)}/kq`;
  const todayIso = today(ctx.timezone);

  if (!ctx.permissions.has("finance.read")) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-6">
        <PageTitle sub={ctx.org.name}>Maya dəyəri (1 kq)</PageTitle>
        <Card><p className="text-sm text-neutral-600">Maya dəyəri xərclərdən hesablanır. Bunu görmək üçün maliyyə məlumatlarına baxmaq icazəniz olmalıdır.</p></Card>
      </div>
    );
  }

  const supabase = await createOrgClient(ctx.org.id);
  const [repR, sitesR] = await Promise.all([
    supabase.rpc("crop_cost_report", { p_org: ctx.org.id }),
    supabase.from("cost_centers").select("id,name").eq("organization_id", ctx.org.id).order("name"),
  ]);
  const rep = (repR.data ?? { cycles: [] }) as { cycles: Cycle[]; unallocated_direct: number; unallocated_shared: number };
  const siteName = new Map(((sitesR.data ?? []) as Row[]).map((s) => [s.id as string, s.name as string]));
  const yearAgo = `${Number(todayIso.slice(0, 4)) - 1}${todayIso.slice(4)}`;
  // Season view: crops growing now and crops finished within the last year. Future plans have no costs yet.
  const all = rep.cycles.filter((c) => c.d0 <= todayIso);
  const cycles = show === "all" ? all : all.filter((c) => c.stage !== "completed" || c.d1 >= yearAgo);

  const total = (c: Cycle) => num(c.direct_cost) + num(c.shared_cost);
  const unitCost = (c: Cycle) => (num(c.kg) > 0 ? total(c) / num(c.kg) : null);
  const withKg = cycles.filter((c) => num(c.kg) > 0);
  const sumCost = withKg.reduce((a, c) => a + total(c), 0);
  const sumKg = withKg.reduce((a, c) => a + num(c.kg), 0);
  const ranked = [...withKg].sort((a, b) => unitCost(a)! - unitCost(b)!);
  const margin = (c: Cycle) => (c.avg_price != null && unitCost(c) != null ? num(c.avg_price) - unitCost(c)! : null);
  const profit = withKg.reduce((a, c) => a + (margin(c) != null ? margin(c)! * num(c.kg) : 0), 0);
  const name = (c: Cycle) => `${c.crop}${c.variety ? ` · ${c.variety}` : ""}`;
  const chip = (v: string, l: string) => (
    <Link key={v} href={`/${slug}/crop-costs?show=${v}`} className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${show === v ? "border-primary bg-green-50 text-green-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>{l}</Link>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle sub={`${ctx.org.name} · ${biz.label}`}>Maya dəyəri (1 kq)</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Orta maya dəyəri" value={sumKg > 0 ? perKg(sumCost / sumKg) : "—"} />
        <StatCard label="Ən ucuz başa gələn" value={ranked[0] ? perKg(unitCost(ranked[0])!) : "—"} />
        <StatCard label="Ən baha başa gələn" value={ranked.length > 1 ? perKg(unitCost(ranked[ranked.length - 1])!) : "—"} tone={ranked.length > 1 ? "warn" : undefined} />
        <StatCard label="Təxmini mənfəət (yığılan məhsul)" value={money(profit)} tone={profit < 0 ? "warn" : undefined} />
      </section>
      {ranked.length > 1 && (
        <p className="-mt-2 text-sm text-neutral-600">
          Ən sərfəli: <b>{name(ranked[0])}</b>{ranked[0].cost_center_id && ` (${siteName.get(ranked[0].cost_center_id)})`}.
          {" "}Ən baha: <b>{name(ranked[ranked.length - 1])}</b>{ranked[ranked.length - 1].cost_center_id && ` (${siteName.get(ranked[ranked.length - 1].cost_center_id!)})`}.
        </p>
      )}

      <div className="flex flex-wrap gap-1">{chip("season", "Cari mövsüm")}{chip("all", "Hamısı")}</div>

      {cycles.length === 0 ? (
        <Card><p className="py-6 text-center text-sm text-neutral-500">Hələ əkin yoxdur. <Link href={`/${slug}/crops`} className="text-green-700 hover:underline">Əkin əlavə edin</Link>, xərcləri {site.singular.toLowerCase()} üzrə yazın və yığımı qeyd edin — maya dəyəri avtomatik hesablanacaq.</p></Card>
      ) : (
        <section className="grid gap-4 lg:grid-cols-2" data-testid="cost-cards">
          {cycles.map((c) => {
            const uc = unitCost(c); const m = margin(c); const tot = total(c);
            const cats = Object.entries(c.by_category ?? {}).filter(([, v]) => num(v) > 0).sort((a, b) => num(b[1]) - num(a[1]));
            const plan = c.expected_yield != null && (c.yield_unit ?? "kq").toLowerCase().startsWith("k") ? num(c.expected_yield) : null;
            const price = c.avg_price != null ? num(c.avg_price) : null;
            const scale = Math.max(uc ?? 0, price ?? 0) || 1;
            return (
              <article key={c.id} className="app-card rounded-xl border p-5 sm:p-6" data-testid="cost-card">
                <header className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-neutral-900">{name(c)}</h2>
                    <p className="text-sm text-neutral-500">
                      {c.cost_center_id ? siteName.get(c.cost_center_id) ?? "—" : `${site.singular} seçilməyib`} · {formatDate(c.d0, locale)} — {c.stage === "completed" ? formatDate(c.d1, locale) : "davam edir"}
                    </p>
                  </div>
                  <Badge tone={stageTone(c.stage)}>{stageLabel(c.stage)}</Badge>
                </header>

                {uc == null ? (
                  <div className="mt-4 rounded-lg bg-neutral-50 p-4 text-sm text-neutral-600">
                    Hələ yığım yoxdur. İndiyədək xərc: <b className="tabular-nums text-neutral-900">{money(tot)}</b>. İlk yığım qeyd olunanda 1 kq-ın maya dəyəri görünəcək.
                  </div>
                ) : (
                  <>
                    <div className="mt-4 grid grid-cols-3 items-end gap-3">
                      <div><p className="text-xs uppercase tracking-wide text-neutral-500">Maya</p><p className="text-xl font-semibold tabular-nums text-neutral-900">{perKg(uc)}</p></div>
                      <div><p className="text-xs uppercase tracking-wide text-neutral-500">Satış</p><p className="text-xl font-semibold tabular-nums text-neutral-900">{price != null ? perKg(price) : "—"}</p></div>
                      <div><p className="text-xs uppercase tracking-wide text-neutral-500">Mənfəət</p>
                        <p className={`text-xl font-semibold tabular-nums ${m == null ? "text-neutral-400" : m >= 0 ? "text-green-700" : "text-red-700"}`}>{m == null ? "—" : `${m >= 0 ? "+" : "−"}${perKg(Math.abs(m))}`}</p></div>
                    </div>
                    {price != null && (
                      <div className="mt-3 space-y-1.5" aria-hidden="true">
                        <div className="flex items-center gap-2 text-xs text-neutral-500"><span className="w-12">Maya</span><span className="h-2 rounded-full bg-amber-500" style={{ width: `${(uc / scale) * 80}%` }} /></div>
                        <div className="flex items-center gap-2 text-xs text-neutral-500"><span className="w-12">Satış</span><span className="h-2 rounded-full bg-green-600" style={{ width: `${(price / scale) * 80}%` }} /></div>
                      </div>
                    )}
                    {price == null && <p className="mt-2 text-xs text-neutral-500">Satış qiyməti üçün yığımı anbara mədaxil edin və satışda həmin məhsulu seçin.</p>}
                  </>
                )}

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-neutral-100 pt-4 text-sm">
                  <dt className="text-neutral-500">Yığılıb</dt>
                  <dd className="text-right tabular-nums">{formatNumber(num(c.kg), locale, 0)} kq{plan ? <span className="text-neutral-400"> / plan {formatNumber(plan, locale, 0)} ({formatNumber((num(c.kg) / plan) * 100, locale, 0)}%)</span> : null}</dd>
                  <dt className="text-neutral-500">{site.singular} xərcləri</dt><dd className="text-right tabular-nums">{money(num(c.direct_cost))}</dd>
                  <dt className="text-neutral-500">Ümumi xərclərdən payı</dt><dd className="text-right tabular-nums">{money(num(c.shared_cost))}</dd>
                  <dt className="font-medium text-neutral-800">Cəmi xərc</dt><dd className="text-right font-semibold tabular-nums">{money(tot)}</dd>
                  {m != null && <><dt className="text-neutral-500">Mənfəət (yığılan məhsul)</dt><dd className={`text-right font-medium tabular-nums ${m >= 0 ? "text-green-700" : "text-red-700"}`}>{money(m * num(c.kg))}</dd></>}
                </dl>

                {cats.length > 0 && tot > 0 && (
                  <div className="mt-4">
                    <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden="true">
                      {cats.map(([k, v]) => <span key={k} style={{ width: `${(num(v) / tot) * 100}%`, background: CAT_COLOR[k] ?? CAT_COLOR.other }} />)}
                    </div>
                    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
                      {cats.map(([k, v]) => (
                        <li key={k} className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full" style={{ background: CAT_COLOR[k] ?? CAT_COLOR.other }} />
                          {t(`cat.${k}`)} {formatNumber((num(v) / tot) * 100, locale, 0)}%{uc != null && <span className="text-neutral-400">({perKg(num(v) / num(c.kg))})</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      <Card title="Necə hesablanır?">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-neutral-600">
          <li><b>{site.singular} xərcləri</b> — xərc yazarkən və ya resurs sərf edərkən {site.singular.toLowerCase()} seçilən bütün xərclər (gübrə, dərman, şitil, enerji, təmir). Eyni {site.singular.toLowerCase()}da bir neçə əkin varsa, sahəyə görə bölünür.</li>
          <li><b>Ümumi xərclər</b> — {site.singular.toLowerCase()} seçilmədən yazılan xərclər (maaş, icarə, nəqliyyat). Hər ay həmin ay əkili olan əkinlər arasında <i>sahə × gün</i> nisbətində bölünür. Anbar itkiləri (xarab olan mal) daxil deyil.</li>
          <li><b>Maya</b> = cəmi xərc ÷ yığılan kq. Əkin davam etdikcə xərc və yığım artır, rəqəm yenilənir.</li>
          <li><b>Satış qiyməti</b> — yığımın mədaxil olunduğu məhsulun əkindən yığım bitəndən 30 gün sonraya qədərki satışlarının orta qiyməti.</li>
        </ul>
        {num(rep.unallocated_direct) + num(rep.unallocated_shared) > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {money(num(rep.unallocated_direct) + num(rep.unallocated_shared))} xərc heç bir əkinə düşmədi: həmin ay {site.singular.toLowerCase()}da əkin yox idi (məsələn, əkinlər arası hazırlıq). Bu xərclər maya dəyərinə daxil edilməyib.
          </p>
        )}
      </Card>
    </div>
  );
}
