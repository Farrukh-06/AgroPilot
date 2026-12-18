import { AdminShell } from "@/components/admin-shell";
import { Card, Badge } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { deleteUser } from "@/app/admin/user-actions";
import type { AdminUsersData } from "@/lib/admin-users";

const TZ = "Asia/Baku";
const when = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("az", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso)) : "heç vaxt";
const ROLE: Record<string, string> = { owner: "Sahibkar", admin: "Admin", manager: "Menecer", staff: "İşçi", viewer: "Baxış" };

export function AdminUsersView({ data, email }: { data: AdminUsersData; email: string }) {
  const users = data.users;
  return (
    <AdminShell email={email} active="users" sub={`${users.length} hesab · vaxt Bakı ilə`}>
      <Card title="Hesablar" help="Hesabı silmək geri qaytarılmır. Hesabın tək olduğu biznes bütün məlumatları ilə silinir; başqa üzvləri olan biznesdən isə yalnız üzvlük çıxarılır.">
        <ul className="divide-y divide-neutral-100" data-testid="admin-users">
          {users.map((u) => (
            <li key={u.id} className="py-4" data-testid="admin-user">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900">
                    {u.email}
                    {u.is_admin && <span className="ml-2"><Badge tone="green">Admin</Badge></span>}
                    {!u.confirmed && <span className="ml-2"><Badge tone="amber">E-poçt təsdiqlənməyib</Badge></span>}
                  </p>
                  <p className="text-sm text-neutral-500">{u.name ?? "—"} · qeydiyyat {when(u.created_at)} · son giriş {when(u.last_sign_in_at)}</p>
                  <p className="mt-1 text-sm text-neutral-700">
                    {u.orgs.length === 0 ? <span className="text-amber-700">Biznes qurmayıb</span> : u.orgs.map((o, i) => (
                      <span key={o.id}>{i > 0 && ", "}<b>{o.name}</b> <span className="text-neutral-500">({ROLE[o.role] ?? o.role}{o.members > 1 ? `, ${o.members} üzv` : ""})</span></span>
                    ))}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {u.orgs.map((o) => (
                    <a key={o.id} href={`/admin/notices?org=${o.id}`} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                      Xəbərdarlıq{u.orgs.length > 1 ? ` · ${o.name}` : ""}
                    </a>
                  ))}
                </div>
              </div>
              {!u.is_admin && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-medium text-red-700 hover:underline">Hesabı sil</summary>
                  <div className="mt-3 max-w-xl rounded-xl border border-red-200 bg-red-50/50 p-4">
                    <ul className="mb-3 list-disc space-y-1 pl-5 text-sm text-red-900">
                      {u.orgs.filter((o) => o.members <= 1).map((o) => <li key={o.id}><b>{o.name}</b> biznesi bütün məlumatları (anbar, satış, xərc…) ilə silinəcək.</li>)}
                      {u.orgs.filter((o) => o.members > 1).map((o) => <li key={o.id}><b>{o.name}</b> biznesindən üzvlüyü çıxarılacaq (biznes qalır).</li>)}
                      <li>Hesab silinəcək və bu e-poçtla daxil olmaq mümkün olmayacaq.</li>
                    </ul>
                    <ActionForm action={deleteUser} submitLabel="Hesabı birdəfəlik sil" variant="danger"
                      confirm={`${u.email} hesabı silinsin? Bu geri qaytarılmır.`}>
                      <input type="hidden" name="id" value={u.id} />
                      <label className="block">
                        <span className="mb-1 block text-sm font-medium text-neutral-700">Təsdiq üçün e-poçtu yazın: <b>{u.email}</b></span>
                        <input name="confirmEmail" required autoComplete="off" spellCheck={false}
                          className="app-control w-full rounded-lg border px-3 py-3 text-base outline-none transition focus:ring-2 focus:ring-red-200" />
                      </label>
                    </ActionForm>
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </AdminShell>
  );
}
