import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, PageTitle, StatCard, Table, Td, Badge } from "@/components/ui";
import { PartyCreateForm, PartyEditForm, SettleForm, OpeningDebtForm } from "@/components/debt-forms";
import { cleanSearch, num, type Row } from "@/lib/inventory-data";
import { today as todayIn, addDays } from "@/lib/dates";
import { whatsappReminder, telLink } from "@/lib/contact-links";

type Kind = "customer" | "supplier";

const K = {
  customer: {
    module: "customers", view: "customer_balances", docs: "sale_balances", docFk: "customer_id", docDate: "sale_date",
    title: "Müştərilər və borclar", single: "Müştəri", owes: "Müştəri borcu", total: "Sizə olan borc (alacaq)",
    debtors: "Borclu müştərilər", payKind: "customer_receipt", payTitle: "Ödəniş qəbul et", docLabel: "Satış",
    payLabel: "Ödəniş alındı", paidThisMonth: "Bu ay alınan ödənişlər", writePerm: ["sales.write", "finance.write"], openingPerm: "sales.write",
    emptyDebt: "Borclu müştəri yoxdur 🎉", emptyAll: "Hələ müştəri əlavə edilməyib.", readPerm: "sales.read",
  },
  supplier: {
    module: "suppliers", view: "supplier_balances", docs: "purchase_balances", docFk: "supplier_id", docDate: "purchase_date",
    title: "Təchizatçılar və borclar", single: "Təchizatçı", owes: "Sizin borcunuz", total: "Təchizatçılara borcunuz",
    debtors: "Borclu olduğunuz təchizatçılar", payKind: "supplier_payment", payTitle: "Ödəniş et", docLabel: "Alış",
    payLabel: "Ödəniş edildi", paidThisMonth: "Bu ay edilən ödənişlər", writePerm: ["finance.write"], openingPerm: "purchases.write",
    emptyDebt: "Heç kimə borcunuz yoxdur 🎉", emptyAll: "Hələ təchizatçı əlavə edilməyib.", readPerm: "purchases.read",
  },
} as const;

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/* ------------------------------ list ------------------------------ */
export async function PartyList({ kind, slug, show = "debt", q = "" }: { kind: Kind; slug: string; show?: string; q?: string }) {
  const k = K[kind];
  const ctx = await requireModule(slug, k.module);
  const { locale } = await getT();
  const s = await createClient();
  const biz = businessConfig(ctx.businessType);
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const today = todayIn(ctx.timezone);
  const monthStart = today.slice(0, 8) + "01";
  const search = cleanSearch(q);
  const can = (p: string) => ctx.permissions.has(p);

  let lq = s.from(k.view).select("id,name,phone,address,outstanding_amount,overdue_amount,oldest_open_date,next_due_date,open_count,last_payment_on,total_amount").limit(500);
  if (show === "debt") lq = lq.gt("outstanding_amount", 0).order("outstanding_amount", { ascending: false });
  else if (show === "overdue") lq = lq.gt("overdue_amount", 0).order("overdue_amount", { ascending: false });
  else lq = lq.order("name");
  if (search) lq = lq.or(`name.ilike.*${search}*,phone.ilike.*${search}*`);

  const [listR, totR, paidR] = await Promise.all([
    lq,
    s.from(k.view).select("outstanding_amount,overdue_amount").gt("outstanding_amount", 0).limit(5000),
    s.from("payments").select("amount").eq("kind", k.payKind).gte("paid_on", monthStart).limit(5000),
  ]);
  const rows = (listR.data ?? []) as Row[];
  const tot = (totR.data ?? []) as Row[];
  const totalDebt = tot.reduce((a, r) => a + num(r.outstanding_amount), 0);
  const overdue = tot.reduce((a, r) => a + num(r.overdue_amount), 0);
  const paidMonth = ((paidR.data ?? []) as Row[]).reduce((a, r) => a + num(r.amount), 0);

  const tabs: [string, string][] = [["debt", "Borclular"], ["overdue", "Vaxtı keçənlər"], ["all", "Hamısı"]];
  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageTitle sub={`${ctx.org.name} · ${biz.label}`}>{k.title}</PageTitle>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label={k.total} value={money(totalDebt)} tone={totalDebt > 0 ? "warn" : undefined} />
        <StatCard label="Vaxtı keçmiş borc" value={money(overdue)} tone={overdue > 0 ? "warn" : undefined} />
        <StatCard label={k.debtors} value={formatNumber(tot.length, locale, 0)} />
        <StatCard label={k.paidThisMonth} value={money(paidMonth)} />
      </section>

      <Card>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2 text-sm">
            {tabs.map(([v, l]) => (
              <Link key={v} href={`/${slug}/${k.module}?show=${v}${search ? `&q=${encodeURIComponent(search)}` : ""}`}
                className={`rounded-lg border px-3 py-1.5 font-medium ${show === v ? "border-primary bg-green-50 text-green-800" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}>{l}</Link>
            ))}
          </div>
          <form method="get" className="flex gap-2">
            <input type="hidden" name="show" value={show} />
            <input name="q" defaultValue={search} placeholder="Ad və ya telefon…" aria-label="Axtarış" className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm sm:w-56" />
            <button className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Axtar</button>
          </form>
        </div>
        <Table head={[k.single, "Telefon", k.owes, "Vaxtı keçmiş", "Ən köhnə borc", "Son ödəniş", ""]}
          empty={rows.length === 0 ? (show === "all" ? k.emptyAll : search ? "Heç nə tapılmadı." : k.emptyDebt) : undefined}>
          {rows.map((r) => {
            const wa = kind === "customer" && num(r.outstanding_amount) > 0
              ? whatsappReminder({ phone: r.phone, name: r.name, amount: money(num(r.outstanding_amount)), business: ctx.org.name, dueText: r.next_due_date ? formatDate(r.next_due_date, locale) : undefined })
              : null;
            const age = r.oldest_open_date ? daysBetween(r.oldest_open_date, today) : null;
            return (
              <tr key={r.id} className="hover:bg-neutral-50/70">
                <Td><Link href={`/${slug}/${k.module}/${r.id}`} className="font-medium text-neutral-900 hover:underline">{r.name}</Link>{r.address && <span className="block text-xs text-neutral-500">{r.address}</span>}</Td>
                <Td>{r.phone ?? "—"}</Td>
                <Td right><span className={num(r.outstanding_amount) > 0 ? "font-semibold text-neutral-900" : "text-neutral-400"}>{money(num(r.outstanding_amount))}</span></Td>
                <Td right>{num(r.overdue_amount) > 0 ? <Badge tone="red">{money(num(r.overdue_amount))}</Badge> : "—"}</Td>
                <Td>{r.oldest_open_date ? <>{formatDate(r.oldest_open_date, locale)}<span className={`ml-1 text-xs ${age! > 60 ? "text-red-600" : "text-neutral-500"}`}>({age} gün)</span></> : "—"}</Td>
                <Td>{r.last_payment_on ? formatDate(r.last_payment_on, locale) : "—"}</Td>
                <Td>
                  <span className="flex items-center justify-end gap-2">
                    {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-green-600 px-2 py-1 text-xs font-medium text-green-700 hover:bg-green-50">WhatsApp</a>}
                    <Link href={`/${slug}/${k.module}/${r.id}`} className="rounded-lg border border-neutral-300 px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50">Aç →</Link>
                  </span>
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {can("contacts.write") && (
        <Card title={kind === "customer" ? "Yeni müştəri" : "Yeni təchizatçı"}>
          <PartyCreateForm kind={kind} slug={slug} today={today} currency={ctx.currency} canOpening={can(k.openingPerm)} />
        </Card>
      )}
    </div>
  );
}

/* ------------------------------ detail ------------------------------ */
export async function PartyDetail({ kind, slug, id, debtError }: { kind: Kind; slug: string; id: string; debtError?: boolean }) {
  const k = K[kind];
  const ctx = await requireModule(slug, k.module);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { locale } = await getT();
  const s = await createClient();
  const money = (n: number) => formatMoney(n, locale, ctx.currency);
  const today = todayIn(ctx.timezone);
  const can = (p: string) => ctx.permissions.has(p);

  const { data: party } = await s.from(k.view).select("*").eq("id", id).maybeSingle();
  if (!party) notFound();
  const p = party as Row;

  const fkHint = kind === "customer" ? "sales!payments_organization_id_sale_id_fkey!inner(customer_id)" : "purchases!payments_organization_id_purchase_id_fkey!inner(supplier_id)";
  const [docsR, payR] = await Promise.all([
    s.from(k.docs).select(`id,${k.docDate},due_date,total_amount,paid_amount,outstanding_amount,is_opening`).eq(k.docFk, id).order(k.docDate, { ascending: false }).limit(300),
    s.from("payments").select(`id,amount,paid_on,method,notes,created_at,${fkHint}`).eq(kind === "customer" ? "sales.customer_id" : "purchases.supplier_id", id).order("paid_on", { ascending: false }).limit(300),
  ]);
  const docs = (docsR.data ?? []) as Row[];
  // One lump-sum payment is stored as one row per settled document (same transaction time):
  // merge those back so the statement shows the amount the person actually paid.
  const pays = Object.values(((payR.data ?? []) as Row[]).reduce<Record<string, Row>>((acc, x) => {
    const key = `${x.created_at}|${x.paid_on}|${x.method}|${x.notes ?? ""}`;
    acc[key] = acc[key] ? { ...acc[key], amount: num(acc[key].amount) + num(x.amount) } : { ...x };
    return acc;
  }, {}));
  const open = docs.filter((d) => num(d.outstanding_amount) > 0).sort((a, b) => String(a.due_date ?? a[k.docDate]).localeCompare(String(b.due_date ?? b[k.docDate])));

  // Account statement: debts (+) and payments (−), oldest first, with running balance; shown newest first.
  type Entry = { date: string; label: string; debit: number; credit: number; sort: string; balance?: number };
  const entries: Entry[] = [
    ...docs.map((d) => ({ date: d[k.docDate] as string, label: d.is_opening ? "Əvvəlki borc" : k.docLabel, debit: num(d.total_amount), credit: 0, sort: `${d[k.docDate]}-0` })),
    ...pays.map((x) => ({ date: x.paid_on as string, label: `${k.payLabel}${x.method === "bank" ? " (bank)" : x.method === "cash" ? " (nağd)" : ""}${x.notes ? ` · ${x.notes}` : ""}`, debit: 0, credit: num(x.amount), sort: `${x.paid_on}-1-${x.created_at}` })),
  ].sort((a, b) => a.sort.localeCompare(b.sort));
  // Walk back from today's true balance so the column stays right even when older history is cut off.
  let bal = num(p.outstanding_amount);
  for (let i = entries.length - 1; i >= 0; i--) { entries[i].balance = bal; bal -= entries[i].debit - entries[i].credit; }
  const statement = entries.reverse().slice(0, 100);

  const outstanding = num(p.outstanding_amount);
  const wa = kind === "customer" && outstanding > 0
    ? whatsappReminder({ phone: p.phone, name: p.name, amount: money(outstanding), business: ctx.org.name, dueText: p.next_due_date ? formatDate(p.next_due_date, locale) : undefined })
    : null;
  const tel = telLink(p.phone);
  const canSettle = k.writePerm.some((x) => can(x));

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href={`/${slug}/${k.module}`} className="text-sm font-medium text-green-700 hover:underline">← {k.title}</Link>
          <PageTitle sub={[p.phone, p.address].filter(Boolean).join(" · ") || k.single}>{p.name}</PageTitle>
        </div>
        <div className="flex flex-wrap gap-2">
          {tel && <a href={tel} className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">📞 Zəng et</a>}
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700">WhatsApp xatırlatma</a>}
        </div>
      </div>

      {debtError && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{k.single} yaradıldı, amma köhnə borc əlavə olunmadı. Aşağıdan yenidən əlavə edin.</p>}

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label={k.owes} value={money(outstanding)} tone={outstanding > 0 ? "warn" : undefined} />
        <StatCard label="Vaxtı keçmiş" value={money(num(p.overdue_amount))} tone={num(p.overdue_amount) > 0 ? "warn" : undefined} />
        <StatCard label={kind === "customer" ? "Ümumi satış" : "Ümumi alış"} value={money(num(p.total_amount))} />
        <StatCard label="Son ödəniş" value={p.last_payment_on ? formatDate(p.last_payment_on, locale) : "—"} />
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        {canSettle && (
          <Card title={k.payTitle} help={outstanding > 0 ? `Cari borc: ${money(outstanding)}` : "Açıq borc yoxdur."}>
            {outstanding > 0 ? <SettleForm kind={kind} slug={slug} id={id} today={today} outstanding={outstanding} currency={ctx.currency} /> : <p className="text-sm text-neutral-500">Bu {k.single.toLowerCase()} ilə hesablaşma tamamdır ✓</p>}
          </Card>
        )}
        <Card title="Açıq borclar" help={open.length ? `${open.length} sənəd` : undefined}>
          <Table head={["Tarix", "Son ödəniş", "Məbləğ", "Qalıq", ""]} empty={open.length === 0 ? "Açıq borc yoxdur." : undefined}>
            {open.map((d) => {
              const late = d.due_date && d.due_date < today;
              return (
                <tr key={d.id}>
                  <Td>{formatDate(d[k.docDate], locale)}{d.is_opening && <span className="ml-1 text-xs text-neutral-500">(əvvəlki)</span>}</Td>
                  <Td>{d.due_date ? <span className={late ? "font-medium text-red-700" : ""}>{formatDate(d.due_date, locale)}</span> : "—"}</Td>
                  <Td right>{money(num(d.total_amount))}</Td>
                  <Td right><span className="font-semibold">{money(num(d.outstanding_amount))}</span></Td>
                  <Td>{late ? <Badge tone="red">{daysBetween(d.due_date, today)} gün gecikir</Badge> : d.due_date && d.due_date <= addDays(today, 7) ? <Badge tone="amber">Yaxınlaşır</Badge> : null}</Td>
                </tr>
              );
            })}
          </Table>
        </Card>
      </section>

      <Card title="Hesab çıxarışı" help="Borclar (+) və ödənişlər (−), son əməliyyatlar yuxarıda">
        <Table head={["Tarix", "Əməliyyat", "Borc (+)", "Ödəniş (−)", "Qalıq"]} empty={statement.length === 0 ? "Hələ əməliyyat yoxdur." : undefined}>
          {statement.map((e, i) => (
            <tr key={i}>
              <Td>{formatDate(e.date, locale)}</Td>
              <td className="px-3 py-2 text-neutral-700">{e.label}</td>
              <Td right>{e.debit ? money(e.debit) : ""}</Td>
              <Td right>{e.credit ? <span className="text-green-700">{money(e.credit)}</span> : ""}</Td>
              <Td right><span className="font-medium">{money(e.balance ?? 0)}</span></Td>
            </tr>
          ))}
        </Table>
      </Card>

      <section className="grid gap-4 xl:grid-cols-2">
        {can(k.openingPerm) && (
          <Card title="Köhnə borc əlavə et" help="Dəftərdə qalan, AgroPilot-dan əvvəlki borc. Satış və ya anbar qalığına təsir etmir.">
            <OpeningDebtForm kind={kind} slug={slug} id={id} today={today} currency={ctx.currency} />
          </Card>
        )}
        {can("contacts.write") && (
          <Card title="Məlumatları dəyiş">
            <PartyEditForm kind={kind} slug={slug} party={{ id, name: p.name, phone: p.phone, email: p.email, address: p.address, notes: p.notes }} />
          </Card>
        )}
      </section>
    </div>
  );
}
