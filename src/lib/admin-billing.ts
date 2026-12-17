import type { PlanKey } from "@/lib/billing";

export type BillingPayment = {
  id: string; amount: number; paid_on: string; months: number; plan: PlanKey; period_from: string; period_to: string;
  method: string; note: string | null; created_at: string;
};
export type BillingOrg = {
  id: string; name: string; slug: string; created_at: string; business_type: string | null; region: string | null;
  contact_phone: string | null; owner_email: string | null;
  plan: PlanKey; monthly_price: number | null; trial_ends_on: string; paid_until: string | null; notes: string | null;
  total_paid: number; payments: BillingPayment[];
};
export type BillingData = { today: string; settings: { phone?: string; instructions?: string } | null; organizations: BillingOrg[] };
