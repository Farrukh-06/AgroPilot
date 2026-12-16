/** Maps database / RPC errors to dictionary keys (never leak raw SQL errors to users). */
export function mapDbError(e: { message?: string; code?: string } | null | undefined): string {
  const m = e?.message ?? "";
  if (m.includes("Insufficient stock")) return "err.insufficient_stock";
  if (m.includes("Payment exceeds")) return "err.overpay";
  if (m.includes("Paid amount exceeds")) return "err.paid_exceeds";
  if (m.includes("expiry date mismatch")) return "err.expiry_mismatch";
  if (m.includes("Organization limit")) return "err.limit";
  if (m.includes("Not allowed") || m.includes("row-level security") || e?.code === "42501") return "err.not_allowed";
  if (m.includes("not found") || m.includes("Not found")) return "err.not_found";
  if (m.includes("Add at least one item")) return "err.no_items";
  if (m.includes("different warehouses")) return "err.same_warehouse";
  if (m === "err.harvest_before_planting") return "err.out_of_range";
  if (e?.code === "23514") return "err.out_of_range";
  if (e?.code === "23503") return "err.in_use";
  if (e?.code === "23505") return "err.duplicate";
  return "err.generic";
}
