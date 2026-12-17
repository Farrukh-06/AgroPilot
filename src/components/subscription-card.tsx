import { createClient } from "@/lib/supabase/server";
import { Card, Badge, Table, Td } from "@/components/ui";
import { phoneDigits } from "@/components/admin-shell";
import { PLANS, METHODS, billingStatus, monthlyAmount, azn, fmtDate, type Subscription } from "@/lib/billing";

/** Settings → "Abunə": plan, paid-until date, how to pay and the payment history (owners / admins). */
export async function SubscriptionCard({ orgId, orgName, timezone }: { orgId: string; orgName: string; timezone: string }) {
  const s = await createClient();
  const [subR, payR, contactR] = await Promise.all([
    s.from("organization_subscriptions").select("plan, monthly_price, trial_ends_on, paid_until").eq("organization_id", orgId).maybeSingle(),
    s.from("billing_payments").select("id, amount, paid_on, months, plan, period_from, period_to, method").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(24),
    s.rpc("billing_contact"),
  ]);
  const sub = subR.data as Subscription | null;
  if (!sub) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  const st = billingStatus(sub, today);
  const contact = (contactR.data ?? {}) as { phone?: string; instructions?: string };
  const wa = phoneDigits(contact.phone);
  const pays = (payR.data ?? []) as { id: string; amount: number; paid_on: string; months: number; plan: string; period_from: string; period_to: string; method: string }[];
  const amount = monthlyAmount(sub);
  const msg = `Salam! AgroPilot abunəsi üçün yazıram: ${orgName}.`;

  return (
    <section id="abune" className="scroll-mt-6">
      <Card title="Abunə">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Item label="Plan" value={PLANS[sub.plan].label} />
          <Item label="Vəziyyət" value={<Badge tone={st.tone}>{st.key === "active" ? "Aktiv" : st.key === "expired" ? "Müddət bitib" : st.label}</Badge>} />
          <Item label={sub.plan === "trial" || (!sub.paid_until && st.key !== "free") ? "Sınaq bitir" : "Ödənilib (tarixə qədər)"} value={st.key === "free" ? "Müddətsiz" : fmtDate(st.until)} />
          <Item label="Aylıq məbləğ" value={amount ? azn(amount) : sub.plan === "trial" ? `${azn(PLANS.starter.price!)}-dan` : "—"} />
        </div>

        {st.key !== "free" && (
          <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700">
            <p className="font-medium text-neutral-900">Necə ödəmək olar</p>
            <p className="mt-1 whitespace-pre-line">{contact.instructions || "Ödəniş üçün bizimlə əlaqə saxlayın."}</p>
            {(contact.phone || wa) && (
              <p className="mt-2">
                {contact.phone}
                {wa && <> · <a href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer" className="font-medium text-green-700 hover:underline">WhatsApp-da yazın</a></>}
              </p>
            )}
            <p className="mt-2 text-neutral-500">Ödəniş daxil olandan sonra müddət uzadılır. Müddət bitsə belə məlumatlarınız silinmir.</p>
          </div>
        )}

        {pays.length > 0 && (
          <div className="mt-4">
            <Table head={["Tarix", "Məbləğ", "Dövr", "Üsul"]}>
              {pays.map((p) => (
                <tr key={p.id}>
                  <Td>{fmtDate(p.paid_on)}</Td>
                  <Td right>{azn(Number(p.amount))}</Td>
                  <Td>{fmtDate(p.period_from)} – {fmtDate(p.period_to)} ({p.months} ay)</Td>
                  <Td>{METHODS[p.method] ?? p.method}</Td>
                </tr>
              ))}
            </Table>
          </div>
        )}
      </Card>
    </section>
  );
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <div className="mt-1 text-base font-semibold text-neutral-900">{value}</div>
    </div>
  );
}
