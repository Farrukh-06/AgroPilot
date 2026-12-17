import type { createClient } from "@/lib/supabase/server";
import { num, type Row } from "@/lib/inventory-data";

export type PartyKind = "customer" | "supplier";
type Supa = Awaited<ReturnType<typeof createClient>>;

export const PARTY = {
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

export type LedgerEntry = { date: string; label: string; debit: number; credit: number; sort: string; balance: number; method?: string; notes?: string | null };

const METHOD: Record<string, string> = { cash: "nağd", bank: "bank", other: "digər" };

/**
 * A customer's or supplier's documents and account statement.
 * Entries are oldest first with a running balance, computed backwards from the true
 * outstanding amount so it stays right even when older history is cut off.
 */
export async function loadPartyLedger(s: Supa, kind: PartyKind, id: string, outstanding: number, limit = 300) {
  const k = PARTY[kind];
  const fkHint = kind === "customer" ? "sales!payments_organization_id_sale_id_fkey!inner(customer_id)" : "purchases!payments_organization_id_purchase_id_fkey!inner(supplier_id)";
  const [docsR, payR] = await Promise.all([
    s.from(k.docs).select(`id,${k.docDate},due_date,total_amount,paid_amount,outstanding_amount,is_opening`).eq(k.docFk, id).order(k.docDate, { ascending: false }).limit(limit),
    s.from("payments").select(`id,amount,paid_on,method,notes,created_at,${fkHint}`).eq(kind === "customer" ? "sales.customer_id" : "purchases.supplier_id", id).order("paid_on", { ascending: false }).limit(limit),
  ]);
  const docs = (docsR.data ?? []) as Row[];
  // One lump-sum payment is stored as one row per settled document (same transaction time):
  // merge those back so the statement shows the amount the person actually paid.
  const pays = Object.values(((payR.data ?? []) as Row[]).reduce<Record<string, Row>>((acc, x) => {
    const key = `${x.created_at}|${x.paid_on}|${x.method}|${x.notes ?? ""}`;
    acc[key] = acc[key] ? { ...acc[key], amount: num(acc[key].amount) + num(x.amount) } : { ...x };
    return acc;
  }, {}));
  const entries: LedgerEntry[] = [
    ...docs.map((d) => ({ date: d[k.docDate] as string, label: d.is_opening ? "Əvvəlki borc" : k.docLabel, debit: num(d.total_amount), credit: 0, sort: `${d[k.docDate]}-0`, balance: 0 })),
    ...pays.map((x) => ({
      date: x.paid_on as string, label: `${k.payLabel}${METHOD[x.method] ? ` (${METHOD[x.method]})` : ""}${x.notes ? ` · ${x.notes}` : ""}`,
      debit: 0, credit: num(x.amount), sort: `${x.paid_on}-1-${x.created_at}`, balance: 0, method: x.method, notes: x.notes,
    })),
  ].sort((a, b) => a.sort.localeCompare(b.sort));
  let bal = outstanding;
  for (let i = entries.length - 1; i >= 0; i--) { entries[i].balance = bal; bal -= entries[i].debit - entries[i].credit; }
  return { docs, entries };
}
