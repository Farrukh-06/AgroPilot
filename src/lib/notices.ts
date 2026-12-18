import type { SupabaseClient } from "@supabase/supabase-js";

export type NoticeKind = "payment" | "warning" | "info";
export type Notice = {
  id: string; organization_id: string | null; kind: NoticeKind; title: string; body: string;
  expires_on: string | null; created_at: string; read: boolean;
};

export const NOTICE_KINDS: Record<NoticeKind, { label: string; tone: "amber" | "red" | "neutral" }> = {
  payment: { label: "Ödəniş", tone: "amber" },
  warning: { label: "Xəbərdarlıq", tone: "red" },
  info: { label: "Məlumat", tone: "neutral" },
};

/**
 * Notices from AgroPilot for this business (and the ones sent to every business) that have not expired.
 * Payment notices are only for people who handle the subscription (owner / admin).
 */
export async function activeNotices(s: SupabaseClient, orgId: string, userId: string, today: string, canBill: boolean): Promise<Notice[]> {
  const { data } = await s.from("platform_notices")
    .select("id,organization_id,kind,title,body,expires_on,created_at")
    .or(`organization_id.is.null,organization_id.eq.${orgId}`)
    .order("created_at", { ascending: false }).limit(20);
  const list = ((data ?? []) as Omit<Notice, "read">[])
    .filter((n) => !n.expires_on || n.expires_on >= today)
    .filter((n) => n.kind !== "payment" || canBill);
  if (!list.length) return [];
  const { data: reads } = await s.from("platform_notice_reads").select("notice_id").eq("user_id", userId).in("notice_id", list.map((n) => n.id));
  const seen = new Set(((reads ?? []) as { notice_id: string }[]).map((r) => r.notice_id));
  return list.map((n) => ({ ...n, read: seen.has(n.id) }));
}
