import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, INTL_LOCALE } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, Table, Td, PageTitle, ExportLink, Badge, StatCard } from "@/components/ui";
import { Donut, PALETTE } from "@/components/charts";
import { ExpenseForm } from "@/components/business-forms";
import { num, today, type Row } from "@/lib/inventory-data";
import { CancelButton, CancelHistory } from "@/components/cancel";

export default async function ExpensesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await requireModule(orgSlug, "expenses");
  const { locale, t } = await getT();
  const biz = businessConfig(ctx.businessType);
  const supabase = await createOrgClient(ctx.org.id);
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  // Cancelling is for owner/admin/manager (finance.write); stock consumption / write-offs also need inventory rights.
  const canCancel = (src: string) => !ctx.permissions.has("finance.write") ? false : src === "manual" ? ctx.permissions.has("finance.write")
    : (src === "consumption" || src === "write_off") && ctx.permissions.has("inventory.write");
  const anyCancel = ctx.permissions.has("finance.write");
  const pct = (n: number) => new Intl.NumberFormat(INTL_LOCALE[locale], { style: "percent", maximumFractionDigits: 1 }).format(n);
  const todayIso = today(ctx.timezone);
  const monthStart = todayIso.slice(0, 8) + "01";
  const yearStart = todayIso.slice(0, 4) + "-01-01";

  const [expR, ccR] = await Promise.all([
    supabase.from("expenses").select("id,category,amount,expense_date,description,cost_center_id,source_type,cash_paid,created_at").gte("expense_date", yearStart)
      .order("expense_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000),
    supabase.from("cost_centers").select("id,name,type").eq("is_active", true).order("name"),
  ]);
  const exps = (expR.data ?? []) as Row[];
  const ccs = (ccR.data ?? []) as Row[];
  const ccName = new Map(ccs.map((c) => [c.id as string, c.name as string]));
  const month = exps.filter((e) => e.expense_date >= monthStart);
  const monthTotal = month.reduce((a, e) => a + num(e.amount), 0);
  const yearTotal = exps.reduce((a, e) => a + num(e.amount), 0);

  const byCat = new Map<string, number>();
  for (const e of month) byCat.set(e.category, (byCat.get(e.category) ?? 0) + num(e.amount));
  const cats = [...byCat].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

  // per site (greenhouse / field) for production businesses
  const bySite = new Map<string, number>();
  if (biz.site) for (const e of exps) if (e.cost_center_id) bySite.set(e.cost_center_id, (bySite.get(e.cost_center_id) ?? 0) + num(e.amount));
  const siteOptions = (biz.site ? ccs.filter((c) => c.type === ctx.businessType) : ccs).map((c) => ({ value: c.id, label: c.name }));

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle action={<><ExportLink href={`/${ctx.org.slug}/export/expenses?from=${today(ctx.timezone).slice(0, 4)}-01-01&to=${today(ctx.timezone)}`}>Excel (bu il)</ExportLink><ExportLink href={`/${ctx.org.slug}/reports`}>Digər dövr…</ExportLink></>} sub={`${ctx.org.name} · ${biz.label}`}>{t("exp.title")}</PageTitle>
      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Bu ay xərclər" value={money(monthTotal)} />
        <StatCard label={`İl üzrə (${todayIso.slice(0, 4)})`} value={money(yearTotal)} />
        <StatCard label="Bu ay qeyd sayı" value={String(month.length)} />
      </section>

      <section className="grid gap-4 2xl:grid-cols-3">
        <div className="2xl:col-span-2">
          <Card title="Son xərclər" help={t("exp.help")}>
            <Table head={[t("common.date"), t("exp.category"), ...(biz.site ? [biz.site.singular] : []), t("common.description"), t("common.amount"), t("exp.source"), ...(anyCancel ? [""] : [])]} empty={exps.length === 0 ? "Bu il xərc qeyd edilməyib." : undefined}>
              {exps.slice(0, 30).map((e) => (
                <tr key={e.id} className="hover:bg-neutral-50/70">
                  <Td>{formatDate(e.expense_date, locale)}</Td>
                  <Td>{t(`cat.${e.category}`)}</Td>
                  {biz.site && <Td>{e.cost_center_id ? ccName.get(e.cost_center_id) ?? "—" : "—"}</Td>}
                  <td className="max-w-[16rem] truncate px-3 py-2 text-neutral-600">{e.description ?? "—"}</td>
                  <Td right>{money(num(e.amount))}</Td>
                  <Td>{e.source_type === "manual" ? <Badge>{t("exp.manual")}</Badge> : <Badge tone="green">{t("exp.auto")}</Badge>}</Td>
                  {anyCancel && <Td right>{canCancel(e.source_type) && <CancelButton slug={ctx.org.slug} kind="expense" id={e.id} />}</Td>}
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title={t("dash.expense_dist")} help={t("dash.this_month")}>
            {cats.length === 0 ? <p className="py-6 text-center text-sm text-neutral-500">{t("dash.no_data")}</p> : (
              <Donut segments={cats.map(([k, v], i) => ({ label: t(`cat.${k}`), value: v, color: PALETTE[i % PALETTE.length] }))} total={monthTotal} fmtMoney={money} fmtPct={pct} shareLabel={t("dash.share")} />
            )}
          </Card>
          {biz.site && (
            <Card title={`${biz.site.plural} üzrə xərclər`} help={`${todayIso.slice(0, 4)}-ci il`}>
              {bySite.size === 0 ? <p className="py-4 text-center text-sm text-neutral-500">{t("dash.no_data")}</p> : (
                <ul className="space-y-2 text-sm">
                  {[...bySite].sort((a, b) => b[1] - a[1]).map(([id, v]) => (
                    <li key={id} className="flex justify-between gap-3"><span className="truncate">{ccName.get(id) ?? "—"}</span><span className="font-semibold tabular-nums">{money(v)}</span></li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </section>

      {ctx.permissions.has("finance.write") && (
        <Card title={t("exp.new")}>
          <ExpenseForm slug={ctx.org.slug} today={todayIso} costCenters={siteOptions} costCenterLabel={biz.site?.singular ?? t("exp.cost_center")} />
        </Card>
      )}

      <CancelHistory orgId={ctx.org.id} kinds={["expense"]} currency={ctx.currency} />
    </div>
  );
}
