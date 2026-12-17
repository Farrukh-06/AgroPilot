import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, phoneDigits } from "@/components/admin-shell";
import { Card, StatCard, Table, Td, Badge, Field } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { businessConfig } from "@/config/business-types";
import { PLANS, METHODS, billingStatus, monthlyAmount, azn, fmtDate } from "@/lib/billing";
import type { BillingData } from "@/lib/admin-billing";
import { updateBillingSettings } from "../billing-actions";

export const metadata: Metadata = { title: "AgroPilot · Abunə və ödənişlər", robots: { index: false, follow: false } };

const ORDER = { expired: 0, due_soon: 1, trial: 2, active: 3, free: 4 } as const;

export default async function BillingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_billing");
  if (error || !data) notFound();
  const b = data as BillingData;
  const today = b.today;
  const month = today.slice(0, 7);

  const rows = b.organizations.map((o) => ({ o, st: billingStatus(o, today) }))
    .sort((x, y) => ORDER[x.st.key] - ORDER[y.st.key] || (x.st.days ?? 0) - (y.st.days ?? 0));
  const paying = rows.filter((r) => r.st.key === "active" || r.st.key === "due_soon");
  const mrr = paying.reduce((a, r) => a + monthlyAmount(r.o), 0);
  const payments = b.organizations.flatMap((o) => o.payments.map((p) => ({ ...p, org: o })))
    .sort((x, y) => y.created_at.localeCompare(x.created_at));
  const thisMonth = payments.filter((p) => p.paid_on.startsWith(month)).reduce((a, p) => a + Number(p.amount), 0);
  const total = payments.reduce((a, p) => a + Number(p.amount), 0);
  const late = rows.filter((r) => r.st.key === "expired");
  const trial = rows.filter((r) => r.st.key === "trial");

  const reminder = (r: (typeof rows)[number]) => {
    const amt = monthlyAmount(r.o) || PLANS.starter.price!;
    const when = r.st.key === "expired" ? `${fmtDate(r.st.until)} tarixində bitib` : r.st.key === "trial" ? `sınaq müddəti ${fmtDate(r.st.until)} tarixində bitir` : `${fmtDate(r.st.until)} tarixinə qədər ödənilib`;
    return `Salam! AgroPilot (${r.o.name}): abunəniz ${when}. Aylıq ödəniş: ${azn(amt)}.${b.settings?.instructions ? ` ${b.settings.instructions}` : ""}`;
  };

  return (
    <AdminShell email={user.email ?? ""} active="billing" sub={`bu gün: ${fmtDate(today)}`}>
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Aylıq gəlir (ödəyənlər)" value={azn(mrr)} />
        <StatCard label="Ödəyən biznes" value={String(paying.length)} />
        <StatCard label="Gecikən / sınağı bitən" value={String(late.length)} tone={late.length ? "warn" : undefined} />
        <StatCard label="Sınaqda" value={String(trial.length)} />
        <StatCard label="Bu ay daxil olub" value={azn(thisMonth)} />
        <StatCard label="Cəmi daxil olub" value={azn(total)} />
      </section>

      <Card title="Bizneslər" help="Əvvəlcə gecikənlər, sonra ödənişi yaxınlaşanlar. Ödənişi yazmaq üçün biznesi açın.">
        <Table head={["Biznes", "Plan", "Vəziyyət", "Ödənilib / sınaq", "Aylıq", "Cəmi ödəyib", "Əlaqə", ""]}>
          {rows.map((r) => {
            const wa = phoneDigits(r.o.contact_phone);
            return (
              <tr key={r.o.id}>
                <Td>
                  <a href={`/admin/billing/${r.o.id}`} className="font-medium text-neutral-900 hover:underline">{r.o.name}</a>
                  <p className="text-xs text-neutral-500">{r.o.business_type ? businessConfig(r.o.business_type).short : "—"} · {fmtDate(r.o.created_at)}</p>
                </Td>
                <Td>{PLANS[r.o.plan].label}</Td>
                <Td><Badge tone={r.st.tone}>{r.st.label}</Badge></Td>
                <Td>{r.st.key === "free" ? "—" : fmtDate(r.st.until)}</Td>
                <Td right>{monthlyAmount(r.o) ? azn(monthlyAmount(r.o)) : "—"}</Td>
                <Td right>{Number(r.o.total_paid) ? azn(Number(r.o.total_paid)) : "—"}</Td>
                <Td>
                  <span className="block max-w-[190px] truncate text-xs text-neutral-600" title={r.o.owner_email ?? ""}>{r.o.owner_email ?? "—"}</span>
                  {wa && r.st.key !== "active" && r.st.key !== "free" && (
                    <a href={`https://wa.me/${wa}?text=${encodeURIComponent(reminder(r))}`} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-green-700 hover:underline">WhatsApp xatırlatma</a>
                  )}
                </Td>
                <Td><a href={`/admin/billing/${r.o.id}`} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-50">Aç</a></Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Son ödənişlər">
          <Table head={["Tarix", "Biznes", "Məbləğ", "Dövr", "Üsul"]} empty={payments.length ? undefined : "Hələ ödəniş yazılmayıb."}>
            {payments.slice(0, 20).map((p) => (
              <tr key={p.id}>
                <Td>{fmtDate(p.paid_on)}</Td>
                <Td><a href={`/admin/billing/${p.org.id}`} className="hover:underline">{p.org.name}</a></Td>
                <Td right>{azn(Number(p.amount))}</Td>
                <Td>{fmtDate(p.period_from)} – {fmtDate(p.period_to)}</Td>
                <Td>{METHODS[p.method] ?? p.method}</Td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Müştərilərə göstərilən ödəniş məlumatı" help="Bizneslər bunu Tənzimləmələr → Abunə bölməsində və müddət bitəndə xəbərdarlıqda görür.">
          <ActionForm action={updateBillingSettings} submitLabel="Yadda saxla" variant="outline">
            <Field label="Əlaqə telefonu (WhatsApp)" name="phone" defaultValue={b.settings?.phone ?? ""} maxLength={40} placeholder="+994 50 000 00 00" />
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-neutral-700">Ödəniş qaydası</span>
              <textarea name="instructions" rows={4} maxLength={1000} defaultValue={b.settings?.instructions ?? ""}
                placeholder="Məs.: Bank köçürməsi — VÖEN …, hesab …; və ya kartla: 4169 …"
                className="app-control w-full rounded-lg border px-3 py-3 text-base outline-none transition focus:ring-2 focus:ring-primary/20" />
            </label>
          </ActionForm>
        </Card>
      </div>
    </AdminShell>
  );
}
