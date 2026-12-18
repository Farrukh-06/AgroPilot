import Link from "next/link";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, INTL_LOCALE } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, Table, Td, PageTitle, ExportLink, Badge, StatCard } from "@/components/ui";
import { Donut, PALETTE } from "@/components/charts";
import { ActionForm } from "@/components/form";
import { IncomeForm } from "@/components/business-forms";
import { deleteIncome } from "@/app/business-actions";
import { num, today, type Row } from "@/lib/inventory-data";

const SHOW = 30;

export default async function IncomePage({ params, searchParams }: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ src?: string }>;
}) {
  const { orgSlug } = await params;
  const { src: srcParam } = await searchParams;
  const ctx = await requireModule(orgSlug, "income");
  const { locale, t } = await getT();
  const biz = businessConfig(ctx.businessType);
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const pct = (n: number) => new Intl.NumberFormat(INTL_LOCALE[locale], { style: "percent", maximumFractionDigits: 1 }).format(n);
  const todayIso = today(ctx.timezone);
  const monthStart = todayIso.slice(0, 8) + "01";
  const yearStart = todayIso.slice(0, 4) + "-01-01";
  const src = srcParam === "sale" || srcParam === "manual" ? srcParam : "all";
  const canWrite = ctx.permissions.has("finance.write");

  const [incR, custR] = await Promise.all([
    supabase.from("incomes")
      .select("id,source_type,category,amount,income_date,description,created_at,sale_id,sales!incomes_organization_id_sale_id_fkey(customer_id)")
      .gte("income_date", yearStart).order("income_date", { ascending: false }).order("created_at", { ascending: false }).limit(5000),
    supabase.from("customers").select("id,name").limit(5000),
  ]);
  const incs = (incR.data ?? []) as Row[];
  const cust = new Map(((custR.data ?? []) as Row[]).map((c) => [c.id as string, c.name as string]));

  const month = incs.filter((x) => x.income_date >= monthStart);
  const sum = (rows: Row[]) => rows.reduce((a, x) => a + num(x.amount), 0);
  const monthTotal = sum(month);
  const monthSales = sum(month.filter((x) => x.source_type === "sale"));
  const monthOther = monthTotal - monthSales;
  const yearTotal = sum(incs);

  const byCat = new Map<string, number>();
  for (const x of month) byCat.set(x.category, (byCat.get(x.category) ?? 0) + num(x.amount));
  const cats = [...byCat].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

  const yearByCat = new Map<string, number>();
  for (const x of incs) yearByCat.set(x.category, (yearByCat.get(x.category) ?? 0) + num(x.amount));

  const list = incs.filter((x) => src === "all" || x.source_type === src);
  const who = (x: Row) => {
    if (x.source_type !== "sale") return x.description ?? "—";
    const cid = (x.sales as Row | null)?.customer_id as string | undefined;
    return cid ? cust.get(cid) ?? "—" : "Pərakəndə müştəri";
  };
  const tab = (key: string, label: string) => (
    <Link key={key} href={key === "all" ? `/${slug}/income` : `/${slug}/income?src=${key}`} scroll={false}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium ${src === key ? "bg-green-700 text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>{label}</Link>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle
        action={<><ExportLink href={`/${slug}/export/incomes?from=${yearStart}&to=${todayIso}`}>Excel (bu il)</ExportLink><ExportLink href={`/${slug}/reports`}>Digər dövr…</ExportLink></>}
        sub={`${ctx.org.name} · ${biz.label}`}>{t("inc.title")}</PageTitle>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bu ay ümumi gəlir" value={money(monthTotal)} />
        <StatCard label="Bu ay satışlardan" value={money(monthSales)} />
        <StatCard label="Bu ay digər gəlir" value={money(monthOther)} />
        <StatCard label={`İl üzrə (${todayIso.slice(0, 4)})`} value={money(yearTotal)} />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card title="Gəlir qeydləri" help={t("inc.help")}>
            <div className="mb-3 flex flex-wrap gap-1" data-testid="income-tabs">
              {tab("all", "Hamısı")}{tab("sale", "Satışlar")}{tab("manual", "Digər gəlirlər")}
            </div>
            <Table head={[t("common.date"), t("exp.category"), "Müştəri / təsvir", t("common.amount"), ""]}
              empty={list.length === 0 ? (src === "manual" ? "Bu il digər gəlir qeyd edilməyib." : "Bu il gəlir yoxdur.") : undefined}>
              {list.slice(0, SHOW).map((x) => (
                <tr key={x.id} className="hover:bg-neutral-50/70" data-testid="income-row">
                  <Td>{formatDate(x.income_date, locale)}</Td>
                  <Td>{x.source_type === "sale" ? <Badge tone="green">{t("inccat.sales")}</Badge> : <Badge>{t(`inccat.${x.category}`)}</Badge>}</Td>
                  <td className="max-w-[18rem] truncate px-3 py-2 text-neutral-600">{who(x)}</td>
                  <Td right>{money(num(x.amount))}</Td>
                  <Td>
                    {x.source_type === "sale"
                      ? <Link href={`/${slug}/sales`} className="text-sm text-green-700 hover:underline">Satışa bax</Link>
                      : canWrite && (
                        <ActionForm action={deleteIncome} submitLabel={t("common.delete")} variant="danger" bare confirm="Bu gəlir qeydi silinsin?" className="flex">
                          <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={x.id} />
                        </ActionForm>
                      )}
                  </Td>
                </tr>
              ))}
            </Table>
            {list.length > SHOW && (
              <p className="mt-3 text-sm text-neutral-500">Son {SHOW} qeyd göstərilir ({list.length} qeyddən). Hamısı üçün Excel-ə yükləyin.</p>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          {canWrite && (
            <Card title={t("inc.new")} help="Subsidiya, texnika xidməti, icarə və s. Satış gəliri satış qeyd edəndə avtomatik yaranır — onu burada əlavə etməyin.">
              <IncomeForm slug={slug} today={todayIso} />
            </Card>
          )}
          <Card title="Gəlir mənbələri" help={t("dash.this_month")}>
            {cats.length === 0 ? <p className="py-6 text-center text-sm text-neutral-500">{t("dash.no_data")}</p> : (
              <Donut segments={cats.map(([k, v], i) => ({ label: t(`inccat.${k}`), value: v, color: PALETTE[i % PALETTE.length] }))} total={monthTotal} fmtMoney={money} fmtPct={pct} shareLabel={t("dash.share")} />
            )}
          </Card>
          <Card title="İl üzrə mənbələr" help={`${todayIso.slice(0, 4)}-ci il`}>
            {yearByCat.size === 0 ? <p className="py-4 text-center text-sm text-neutral-500">{t("dash.no_data")}</p> : (
              <ul className="space-y-2 text-sm">
                {[...yearByCat].sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                  <li key={k} className="flex justify-between gap-3"><span className="truncate">{t(`inccat.${k}`)}</span><span className="font-semibold tabular-nums">{money(v)}</span></li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </section>

    </div>
  );
}
