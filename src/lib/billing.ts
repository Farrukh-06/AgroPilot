/** Manual billing: plans, prices and the status a business is in on a given day. */

export type PlanKey = "trial" | "starter" | "pro" | "custom" | "free";
export const PLANS: Record<PlanKey, { label: string; price: number | null; paid: boolean }> = {
  trial: { label: "Sınaq", price: null, paid: false },
  starter: { label: "Starter", price: 129, paid: true },
  pro: { label: "Pro", price: 229, paid: true },
  custom: { label: "Fərdi", price: null, paid: true },
  free: { label: "Pulsuz (hədiyyə)", price: 0, paid: true },
};
export const PAID_PLANS: PlanKey[] = ["starter", "pro", "custom", "free"];
export const METHODS: Record<string, string> = { bank: "Bank köçürməsi", cash: "Nağd", card: "Kart", other: "Digər" };

export type Subscription = { plan: PlanKey; monthly_price: number | null; trial_ends_on: string; paid_until: string | null };

export type BillingStatus =
  | { key: "free"; label: string; tone: "green"; days: null; until: null }
  | { key: "active"; label: string; tone: "green"; days: number; until: string }
  | { key: "due_soon"; label: string; tone: "amber"; days: number; until: string }
  | { key: "trial"; label: string; tone: "amber" | "neutral"; days: number; until: string }
  | { key: "expired"; label: string; tone: "red"; days: number; until: string };

const DAY = 864e5;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
export const fmtDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "—");

/** Days left are counted inclusive of the last paid day (paid until today = 0 days left, still active). */
export function billingStatus(s: Subscription, today: string): BillingStatus {
  if (s.plan === "free") return { key: "free", label: "Pulsuz", tone: "green", days: null, until: null };
  if (s.paid_until && s.paid_until >= today) {
    const days = daysBetween(today, s.paid_until);
    return days <= 5
      ? { key: "due_soon", label: `Ödəniş ${days === 0 ? "bu gün" : `${days} gün sonra`}`, tone: "amber", days, until: s.paid_until }
      : { key: "active", label: "Ödənilib", tone: "green", days, until: s.paid_until };
  }
  if (s.trial_ends_on >= today) {
    const days = daysBetween(today, s.trial_ends_on);
    return { key: "trial", label: `Sınaq · ${days} gün`, tone: days <= 3 ? "amber" : "neutral", days, until: s.trial_ends_on };
  }
  const end = s.paid_until && s.paid_until > s.trial_ends_on ? s.paid_until : s.trial_ends_on;
  const days = daysBetween(end, today);
  return { key: "expired", label: `Gecikir · ${days} gün`, tone: "red", days, until: end };
}

/** Monthly amount this business pays (custom price, else the plan's list price). */
export function monthlyAmount(s: Subscription): number {
  if (s.plan === "trial" || s.plan === "free") return 0;
  return Number(s.monthly_price ?? PLANS[s.plan].price ?? 0);
}

export const azn = (n: number) => {
  const [i, d] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "−" : ""}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${d} ₼`;
};
