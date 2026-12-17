// View for /admin/invites (data loading stays in the page).
import { AdminShell } from "@/components/admin-shell";
import { Card, StatCard, Table, Td, Badge, Field } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { CopyButton } from "@/components/copy-button";
import { fmtDate } from "@/lib/billing";
import { createSignupInvite, revokeSignupInvite, setRegistrationMode } from "@/app/admin/invite-actions";

export type SignupInvite = {
  id: string; code: string; note: string | null; created_at: string; expires_at: string;
  revoked_at: string | null; used_at: string | null; used_email: string | null;
  org_name: string | null; org_slug: string | null; org_id: string | null;
};
export type InvitesData = { mode: "invite" | "open"; invites: SignupInvite[] };

const day = (iso: string) => fmtDate(iso.slice(0, 10));

function state(i: SignupInvite, now: string) {
  if (i.used_at) return { key: "used", label: "İstifadə olunub", tone: "green" as const };
  if (i.revoked_at) return { key: "revoked", label: "Ləğv edilib", tone: "neutral" as const };
  if (i.expires_at < now) return { key: "expired", label: "Müddəti bitib", tone: "red" as const };
  return { key: "active", label: `Aktiv · ${day(i.expires_at)}-dək`, tone: "amber" as const };
}

export function AdminInvitesView({ d, email, origin, now }: { d: InvitesData; email: string; origin: string; now: string }) {
  const rows = d.invites.map((i) => ({ i, st: state(i, now), link: `${origin}/sign-up?invite=${i.code}` }));
  const active = rows.filter((r) => r.st.key === "active").length;
  const used = rows.filter((r) => r.st.key === "used").length;
  const share = (link: string, code: string) =>
    `https://wa.me/?text=${encodeURIComponent(`Salam! AgroPilot-a dəvətiniz hazırdır.\n\nBu linkə daxil olub hesab yaradın:\n${link}\n\nDəvət kodu: ${code}\nSualınız olsa, buraya yazın.`)}`;

  return (
    <AdminShell email={email} active="invites">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Qeydiyyat rejimi" value={d.mode === "open" ? "Hamı üçün açıq" : "Yalnız dəvətlə"} tone={d.mode === "open" ? "warn" : undefined} />
        <StatCard label="Aktiv dəvətlər" value={String(active)} />
        <StatCard label="Qoşulan bizneslər" value={String(used)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card title="Yeni dəvət" help="Müştəri WhatsApp-da yazanda dəvət yaradın və linki ona göndərin. Hər link yalnız bir biznes üçün işləyir.">
          <div data-testid="invite-create">
            <ActionForm action={createSignupInvite} submitLabel="Dəvət yarat">
              <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                <Field label="Kim üçün (qeyd)" name="note" placeholder="Məs.: Rauf Məmmədov, Masallı — 050 …" maxLength={120} />
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-neutral-700">Etibarlıdır</span>
                  <select name="days" defaultValue="14" className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
                    <option value="7">7 gün</option><option value="14">14 gün</option><option value="30">30 gün</option><option value="60">60 gün</option>
                  </select>
                </label>
              </div>
            </ActionForm>
          </div>
        </Card>

        <Card title="Qeydiyyat rejimi" help={d.mode === "open"
          ? "Hazırda hər kəs dəvətsiz qeydiyyatdan keçə bilər."
          : "Hazırda yalnız dəvət linki olanlar biznes yarada bilər. Biznes sahibinin dəvət etdiyi işçilər həmişə qoşula bilər."}>
          <ActionForm action={setRegistrationMode} variant="outline"
            submitLabel={d.mode === "open" ? "Yenidən dəvətlə et" : "Qeydiyyatı hamı üçün aç"}
            confirm={d.mode === "open" ? "Qeydiyyat yalnız dəvətlə olsun?" : "Hər kəs dəvətsiz qeydiyyatdan keçə biləcək. Əminsiniz?"}>
            <input type="hidden" name="mode" value={d.mode === "open" ? "invite" : "open"} />
          </ActionForm>
        </Card>
      </div>

      <Card title="Dəvətlər">
        <div data-testid="invite-list">
          <Table head={["Kim üçün", "Kod", "Vəziyyət", "Biznes", "Yaradılıb", ""]} empty={rows.length ? undefined : "Hələ dəvət yoxdur."}>
            {rows.map(({ i, st, link }) => (
              <tr key={i.id} className="border-t border-neutral-100 align-top">
                <Td>{i.note ?? <span className="text-neutral-400">—</span>}</Td>
                <Td><span className="font-mono text-xs">{i.code}</span></Td>
                <Td><Badge tone={st.tone}>{st.label}</Badge></Td>
                <Td>
                  {i.org_id
                    ? <a href={`/admin/billing/${i.org_id}`} className="text-green-700 hover:underline">{i.org_name}</a>
                    : <span className="text-neutral-400">—</span>}
                  {i.used_email && <p className="text-xs text-neutral-500">{i.used_email}{i.used_at ? ` · ${day(i.used_at)}` : ""}</p>}
                </Td>
                <Td>{day(i.created_at)}</Td>
                <Td>
                  {st.key === "active" && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <CopyButton text={link} />
                      <a href={share(link, i.code)} target="_blank" rel="noopener noreferrer"
                        className="rounded-lg border border-green-600 px-3 py-2 text-sm font-medium text-green-700 hover:bg-green-50">WhatsApp</a>
                      <ActionForm action={revokeSignupInvite} submitLabel="Ləğv et" variant="outline" bare confirm="Bu dəvət ləğv edilsin?">
                        <input type="hidden" name="id" value={i.id} />
                      </ActionForm>
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </div>
      </Card>
    </AdminShell>
  );
}
