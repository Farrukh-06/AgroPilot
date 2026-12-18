import type { NoticeKind } from "@/lib/notices";

export type AdminUserOrg = { id: string; name: string; slug: string; role: string; members: number };
export type AdminUser = {
  id: string; email: string; name: string | null; created_at: string; last_sign_in_at: string | null;
  confirmed: boolean; is_admin: boolean; orgs: AdminUserOrg[];
};
export type AdminNotice = {
  id: string; org_id: string | null; org: string | null; kind: NoticeKind; title: string; body: string;
  expires_on: string | null; created_at: string; reads: number;
};
export type AdminUsersData = { users: AdminUser[]; notices: AdminNotice[] };

/** Every business once (labelled with its owner's email), for the notice form. */
export function businessesOf(users: AdminUser[]) {
  const m = new Map<string, { name: string; owner?: string }>();
  for (const u of users) for (const o of u.orgs) {
    const cur = m.get(o.id) ?? { name: o.name };
    if (o.role === "owner" && !cur.owner) cur.owner = u.email;
    m.set(o.id, cur);
  }
  return [...m].map(([value, b]) => ({ value, label: b.owner ? `${b.name} — ${b.owner}` : b.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "az"));
}
