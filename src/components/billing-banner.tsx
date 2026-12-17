import { billingStatus, fmtDate, type BillingStatus, type Subscription } from "@/lib/billing";

/** Owner / admin warning when the trial or paid period ends within 5 days or has ended. Nothing is blocked. */
export function BillingBanner({ sub, today, settingsHref }: { sub: Subscription | null; today: string; settingsHref: string }) {
  if (!sub) return null;
  const st: BillingStatus = billingStatus(sub, today);
  let text = "";
  if (st.key === "expired") text = `${sub.paid_until ? "Abunə müddəti" : "Sınaq müddəti"} ${fmtDate(st.until)} tarixində bitib. Məlumatlarınız qorunur — davam etmək üçün ödəniş edin.`;
  else if (st.key === "trial" && st.days <= 5) text = st.days === 0 ? "Pulsuz sınaq müddəti bu gün bitir." : `Pulsuz sınaq müddətinin bitməsinə ${st.days} gün qalıb (${fmtDate(st.until)}).`;
  else if (st.key === "due_soon") text = st.days === 0 ? "Abunəniz bu gün bitir." : `Abunəniz ${fmtDate(st.until)} tarixində bitir (${st.days} gün qalıb).`;
  if (!text) return null;
  const red = st.key === "expired";
  return (
    <div role="status" data-testid="billing-banner"
      className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${red ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
      <span>{text}</span>
      <a href={settingsHref} className={`shrink-0 rounded-lg px-3 py-1.5 font-medium text-white ${red ? "bg-red-600 hover:bg-red-700" : "bg-amber-600 hover:bg-amber-700"}`}>Necə ödəmək olar</a>
    </div>
  );
}
