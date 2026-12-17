/** Maps database / RPC errors to dictionary keys (never leak raw SQL errors to users). */
export function mapDbError(e: { message?: string; code?: string } | null | undefined): string {
  const m = e?.message ?? "";
  if (/^err\.[a-z_]+$/.test(m) && m !== "err.harvest_before_planting") return m;
  if (m.includes("already have an organization")) return "err.org_exists";
  if (m.includes("Invitation is no longer valid")) return "err.invite_invalid";
  if (m.includes("different e-mail")) return "err.invite_email";
  if (m.includes("higher than your own") || m.includes("equal or higher rank") || m.includes("your own role")) return "err.role_rank";
  if (m.includes("at least one owner")) return "err.last_owner";
  if (m.includes("Credit sale needs a customer")) return "err.credit_needs_customer";
  if (m.includes("Due date before sale date")) return "err.due_before_date";
  if (m.includes("Too many open invitations")) return "err.invite_limit";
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
