import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { ActivityType } from "@/config/activities";

export type OrgContext = {
  user: { id: string; email?: string };
  org: { id: string; name: string; slug: string; country: string; city: string | null };
  activities: ActivityType[];
  role: { key: string; name: string };
  currency: string;
  orgLocale: string;
  permissions: Set<string>;
};

/** Loads the org for the current user. RLS guarantees non-members get null. */
export async function getWorkspacePath(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<string | null> {
  const { data: member, error: memberError } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (memberError) throw new Error("Unable to load organization membership.");
  if (!member) return null;

  const { data: org, error: orgError } = await supabase
    .from("organizations")
    .select("slug")
    .eq("id", member.organization_id)
    .maybeSingle();
  if (orgError) throw new Error("Unable to load organization.");
  return org?.slug ? `/${org.slug}/overview` : null;
}

export const getOrgContext = cache(async (slug: string): Promise<OrgContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: org } = await supabase
    .from("organizations")
    .select("id,name,slug,country,city")
    .eq("slug", slug)
    .maybeSingle();
  if (!org) return null;

  const [{ data: acts }, { data: member }, { data: settings }] = await Promise.all([
    supabase.from("organization_activities").select("activity").eq("organization_id", org.id),
    supabase
      .from("organization_members")
      .select("roles(key,name,role_permissions(permission_key))")
      .eq("organization_id", org.id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("organization_settings").select("currency,locale").eq("organization_id", org.id).maybeSingle(),
  ]);

  const role = (member as unknown as {
    roles: { key: string; name: string; role_permissions: { permission_key: string }[] } | null;
  } | null)?.roles;
  if (!role) return null;

  return {
    user: { id: user.id, email: user.email },
    org,
    activities: (acts ?? []).map((a) => a.activity as ActivityType),
    role: { key: role.key, name: role.name },
    currency: (settings as { currency?: string } | null)?.currency ?? "AZN",
    orgLocale: (settings as { locale?: string } | null)?.locale ?? "en",
    permissions: new Set(role.role_permissions.map((p) => p.permission_key)),
  };
});
