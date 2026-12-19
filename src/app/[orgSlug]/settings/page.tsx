import { headers } from "next/headers";
import { roleLabelKey } from "@/lib/role-labels";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { formatDate } from "@/i18n";
import { requireModule } from "@/lib/module-guard";
import { businessConfig } from "@/config/business-types";
import { Card, PageTitle, Table, Td, Badge, Field, Select } from "@/components/ui";
import { ActionForm } from "@/components/form";
import { createInvite, revokeInvite, changeMemberRole, removeMember } from "@/app/settings-actions";
import { OrgSettingsForm, CopyLink } from "./settings-form";
import { SubscriptionCard } from "@/components/subscription-card";
import type { Row } from "@/lib/inventory-data";

const RANK: Record<string, number> = { owner: 3, admin: 2 };
const rank = (k: string) => RANK[k] ?? 1;

export default async function SettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await requireModule(orgSlug, "settings");
  const { t, locale } = await getT();
  const supabase = await createOrgClient(ctx.org.id);
  const slug = ctx.org.slug;
  const canOrg = ctx.permissions.has("org.manage");
  const canMembers = ctx.permissions.has("members.manage");
  const biz = businessConfig(ctx.businessType);
  const roleName = (k: string) => t(roleLabelKey(k, ctx.businessType));

  const [orgR, setR, membersR, invR] = await Promise.all([
    supabase.from("organizations").select("name,country,city,contact_phone,contact_email").eq("id", ctx.org.id).single(),
    supabase.from("organization_settings").select("currency,timezone").eq("organization_id", ctx.org.id).maybeSingle(),
    supabase.rpc("list_members", { p_org: ctx.org.id }),
    canMembers
      ? supabase.from("organization_invitations").select("id,token,role_key,email,created_at,expires_at")
          .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as Row[] }),
  ]);
  const org = (orgR.data ?? {}) as Row;
  const members = (membersR.data ?? []) as Row[];
  const invites = (invR.data ?? []) as Row[];

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? `${h.get("x-forwarded-proto") ?? "https"}://${host}`;

  // Roles this user may hand out (owners: everything; others: strictly below their own rank).
  const myRank = rank(ctx.role.key);
  const assignable = ["owner", "admin", "manager", "staff", "viewer"].filter((k) => ctx.role.key === "owner" || (k !== "owner" && rank(k) < myRank));
  const invitable = assignable.filter((k) => k !== "owner");

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <PageTitle sub={`${ctx.org.name} · ${biz.label}`}>{t("nav.settings")}</PageTitle>
      {canOrg && <SubscriptionCard orgId={ctx.org.id} orgName={ctx.org.name} timezone={ctx.timezone} />}

      <Card title="Biznes profili" help={canOrg ? "Bu məlumatlar hesabatlarda, sənədlərdə və iş panelində istifadə olunur." : "Profil məlumatlarını yalnız sahibkar və administrator dəyişə bilər."}>
        {canOrg ? (
          <OrgSettingsForm
            slug={slug}
            initial={{
              name: org.name ?? ctx.org.name, country: org.country ?? "", region: ctx.region ?? "", city: org.city ?? "",
              phone: org.contact_phone ?? "", email: org.contact_email ?? "",
              currency: (setR.data as Row | null)?.currency ?? ctx.currency, timezone: (setR.data as Row | null)?.timezone ?? ctx.timezone,
              businessType: ctx.businessType, details: ctx.details,
            }}
          />
        ) : (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[["Biznes növü", biz.label], ["Ölkə", org.country], ["Region", ctx.region], ["Şəhər", org.city], ["Telefon", org.contact_phone], ["Valyuta", ctx.currency]].map(([k, v]) => (
              <div key={k as string}><dt className="text-neutral-500">{k}</dt><dd className="font-medium text-neutral-900">{v || "—"}</dd></div>
            ))}
          </dl>
        )}
      </Card>

      <Card title="Komanda" help={`${members.length} üzv`}>
        <Table head={["Ad", "E-poçt", "Rol", "Qoşulub", ""]}>
          {members.map((m) => {
            const self = m.user_id === ctx.user.id;
            const manageable = canMembers && !self && (ctx.role.key === "owner" || rank(m.role_key) < myRank);
            return (
              <tr key={m.user_id} className="align-middle hover:bg-neutral-50/70">
                <Td><span className="font-medium text-neutral-900">{m.full_name || "—"}</span>{self && <span className="ml-2"><Badge tone="green">Siz</Badge></span>}</Td>
                <Td>{m.email ?? "—"}</Td>
                <Td>
                  {manageable ? (
                    <ActionForm action={changeMemberRole} submitLabel="✓" variant="outline" bare className="flex items-center gap-1">
                      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="userId" value={m.user_id} />
                      <select name="role" defaultValue={m.role_key} aria-label="Rol" className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm">
                        {[...new Set([m.role_key, ...assignable])].map((k) => <option key={k} value={k}>{roleName(k)}</option>)}
                      </select>
                    </ActionForm>
                  ) : <Badge>{roleName(m.role_key)}</Badge>}
                </Td>
                <Td>{m.joined_at ? formatDate(String(m.joined_at).slice(0, 10), locale) : "—"}</Td>
                <Td>
                  {manageable && (
                    <ActionForm action={removeMember} submitLabel="Çıxar" variant="danger" bare confirm={`${m.full_name || m.email} komandadan çıxarılsın?`} className="flex">
                      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="userId" value={m.user_id} />
                    </ActionForm>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {canMembers && (
        <Card title="Dəvətlər" help="Dəvət linkini yaradın və işçiyə göndərin (WhatsApp, e-poçt). Link 7 gün etibarlıdır; işçi qeydiyyatdan keçib və ya daxil olub linki açanda komandaya qoşulur.">
          <ActionForm action={createInvite} submitLabel="Dəvət linki yarat" className="grid gap-4 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
            <input type="hidden" name="slug" value={slug} />
            <Select label="Rol" name="role" required defaultValue={invitable.includes("staff") ? "staff" : invitable[0]} options={invitable.map((k) => ({ value: k, label: roleName(k) }))} />
            <Field label="E-poçt (istəyə bağlı — yalnız bu ünvan qoşula bilər)" name="email" type="email" />
          </ActionForm>
          <div className="mt-6">
            <Table head={["Rol", "E-poçt", "Link", "Bitir", ""]} empty={invites.length === 0 ? "Açıq dəvət yoxdur." : undefined}>
              {invites.map((i) => (
                <tr key={i.id} className="align-middle">
                  <Td><Badge>{roleName(i.role_key)}</Badge></Td>
                  <Td>{i.email ?? "Hər kəs"}</Td>
                  <td className="min-w-[16rem] px-3 py-2"><CopyLink url={`${origin}/invite/${i.token}`} /></td>
                  <Td>{formatDate(String(i.expires_at).slice(0, 10), locale)}</Td>
                  <Td>
                    <ActionForm action={revokeInvite} submitLabel="Ləğv et" variant="outline" bare className="flex">
                      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={i.id} />
                    </ActionForm>
                  </Td>
                </tr>
              ))}
            </Table>
          </div>
        </Card>
      )}
    </div>
  );
}
