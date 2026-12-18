import type { BillingOrg } from "@/lib/admin-billing";
import { AdminShell, phoneDigits } from "@/components/admin-shell";
import { Card, Table, Td, Badge, Field, Select } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { businessConfig } from "@/config/business-types";
import { PLANS, PAID_PLANS, METHODS, billingStatus, monthlyAmount, azn, fmtDate, type PlanKey } from "@/lib/billing";
import { recordBillingPayment, updateSubscription, deleteBillingPayment } from "@/app/admin/billing-actions";

const planOptions = (keys: PlanKey[]) =>
  keys.map((k) => ({ value: k, label: PLANS[k].price ? `${PLANS[k].label} — ${azn(PLANS[k].price!)}/ay` : PLANS[k].label }));

export function AdminBillingOrgView({ o, today, email }: { o: BillingOrg; today: string; email: string }) {
  const b = { today };
  const st = billingStatus(o, b.today);
  const wa = phoneDigits(o.contact_phone);
  const nextPlan: PlanKey = o.plan === "trial" ? "starter" : o.plan;
  const price = monthlyAmount({ ...o, plan: nextPlan }) || PLANS.starter.price!;

  return (
    <AdminShell email={email} active="billing" sub={`bu gün: ${fmtDate(b.today)}`}>
      <div>
        <a href="/admin/billing" className="text-sm text-green-700 hover:underline">← Bütün bizneslər</a>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{o.name}</h1>
          <Badge tone={st.tone}>{st.label}</Badge>
          <a href={`/admin/notices?org=${o.id}`} className="ml-auto rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-100" data-testid="billing-notify">Ödəniş xəbərdarlığı göndər</a>
        </div>
        <p className="mt-1 text-sm text-neutral-500">
          {o.business_type ? businessConfig(o.business_type).short : "—"}{o.region ? ` · ${o.region}` : ""} · qeydiyyat {fmtDate(o.created_at)}
          {o.owner_email ? ` · ${o.owner_email}` : ""}
          {o.contact_phone ? <> · {o.contact_phone}{wa && <> · <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="text-green-700 hover:underline">WhatsApp</a></>}</> : null}
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Info label="Plan" value={PLANS[o.plan].label} />
        <Info label="Aylıq məbləğ" value={monthlyAmount(o) ? azn(monthlyAmount(o)) : "—"} />
        <Info label={o.paid_until ? "Ödənilib" : "Sınaq bitir"} value={st.key === "free" ? "Müddətsiz" : fmtDate(st.until)} />
        <Info label="Cəmi ödəyib" value={azn(Number(o.total_paid))} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Ödəniş qəbul et" help={`Pul daxil olanda yazın. Dövr ${o.paid_until || o.trial_ends_on >= b.today ? `${fmtDate(o.paid_until ?? o.trial_ends_on)} tarixindən sonrakı gündən` : "ödəniş günündən"} başlayır və ay sayı qədər uzanır.`}>
          <ActionForm action={recordBillingPayment} submitLabel="Ödənişi yaz">
            <input type="hidden" name="org" value={o.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Plan" name="plan" options={planOptions(PAID_PLANS)} defaultValue={nextPlan} required />
              <Field label="Neçə ay" name="months" type="number" min="1" step="1" defaultValue="1" required />
              <Field label="Məbləğ, ₼" name="amount" type="text" defaultValue={String(price)} required />
              <Field label="Ödəniş tarixi" name="paidOn" type="date" defaultValue={b.today} required />
              <Select label="Üsul" name="method" options={Object.entries(METHODS).map(([value, label]) => ({ value, label }))} defaultValue="bank" />
              <Field label="Qeyd" name="note" maxLength={500} placeholder="Qəbz №, kim ödədi…" />
            </div>
          </ActionForm>
        </Card>

        <Card title="Abunəni düzəlt" help="Planı, xüsusi qiyməti, sınaq müddətini və ya ödəniş tarixini əl ilə dəyişin (məs. sınağı uzatmaq üçün).">
          <ActionForm action={updateSubscription} submitLabel="Yadda saxla" variant="outline">
            <input type="hidden" name="org" value={o.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Plan" name="plan" options={planOptions(["trial", ...PAID_PLANS])} defaultValue={o.plan} />
              <Field label="Xüsusi aylıq qiymət, ₼ (boş = plan qiyməti)" name="price" defaultValue={o.monthly_price != null ? String(o.monthly_price) : ""} />
              <Field label="Sınaq bitir" name="trialEndsOn" type="date" defaultValue={o.trial_ends_on} required />
              <Field label="Ödənilib (tarixə qədər)" name="paidUntil" type="date" defaultValue={o.paid_until ?? ""} />
            </div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-neutral-700">Daxili qeyd</span>
              <textarea name="notes" rows={2} maxLength={1000} defaultValue={o.notes ?? ""}
                className="app-control w-full rounded-lg border px-3 py-3 text-base outline-none transition focus:ring-2 focus:ring-primary/20" />
            </label>
          </ActionForm>
        </Card>
      </div>

      <Card title="Ödəniş tarixçəsi" help="Səhv yazılan ödənişi silmək olar (yalnız sonuncunu) — ödəniş tarixi əvvəlki vəziyyətə qayıdır.">
        <Table head={["Tarix", "Məbləğ", "Plan", "Dövr", "Üsul", "Qeyd", ""]} empty={o.payments.length ? undefined : "Hələ ödəniş yoxdur."}>
          {o.payments.map((p, i) => (
            <tr key={p.id}>
              <Td>{fmtDate(p.paid_on)}</Td>
              <Td right>{azn(Number(p.amount))}</Td>
              <Td>{PLANS[p.plan]?.label ?? p.plan} · {p.months} ay</Td>
              <Td>{fmtDate(p.period_from)} – {fmtDate(p.period_to)}</Td>
              <Td>{METHODS[p.method] ?? p.method}</Td>
              <Td>{p.note ?? ""}</Td>
              <Td>
                {i === 0 && (
                  <ActionForm action={deleteBillingPayment} submitLabel="Sil" variant="danger" bare className="inline"
                    confirm={`${azn(Number(p.amount))} ödənişi silinsin? Ödəniş tarixi əvvəlki vəziyyətə qayıdacaq.`}>
                    <input type="hidden" name="id" value={p.id} />
                  </ActionForm>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </AdminShell>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <p className="text-sm text-neutral-500">{label}</p>
      <p className="mt-1 text-xl font-semibold text-neutral-900">{value}</p>
    </div>
  );
}
