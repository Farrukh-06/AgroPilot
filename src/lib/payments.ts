import type { createClient } from "@/lib/supabase/server";
import { num, type Row } from "@/lib/inventory-data";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type PaymentKind = "customer_receipt" | "supplier_payment";
export type PaymentRow = {
  key: string; paidOn: string; createdAt: string; kind: PaymentKind; method: string; notes: string | null; amount: number;
  /** Customer or supplier id; null for a walk-in sale paid on the spot. */
  partyId: string | null; partyName: string; docs: number;
  /** One payment row of the group; cancelling it cancels the whole lump-sum payment. */
  id: string;
};

const PAGE = 1000;
const CAP = 20000;

/**
 * Payments in a period, newest first. One lump-sum payment is stored as one row per settled
 * sale or purchase (same transaction time), so those rows are merged back into the amount the
 * person actually paid or received.
 */
export async function loadPayments(s: Supa, from: string, to: string): Promise<PaymentRow[]> {
  const raw: Row[] = [];
  for (let i = 0; i < CAP; i += PAGE) {
    const { data, error } = await s.from("payments")
      .select("id,kind,amount,paid_on,method,notes,created_at,sale_id,purchase_id,sales!payments_organization_id_sale_id_fkey(customer_id),purchases!payments_organization_id_purchase_id_fkey(supplier_id)")
      .gte("paid_on", from).lte("paid_on", to)
      .order("paid_on", { ascending: false }).order("created_at", { ascending: false }).order("id")
      .range(i, i + PAGE - 1);
    if (error) throw error;
    raw.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE) break;
  }
  const [cR, sR] = await Promise.all([
    s.from("customers").select("id,name").limit(5000),
    s.from("suppliers").select("id,name").limit(5000),
  ]);
  const cust = new Map(((cR.data ?? []) as Row[]).map((x) => [x.id as string, x.name as string]));
  const supp = new Map(((sR.data ?? []) as Row[]).map((x) => [x.id as string, x.name as string]));

  const out = new Map<string, PaymentRow>();
  for (const x of raw) {
    const kind = x.kind as PaymentKind;
    const partyId = (kind === "customer_receipt" ? (x.sales as Row | null)?.customer_id : (x.purchases as Row | null)?.supplier_id) ?? null;
    const partyName = partyId
      ? (kind === "customer_receipt" ? cust.get(partyId) : supp.get(partyId)) ?? "—"
      : kind === "customer_receipt" ? "Pərakəndə müştəri" : "—";
    const key = `${kind}|${partyId ?? ""}|${x.created_at}|${x.paid_on}|${x.method}|${x.notes ?? ""}`;
    const cur = out.get(key);
    if (cur) { cur.amount += num(x.amount); cur.docs += 1; }
    else out.set(key, { key, paidOn: x.paid_on, createdAt: x.created_at, kind, method: x.method, notes: x.notes ?? null, amount: num(x.amount), partyId, partyName, docs: 1, id: x.id });
  }
  return [...out.values()];
}
