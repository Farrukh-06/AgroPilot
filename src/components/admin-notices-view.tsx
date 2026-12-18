import { AdminShell } from "@/components/admin-shell";
import { Card, Badge } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { NoticeForm } from "@/components/admin-notice-form";
import { deleteNotice } from "@/app/admin/user-actions";
import { businessesOf, type AdminUsersData } from "@/lib/admin-users";
import { NOTICE_KINDS } from "@/lib/notices";

const TZ = "Asia/Baku";
const when = (iso: string) => new Intl.DateTimeFormat("az", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));
const fmt = (d: string) => d.split("-").reverse().join(".");

export function AdminNoticesView({ data, email, preselect }: { data: AdminUsersData; email: string; preselect?: string }) {
  const businesses = businessesOf(data.users);
  return (
    <AdminShell email={email} active="notices">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Xəbərdarlıq göndər" help="İstifadəçi tətbiqə girəndə pəncərə kimi açılır («Oxudum» basana qədər) və icmal səhifəsindəki «Xəbərdarlıqlar» blokunda qalır. Ödəniş xəbərdarlıqlarını yalnız sahibkar və adminlər görür.">
          <NoticeForm businesses={businesses} preselect={preselect} />
        </Card>

        <Card title="Göndərilənlər" help="«Oxuyub» — pəncərəni bağlayan istifadəçi sayı. Silinən xəbərdarlıq istifadəçilərdən də yox olur.">
          {data.notices.length === 0 ? <p className="text-sm text-neutral-500">Hələ xəbərdarlıq göndərilməyib.</p> : (
            <ul className="space-y-3" data-testid="admin-notices">
              {data.notices.map((n) => (
                <li key={n.id} className="rounded-xl border border-neutral-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-neutral-900">{n.title}</p>
                      <p className="text-xs text-neutral-500">
                        {n.org_id ? n.org ?? "—" : "Bütün bizneslər"} · {when(n.created_at)}{n.expires_on ? ` · ${fmt(n.expires_on)}-dək` : ""} · oxuyub: {n.reads}
                      </p>
                    </div>
                    <Badge tone={NOTICE_KINDS[n.kind].tone}>{NOTICE_KINDS[n.kind].label}</Badge>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm text-neutral-700">{n.body}</p>
                  <div className="mt-2 flex justify-end">
                    <ActionForm action={deleteNotice} submitLabel="Sil" variant="subtle" bare className="inline" confirm="Bu xəbərdarlıq silinsin? İstifadəçilər onu daha görməyəcək.">
                      <input type="hidden" name="id" value={n.id} />
                    </ActionForm>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </AdminShell>
  );
}
