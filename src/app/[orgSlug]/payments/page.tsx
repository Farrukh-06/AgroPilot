import Link from "next/link";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { visibleModules } from "@/config/modules";
import { Card, Table, Td, PageTitle, ExportLink, Badge, StatCard } from "@/components/ui";
import { num, today, type Row } from "@/lib/inventory-data";
import { loadPayments } from "@/lib/payments";
import { CancelButton, CancelHistory } from "@/components/cancel";

const SHOW = 100;
const PERIODS = { month: "Bu ay", "3m": "Son 3 ay", year: "Bu il" } as const;
const DIRS = { all: "Hamısı", in: "Daxilolmalar", out: "Ödədiklərim" } as const;
type Period = keyof typeof PERIODS;
type Dir = keyof typeof DIRS;

export default async function PaymentsPage({ params, searchParams }: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ period?: string; dir?: string; method?: string }>;
}) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await requireModule(orgSlug, "payments");
  const { locale, t } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const canCancelIn = ctx.permissions.has("sales.write") || ctx.permissions.has("finance.write");
  const canCancelOut = ctx.permissions.has("finance.write");
  const canCancelAny = canCancelIn || canCancelOut;
  const todayIso = today(ctx.timezone);
  const monthStart = todayIso.slice(0, 8) + "01";
  const yearStart = todayIso.slice(0, 4) + "-01-01";
  const [y, m] = todayIso.split("-").map(Number);
  const threeMonthsStart = `${m <= 2 ? y - 1 : y}-${String(((m + 9) % 12) + 1).padStart(2, "0")}-01`;

  const period: Period = sp.period && sp.period in PERIODS ? (sp.period as Period) : "month";
  const dir: Dir = sp.dir && sp.dir in DIRS ? (sp.dir as Dir) : "all";
  const method = sp.method === "cash" || sp.method === "bank" || sp.method === "other" ? sp.method : "all";
  const from = period === "month" ? monthStart : period === "3m" ? threeMonthsStart : yearStart;
  // The month stats need this month even when a longer period is listed; the year always covers it,
  // except in January-February, when "3 months" reaches into the previous year.
  const loadFrom = from < monthStart ? from : monthStart;

  const mods = new Set(visibleModules(ctx.businessType, ctx.permissions).filter((x) => x.built).map((x) => x.path));
  const [pays, cbR, sbR] = await Promise.all([
    loadPayments(supabase, loadFrom, todayIso),
    mods.has("customers") ? supabase.from("customer_balances").select("outstanding_amount").gt("outstanding_amount", 0).limit(5000) : Promise.resolve({ data: [] }),
    mods.has("suppliers") ? supabase.from("supplier_balances").select("outstanding_amount").gt("outstanding_amount", 0).limit(5000) : Promise.resolve({ data: [] }),
  ]);
  const receivable = ((cbR.data ?? []) as Row[]).reduce((a, x) => a + num(x.outstanding_amount), 0);
  const payable = ((sbR.data ?? []) as Row[]).reduce((a, x) => a + num(x.outstanding_amount), 0);

  const thisMonth = pays.filter((x) => x.paidOn >= monthStart);
  const inMonth = thisMonth.filter((x) => x.kind === "customer_receipt").reduce((a, x) => a + x.amount, 0);
  const outMonth = thisMonth.filter((x) => x.kind === "supplier_payment").reduce((a, x) => a + x.amount, 0);

  const list = pays.filter((x) => x.paidOn >= from
    && (dir === "all" || (dir === "in" ? x.kind === "customer_receipt" : x.kind === "supplier_payment"))
    && (method === "all" || x.method === method));
  const listIn = list.filter((x) => x.kind === "customer_receipt").reduce((a, x) => a + x.amount, 0);
  const listOut = list.filter((x) => x.kind === "supplier_payment").reduce((a, x) => a + x.amount, 0);

  const href = (patch: Partial<{ period: string; dir: string; method: string }>) => {
    const q = { period, dir, method, ...patch };
    const p = new URLSearchParams();
    if (q.period !== "month") p.set("period", q.period);
    if (q.dir !== "all") p.set("dir", q.dir);
    if (q.method !== "all") p.set("method", q.method);
    const s = p.toString();
    return `/${slug}/payments${s ? `?${s}` : ""}`;
  };
  const chip = (active: boolean, to: string, label: string) => (
    <Link key={to + label} href={to} scroll={false}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium ${active ? "bg-green-700 text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>{label}</Link>
  );
  const partyHref = (kind: string, id: string | null) => {
    if (!id) return null;
    const mod = kind === "customer_receipt" ? "customers" : "suppliers";
    return mods.has(mod) ? `/${slug}/${mod}/${id}` : null;
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle
        action={<><ExportLink href={`/${slug}/export/payments?from=${from}&to=${todayIso}`}>Excel ({PERIODS[period].toLowerCase()})</ExportLink><ExportLink href={`/${slug}/reports`}>Digər dövr…</ExportLink></>}
        sub={ctx.org.name}>{t("pay.title")}</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Bu ay alınan" value={money(inMonth)} />
        <StatCard label="Bu ay ödənilən" value={money(outMonth)} />
        <StatCard label="Bu ay xalis" value={money(inMonth - outMonth)} tone={inMonth - outMonth < 0 ? "warn" : undefined} />
        <StatCard label="Müştərilərin sizə borcu" value={money(receivable)} />
        <StatCard label="Sizin təchizatçılara borcunuz" value={money(payable)} tone={payable > 0 ? "warn" : undefined} />
      </section>

      <Card title="Ödəniş hərəkətləri" help={t("pay.help")}>
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="payment-filters">
          <div className="flex flex-wrap gap-1">{(Object.keys(PERIODS) as Period[]).map((k) => chip(period === k, href({ period: k }), PERIODS[k]))}</div>
          <span className="hidden h-5 w-px bg-neutral-200 sm:block" />
          <div className="flex flex-wrap gap-1">{(Object.keys(DIRS) as Dir[]).map((k) => chip(dir === k, href({ dir: k }), DIRS[k]))}</div>
          <span className="hidden h-5 w-px bg-neutral-200 sm:block" />
          <div className="flex flex-wrap gap-1">
            {chip(method === "all", href({ method: "all" }), "Bütün üsullar")}
            {(["cash", "bank", "other"] as const).map((k) => chip(method === k, href({ method: k }), t(`method.${k}`)))}
          </div>
        </div>
        <Table head={[t("common.date"), "İstiqamət", "Kim", "Üsul", "Qeyd", t("common.amount"), ...(canCancelAny ? [""] : [])]}
          empty={list.length === 0 ? "Bu seçim üzrə ödəniş yoxdur." : undefined}>
          {list.slice(0, SHOW).map((x) => {
            const h = partyHref(x.kind, x.partyId);
            const isIn = x.kind === "customer_receipt";
            return (
              <tr key={x.key} className="hover:bg-neutral-50/70" data-testid="payment-row">
                <Td>{formatDate(x.paidOn, locale)}</Td>
                <Td>{isIn ? <Badge tone="green">Daxil oldu</Badge> : <Badge tone="amber">Ödənildi</Badge>}</Td>
                <td className="max-w-[16rem] truncate px-3 py-2">
                  {h ? <Link href={h} className="text-green-800 hover:underline">{x.partyName}</Link> : x.partyName}
                  {x.docs > 1 && <span className="ml-2 text-xs text-neutral-500">({x.docs} sənəd)</span>}
                </td>
                <Td>{t(`method.${x.method}`)}</Td>
                <td className="max-w-[14rem] truncate px-3 py-2 text-neutral-600">{x.notes ?? "—"}</td>
                <Td right><span className={isIn ? "text-green-700" : "text-neutral-900"}>{isIn ? "+" : "−"}{money(x.amount)}</span></Td>
                {canCancelAny && (
                  <Td right>
                    {isIn && !x.partyId
                      ? <Link href={`/${slug}/sales`} className="whitespace-nowrap text-xs text-green-700 hover:underline">Satışdan ləğv et</Link>
                      : (isIn ? canCancelIn : canCancelOut) && <CancelButton slug={slug} kind="payment" id={x.id} />}
                  </Td>
                )}
              </tr>
            );
          })}
        </Table>
        {list.length > 0 && (
          <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-neutral-600">
            <span>{list.length > SHOW ? `Son ${SHOW} ödəniş göstərilir (${list.length} ödənişdən).` : `${list.length} ödəniş`}</span>
            <span>Daxil oldu: <b className="tabular-nums text-green-700">{money(listIn)}</b> · Ödənildi: <b className="tabular-nums">{money(listOut)}</b></span>
          </div>
        )}
      </Card>

      {(mods.has("customers") || mods.has("suppliers")) && (
        <Card title="Yeni ödəniş necə qeyd olunur?">
          <p className="text-sm text-neutral-600">Ödəniş hər zaman konkret borcu bağlayır. Müştəri və ya təchizatçının səhifəsini açıb «Ödəniş qəbul et» / «Ödəniş et» düyməsini istifadə edin — məbləğ ən köhnə borclara avtomatik bölünür.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {mods.has("customers") && <Link href={`/${slug}/customers`} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800">Müştəridən ödəniş qəbul et</Link>}
            {mods.has("suppliers") && <Link href={`/${slug}/suppliers`} className="rounded-lg border border-green-700/30 px-4 py-2 text-sm font-medium text-green-800 hover:bg-green-50">Təchizatçıya ödəniş et</Link>}
          </div>
        </Card>
      )}

      <CancelHistory orgId={ctx.org.id} kinds={["payment"]} currency={ctx.currency} />
    </div>
  );
}
