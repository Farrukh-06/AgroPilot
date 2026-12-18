import Link from "next/link";
import { createOrgClient } from "@/lib/supabase/server";
import { formatDate, formatMoney, formatNumber, type Locale } from "@/i18n";
import type { OrgContext } from "@/lib/org-context";
import { attrText, businessConfig, AREA_UNITS, STAGES, stageLabel, type BusinessTypeConfig } from "@/config/business-types";
import { Card, Badge, Table, Td } from "@/components/ui";
import { PALETTE } from "@/components/charts";
import { num, type Row } from "@/lib/inventory-data";
import { today, addDays } from "@/lib/dates";

type Props = { ctx: OrgContext; locale: Locale };

/** Business-type specific part of the overview (above the shared finance charts). */
export default async function BusinessSection({ ctx, locale }: Props) {
  const biz = businessConfig(ctx.businessType);
  return (
    <div className="space-y-6">
      <ProfileStrip ctx={ctx} biz={biz} />
      {biz.site ? <ProductionSection ctx={ctx} locale={locale} biz={biz} /> : biz.productAttributes.length ? <TradeSection ctx={ctx} locale={locale} biz={biz} /> : null}
    </div>
  );
}

function Kpi({ label, value, sub, tone, href }: { label: string; value: string; sub?: string; tone?: "warn" | "bad"; href?: string }) {
  const body = (
    <div className="h-full rounded-2xl border border-neutral-200/70 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:border-green-600/40">
      <p className="text-sm font-medium text-neutral-500">{label}</p>
      <p className={`mt-1 text-[1.65rem] font-semibold leading-tight tracking-tight tabular-nums ${tone === "bad" ? "text-red-600" : tone === "warn" ? "text-amber-600" : "text-neutral-900"}`}>{value}</p>
      {sub && <p className="mt-2 text-xs text-neutral-500">{sub}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/** What the user told us in onboarding, as a compact summary. */
function ProfileStrip({ ctx, biz }: { ctx: OrgContext; biz: BusinessTypeConfig }) {
  const chips = biz.details
    .filter((f) => f.key !== "employees" && ctx.details[f.key] !== undefined && ctx.details[f.key] !== "")
    .slice(0, 6)
    .map((f) => {
      const v = ctx.details[f.key];
      const text = f.kind === "select" ? f.options.find((o) => o.value === v)?.label ?? String(v)
        : f.kind === "number" ? `${v}${f.suffix ? ` ${f.suffix}` : ""}` : String(v);
      return { k: f.key, label: f.label.replace(/ \(.*\)$/, "").replace(/\?$/, ""), text };
    });
  const loc = [ctx.org.city, ctx.region, ctx.org.country].filter(Boolean).join(", ");
  return (
    <section className="rounded-2xl border border-green-700/15 bg-gradient-to-r from-green-50 to-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="font-semibold text-green-800"><span aria-hidden="true">{biz.emoji}</span> {biz.label}</span>
        {loc && <span className="text-neutral-600">📍 {loc}</span>}
        {typeof ctx.details.employees === "number" && <span className="text-neutral-600">👥 {String(ctx.details.employees)} işçi</span>}
      </div>
      {chips.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-2">
          {chips.map((c) => (
            <div key={c.k} className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs">
              <dt className="inline text-neutral-500">{c.label}: </dt><dd className="inline font-medium text-neutral-800">{c.text}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/* ---------------- seed / agrochemical sellers ---------------- */
async function TradeSection({ ctx, locale, biz }: Props & { biz: BusinessTypeConfig }) {
  if (!ctx.permissions.has("inventory.read")) return null;
  const s = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const todayIso = today(ctx.timezone);
  const in60 = addDays(todayIso, 60);
  const since90 = addDays(todayIso, -90);

  const [prodR, catR, batchR, itemsR] = await Promise.all([
    s.from("products").select("id,name,unit,qty_on_hand,inventory_value,min_stock,category_id,is_active,attributes").eq("is_active", true),
    s.from("product_categories").select("id,name"),
    s.from("stock_batches").select("id,product_id,batch_no,expiry_date,qty_on_hand").gt("qty_on_hand", 0).not("expiry_date", "is", null).lte("expiry_date", in60).order("expiry_date").limit(20),
    ctx.permissions.has("sales.read")
      ? s.from("sale_items").select("product_id,quantity,line_total,sales!inner(sale_date)").gte("sales.sale_date", since90).limit(2000)
      : Promise.resolve({ data: [] as Row[] }),
  ]);
  const products = (prodR.data ?? []) as Row[];
  const catName = new Map(((catR.data ?? []) as Row[]).map((c) => [c.id as string, c.name as string]));
  const pById = new Map(products.map((p) => [p.id as string, p]));
  const batches = (batchR.data ?? []) as Row[];
  const low = products.filter((p) => num(p.min_stock) > 0 && num(p.qty_on_hand) <= num(p.min_stock));
  const inStock = products.filter((p) => num(p.qty_on_hand) > 0);

  const groupField = biz.productAttributes.find((f) => f.key === biz.groupBy);
  const groups = new Map<string, { value: number; count: number }>();
  for (const p of inStock) {
    const raw = groupField ? (p.attributes ?? {})[groupField.key] : undefined;
    const key = groupField && raw ? attrText(groupField, raw) : p.category_id ? catName.get(p.category_id) ?? "Kateqoriyasız" : "Kateqoriyasız";
    const g = groups.get(key) ?? { value: 0, count: 0 };
    g.value += num(p.inventory_value); g.count += 1; groups.set(key, g);
  }
  const groupList = [...groups].sort((a, b) => b[1].value - a[1].value).slice(0, 8);
  const groupTotal = groupList.reduce((a, [, g]) => a + g.value, 0);

  const sold = new Map<string, { qty: number; revenue: number }>();
  for (const i of (itemsR.data ?? []) as Row[]) {
    const g = sold.get(i.product_id) ?? { qty: 0, revenue: 0 };
    g.qty += num(i.quantity); g.revenue += num(i.line_total); sold.set(i.product_id, g);
  }
  const top = [...sold].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 6);
  const cols = biz.productAttributes.slice(0, 2);
  const stockRows = [...inStock].sort((a, b) => num(b.inventory_value) - num(a.inventory_value)).slice(0, 8);
  const isSeed = biz.value === "seeds_nursery";
  const groupTitle = isSeed ? "Ehtiyat bitkilər üzrə" : "Ehtiyat siniflər üzrə";

  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label={isSeed ? "Aktiv sortlar" : "Aktiv preparatlar"} value={formatNumber(products.length, locale, 0)} sub={`${formatNumber(inStock.length, locale, 0)} mövqe stokda`} href={`/${slug}/products`} />
        <Kpi label={isSeed ? "Bitki növləri" : "Təsiredici maddələr"} value={formatNumber(new Set(products.map((p) => (p.attributes ?? {})[isSeed ? "crop" : "active_ingredient"]).filter(Boolean)).size, locale, 0)} sub={isSeed ? "Sortlarda göstərilən bitkilər" : "Unikal təsiredici maddə"} />
        <Kpi label="Az qalan məhsullar" value={formatNumber(low.length, locale, 0)} tone={low.length ? "warn" : undefined} sub="Minimum həddə və ya aşağı" href={`/${slug}/inventory`} />
        <Kpi label={isSeed ? "60 gündə bitən partiyalar" : "60 gündə bitən partiyalar"} value={formatNumber(batches.length, locale, 0)} tone={batches.some((b) => b.expiry_date < todayIso) ? "bad" : batches.length ? "warn" : undefined} sub={isSeed ? "Cücərmə müddətinə nəzarət" : "Son istifadə tarixinə nəzarət"} />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title={isSeed ? "Toxum və ting ehtiyatı" : "Preparat və gübrə ehtiyatı"} help="Dəyərə görə ən böyük mövqelər">
            <Table head={["Məhsul", ...cols.map((c) => c.label), "Stok", "Min.", "Dəyər"]} empty={stockRows.length === 0 ? "Stokda məhsul yoxdur. Məhsul əlavə edib satınalma və ya ilkin qalıq qeyd edin." : undefined}>
              {stockRows.map((p) => {
                const lowP = num(p.min_stock) > 0 && num(p.qty_on_hand) <= num(p.min_stock);
                return (
                  <tr key={p.id} className="hover:bg-neutral-50/70">
                    <Td><Link href={`/${slug}/products/${p.id}`} className="font-medium text-neutral-900 hover:text-green-700">{p.name}</Link></Td>
                    {cols.map((c) => <Td key={c.key}>{attrText(c, (p.attributes ?? {})[c.key])}</Td>)}
                    <Td right><span className={lowP ? "font-semibold text-amber-600" : ""}>{formatNumber(num(p.qty_on_hand), locale, 3)} {p.unit}</span></Td>
                    <Td right>{num(p.min_stock) > 0 ? formatNumber(num(p.min_stock), locale, 3) : "—"}</Td>
                    <Td right>{money(num(p.inventory_value))}</Td>
                  </tr>
                );
              })}
            </Table>
          </Card>
        </div>
        <Card title={groupTitle} help="Ehtiyat dəyərinə görə">
          {groupTotal <= 0 ? <p className="py-10 text-center text-sm text-neutral-500">Məlumat yoxdur</p> : (
            <ul className="space-y-3">
              {groupList.map(([name, g], i) => (
                <li key={name}>
                  <div className="flex justify-between gap-3 text-sm"><span className="truncate font-medium text-neutral-800">{name}</span><span className="tabular-nums font-semibold">{money(g.value)}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full" style={{ width: `${Math.max(2, (g.value / groupTotal) * 100)}%`, background: PALETTE[i % PALETTE.length] }} /></div>
                  <p className="mt-0.5 text-xs text-neutral-500">{g.count} mövqe</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <Card title={isSeed ? "Ən çox satılan sortlar" : "Ən çox satılan preparatlar"} help="Son 90 gün">
          {top.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">Hələ satış yoxdur. <Link className="font-medium text-green-700 hover:underline" href={`/${slug}/sales`}>Satış qeyd edin</Link></p> : (
            <ul className="divide-y divide-neutral-100">
              {top.map(([id, g]) => (
                <li key={id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate font-medium text-neutral-800">{pById.get(id)?.name ?? "—"}</span>
                  <span className="shrink-0 text-xs text-neutral-500">{formatNumber(g.qty, locale, 2)} {pById.get(id)?.unit ?? ""}</span>
                  <span className="w-28 shrink-0 text-right font-semibold tabular-nums">{money(g.revenue)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={isSeed ? "Partiya müddətləri" : "Son istifadə tarixləri"} help="Növbəti 60 gün">
          {batches.length === 0 && low.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">Xəbərdarlıq yoxdur</p> : (
            <ul className="space-y-2 text-sm">
              {batches.slice(0, 6).map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate"><span className="font-medium text-neutral-800">{pById.get(b.product_id)?.name ?? "—"}</span><span className="text-neutral-500"> · {b.batch_no}</span></span>
                  <Badge tone={b.expiry_date < todayIso ? "red" : "amber"}>{formatDate(b.expiry_date, locale)}</Badge>
                </li>
              ))}
              {low.slice(0, 4).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-medium text-neutral-800">{p.name}</span>
                  <Badge tone="amber">{formatNumber(num(p.qty_on_hand), locale, 2)} {p.unit} qalıb</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </>
  );
}

/* ---------------- greenhouse / farm ---------------- */
async function ProductionSection({ ctx, locale, biz }: Props & { biz: BusinessTypeConfig }) {
  if (!ctx.permissions.has("production.read")) return null;
  const site = biz.site!;
  const s = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const todayIso = today(ctx.timezone);
  const year = Number(todayIso.slice(0, 4));
  const yearStart = `${year}-01-01`;
  const in30 = addDays(todayIso, 30);

  const [sitesR, cyclesR, harvR, expR] = await Promise.all([
    s.from("cost_centers").select("id,name,area,area_unit").eq("type", ctx.businessType).eq("is_active", true).order("name"),
    s.from("crop_cycles").select("id,cost_center_id,crop,variety,stage,area,expected_harvest_on,expected_yield,yield_unit").neq("stage", "completed"),
    s.from("harvests").select("id,crop_cycle_id,harvest_date,quantity,unit").gte("harvest_date", yearStart).order("harvest_date", { ascending: false }).limit(1000),
    ctx.permissions.has("finance.read")
      ? s.from("expenses").select("cost_center_id,category,amount").not("cost_center_id", "is", null).gte("expense_date", yearStart)
      : Promise.resolve({ data: null as Row[] | null }),
  ]);
  const sites = (sitesR.data ?? []) as Row[];
  const siteName = new Map(sites.map((x) => [x.id as string, x.name as string]));
  const cycles = (cyclesR.data ?? []) as Row[];
  const harvests = (harvR.data ?? []) as Row[];
  const exps = expR.data as Row[] | null;

  const area = sites.filter((x) => x.area_unit === site.unit).reduce((a, x) => a + num(x.area), 0);
  const upcoming = cycles.filter((c) => c.expected_harvest_on && c.expected_harvest_on <= in30).sort((a, b) => String(a.expected_harvest_on).localeCompare(String(b.expected_harvest_on)));

  // harvest this year, by crop (needs crop names for completed cycles too)
  const cycleMap = new Map(cycles.map((c) => [c.id as string, c]));
  const missing = [...new Set(harvests.map((h) => h.crop_cycle_id as string).filter((id) => !cycleMap.has(id)))];
  if (missing.length) {
    const { data } = await s.from("crop_cycles").select("id,crop,cost_center_id").in("id", missing.slice(0, 300));
    ((data ?? []) as Row[]).forEach((c) => cycleMap.set(c.id, c));
  }
  const byCrop = new Map<string, number>();
  const harvestUnits = new Map<string, number>();
  for (const h of harvests) {
    const crop = cycleMap.get(h.crop_cycle_id)?.crop ?? "—";
    const k = `${crop}|${h.unit}`;
    byCrop.set(k, (byCrop.get(k) ?? 0) + num(h.quantity));
    harvestUnits.set(h.unit, (harvestUnits.get(h.unit) ?? 0) + num(h.quantity));
  }
  const cropList = [...byCrop].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const cropMax = Math.max(1, ...cropList.map(([, v]) => v));

  const stageCounts = STAGES.filter((x) => x.value !== "completed").map((x) => ({ ...x, n: cycles.filter((c) => c.stage === x.value).length }));
  const stageMax = Math.max(1, ...stageCounts.map((x) => x.n));

  const siteCost = new Map<string, { inputs: number; other: number }>();
  for (const e of exps ?? []) {
    const g = siteCost.get(e.cost_center_id) ?? { inputs: 0, other: 0 };
    if (e.category === "production_inputs") g.inputs += num(e.amount); else g.other += num(e.amount);
    siteCost.set(e.cost_center_id, g);
  }
  const unitLabel = AREA_UNITS[site.unit];

  // Greenhouse extras: crops still inside a spraying waiting period, and the season's average cost per kg.
  const hasTreatments = biz.modules.includes("treatments");
  const hasCosts = biz.modules.includes("crop-costs") && ctx.permissions.has("finance.read");
  const hasIrrigation = biz.modules.includes("irrigation");
  const [phiR, costR, planR, irrR] = await Promise.all([
    hasTreatments
      ? s.from("crop_treatments").select("crop_cycle_id,safe_harvest_on").eq("organization_id", ctx.org.id).gt("safe_harvest_on", todayIso).order("safe_harvest_on", { ascending: false })
      : Promise.resolve({ data: [] as Row[] }),
    hasCosts ? s.rpc("crop_cost_report", { p_org: ctx.org.id }) : Promise.resolve({ data: null }),
    hasIrrigation ? s.from("irrigation_plans").select("cost_center_id,every_days").eq("organization_id", ctx.org.id) : Promise.resolve({ data: [] as Row[] }),
    hasIrrigation
      ? s.from("irrigation_events").select("cost_center_id,irrigated_on").eq("organization_id", ctx.org.id).gte("irrigated_on", addDays(todayIso, -120)).order("irrigated_on", { ascending: false }).limit(1000)
      : Promise.resolve({ data: [] as Row[] }),
  ]);
  // Sites whose irrigation schedule says water today (or earlier).
  const lastWater = new Map<string, string>();
  for (const r of (irrR.data ?? []) as Row[]) if (!lastWater.has(r.cost_center_id)) lastWater.set(r.cost_center_id, r.irrigated_on);
  const waterDue = ((planR.data ?? []) as Row[])
    .filter((p) => siteName.has(p.cost_center_id))
    .map((p) => { const last = lastWater.get(p.cost_center_id); return { id: p.cost_center_id as string, late: last ? addDays(last, p.every_days) < todayIso : false, due: !last || addDays(last, p.every_days) <= todayIso }; })
    .filter((x) => x.due);
  const phiLock = new Map<string, string>();
  for (const r of (phiR.data ?? []) as Row[]) if (!phiLock.has(r.crop_cycle_id)) phiLock.set(r.crop_cycle_id, r.safe_harvest_on);
  const costCycles = ((costR.data as { cycles?: Row[] } | null)?.cycles ?? []).filter((c) => c.stage !== "completed" && num(c.kg) > 0);
  const costKg = costCycles.reduce((a, c) => a + num(c.kg), 0);
  const avgCost = costKg > 0 ? costCycles.reduce((a, c) => a + num(c.direct_cost) + num(c.shared_cost), 0) / costKg : null;

  return (
    <>
      {phiLock.size > 0 && (
        <Link href={`/${slug}/treatments`} className="block rounded-xl border border-red-200 bg-red-50/70 px-5 py-3 text-sm text-red-800 hover:bg-red-50" data-testid="phi-banner">
          <b>Gözləmə müddəti:</b>{" "}
          {[...phiLock].map(([id, d]) => `${cycleMap.get(id)?.crop ?? "Əkin"}${cycleMap.get(id)?.cost_center_id ? ` (${siteName.get(cycleMap.get(id)!.cost_center_id) ?? ""})` : ""} — ${formatDate(d, locale)}-dək`).join(", ")} yığım olmaz. Dərmanlama jurnalına bax →
        </Link>
      )}
      {waterDue.length > 0 && (
        <Link href={`/${slug}/irrigation`} className={`block rounded-xl border px-5 py-3 text-sm hover:opacity-90 ${waterDue.some((x) => x.late) ? "border-red-200 bg-red-50/70 text-red-800" : "border-sky-200 bg-sky-50/70 text-sky-900"}`} data-testid="irrigation-banner">
          <b>Bu gün suvarılmalı:</b> {waterDue.map((x) => `${siteName.get(x.id)}${x.late ? " (gecikir)" : ""}`).join(", ")}. Suvarma qrafikinə bax →
        </Link>
      )}
      {avgCost != null && (
        <Link href={`/${slug}/crop-costs`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-5 py-3 text-sm hover:bg-neutral-50" data-testid="cost-strip">
          <span className="text-neutral-600">Cari mövsümdə 1 kq məhsul orta hesabla <b className="tabular-nums text-neutral-900">{money(avgCost)}</b>-a başa gəlir</span>
          <span className="font-medium text-green-700">Əkinlər üzrə maya dəyəri →</span>
        </Link>
      )}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label={site.plural} value={formatNumber(sites.length, locale, 0)} sub={`${formatNumber(area, locale, 2)} ${unitLabel} ümumi sahə`} href={`/${slug}/production`} />
        <Kpi label="Aktiv əkinlər" value={formatNumber(cycles.length, locale, 0)} sub={[...new Set(cycles.map((c) => c.crop))].slice(0, 3).join(", ") || "Əkin əlavə edin"} href={`/${slug}/crops`} />
        <Kpi label="30 gündə yığım" value={formatNumber(upcoming.length, locale, 0)} tone={upcoming.some((c) => c.expected_harvest_on < todayIso) ? "warn" : undefined} sub="Gözlənilən yığım tarixinə görə" href={`/${slug}/crops`} />
        <Kpi label={`Yığım (${year})`} value={harvestUnits.size ? [...harvestUnits].map(([u, q]) => `${formatNumber(q, locale, 1)} ${u}`).join(" · ") : "0"} sub="Bu il qeyd olunan məhsul" href={`/${slug}/crops`} />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <Card title="Əkinlər mərhələ üzrə" help="Aktiv əkinlərin inkişaf mərhələsi">
          {cycles.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">Aktiv əkin yoxdur. <Link className="font-medium text-green-700 hover:underline" href={`/${slug}/crops`}>Əkin əlavə edin</Link></p> : (
            <ul className="space-y-2.5">
              {stageCounts.map((x, i) => (
                <li key={x.value} className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-3 text-sm">
                  <span className="truncate text-neutral-700">{x.label}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-neutral-100"><span className="block h-full rounded-full" style={{ width: `${(x.n / stageMax) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></span>
                  <span className="text-right font-semibold tabular-nums">{x.n}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Yaxınlaşan yığımlar" help="Növbəti 30 gün">
          {upcoming.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">Yaxın 30 gündə planlaşdırılmış yığım yoxdur</p> : (
            <ul className="space-y-2 text-sm">
              {upcoming.slice(0, 7).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate"><span className="font-medium text-neutral-800">{c.crop}{c.variety ? ` · ${c.variety}` : ""}</span><span className="text-neutral-500"> · {c.cost_center_id ? siteName.get(c.cost_center_id) ?? "" : ""}</span></span>
                  <Badge tone={c.expected_harvest_on < todayIso ? "red" : "amber"}>{formatDate(c.expected_harvest_on, locale)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={`Yığım bitkilər üzrə (${year})`}>
          {cropList.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">Bu il yığım qeyd edilməyib</p> : (
            <ul className="space-y-2.5">
              {cropList.map(([k, v], i) => {
                const [crop, unit] = k.split("|");
                return (
                  <li key={k}>
                    <div className="flex justify-between gap-3 text-sm"><span className="truncate font-medium text-neutral-800">{crop}</span><span className="tabular-nums font-semibold">{formatNumber(v, locale, 1)} {unit}</span></div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full" style={{ width: `${(v / cropMax) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      <Card title={`${site.plural} üzrə vəziyyət`} help={`Resurs sərfi və xərclər ${year}-ci il üzrə`}>
        <Table head={[site.singular, "Sahə", "Aktiv əkinlər", "Mərhələ", "Resurs sərfi", "Digər xərclər"]} empty={sites.length === 0 ? `${site.plural} əlavə edilməyib.` : undefined}>
          {sites.map((x) => {
            const here = cycles.filter((c) => c.cost_center_id === x.id);
            const cost = siteCost.get(x.id);
            return (
              <tr key={x.id} className="hover:bg-neutral-50/70">
                <Td><span className="font-medium text-neutral-900">{x.name}</span></Td>
                <Td right>{x.area != null ? `${formatNumber(num(x.area), locale, 2)} ${AREA_UNITS[x.area_unit as keyof typeof AREA_UNITS] ?? ""}` : "—"}</Td>
                <Td>{here.length ? [...new Set(here.map((c) => c.crop))].join(", ") : "—"}</Td>
                <Td>{here.length ? [...new Set(here.map((c) => stageLabel(c.stage)))].join(", ") : "—"}</Td>
                <Td right>{exps ? money(cost?.inputs ?? 0) : "—"}</Td>
                <Td right>{exps ? money(cost?.other ?? 0) : "—"}</Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
