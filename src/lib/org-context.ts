import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { ActivityType } from "@/config/activities";
import { businessConfig, type BusinessType } from "@/config/business-types";

export type OrgContext = {
  user: { id: string; email?: string };
  org: { id: string; name: string; slug: string; country: string; city: string | null };
  activities: ActivityType[];
  role: { key: string; name: string };
  currency: string;
  orgLocale: string;
  /** IANA time zone used for "today" and month boundaries (default Asia/Baku). */
  timezone: string;
  permissions: Set<string>;
  /** Business type chosen in onboarding (drives modules, fields and the dashboard). */
  businessType: BusinessType;
  region: string | null;
  details: Record<string, unknown>;
  onboardingComplete: boolean;
};

type Supa = Awaited<ReturnType<typeof createClient>>;

export type OnboardingState =
  | { step: "start" }
  | { step: "details"; org: { id: string; name: string; slug: string; country: string; city: string | null; contact_phone: string | null }; businessType: BusinessType; region: string | null; currency: string }
  | { step: "done"; slug: string };

/**
 * Where the signed-in user is in onboarding:
 * - "start": no organization yet
 * - "details": organization created (step 1) but business details not saved (step 2)
 * - "done": has a fully set-up organization
 */
export async function getOnboardingState(supabase: Supa, userId: string): Promise<OnboardingState> {
  const { data: members, error } = await supabase
    .from("organization_members")
    .select("organization_id, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw new Error("Unable to load organization membership.");
  if (!members?.length) return { step: "start" };

  const ids = members.map((m) => m.organization_id as string);
  const [{ data: orgs, error: oErr }, { data: profiles, error: pErr }] = await Promise.all([
    supabase.from("organizations").select("id,name,slug,country,city,contact_phone,created_by").in("id", ids),
    supabase.from("organization_profiles").select("organization_id,business_type,region,onboarding_completed_at").in("organization_id", ids),
  ]);
  if (oErr || pErr) throw new Error("Unable to load organization.");
  const profile = new Map((profiles ?? []).map((p) => [p.organization_id as string, p]));

  // A finished organization wins (oldest membership first); organizations without a profile row predate onboarding.
  for (const id of ids) {
    const o = orgs?.find((x) => x.id === id);
    const p = profile.get(id);
    if (o && (!p || p.onboarding_completed_at)) return { step: "done", slug: o.slug as string };
  }
  const pending = ids.map((id) => ({ o: orgs?.find((x) => x.id === id), p: profile.get(id) })).find((x) => x.o && x.p && x.o.created_by === userId);
  if (!pending?.o || !pending.p) return { step: "start" };
  const { data: settings } = await supabase.from("organization_settings").select("currency").eq("organization_id", pending.o.id).maybeSingle();
  return {
    step: "details",
    org: pending.o as { id: string; name: string; slug: string; country: string; city: string | null; contact_phone: string | null },
    businessType: businessConfig(pending.p.business_type as string).value,
    region: (pending.p.region as string | null) ?? null,
    currency: (settings?.currency as string | undefined) ?? "AZN",
  };
}

/** Where a signed-in user belongs: their dashboard, or onboarding when setup is missing/unfinished. */
export async function getWorkspacePath(supabase: Supa, userId: string): Promise<string | null> {
  const state = await getOnboardingState(supabase, userId);
  return state.step === "done" ? `/${state.slug}/overview` : null;
}

/** Loads the org for the current user. RLS guarantees non-members get null. */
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

  const [{ data: acts }, { data: member }, { data: settings }, { data: profile }] = await Promise.all([
    supabase.from("organization_activities").select("activity").eq("organization_id", org.id),
    supabase
      .from("organization_members")
      .select("roles(key,name,role_permissions(permission_key))")
      .eq("organization_id", org.id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("organization_settings").select("currency,locale,timezone").eq("organization_id", org.id).maybeSingle(),
    supabase.from("organization_profiles").select("business_type,region,details,onboarding_completed_at").eq("organization_id", org.id).maybeSingle(),
  ]);

  const role = (member as unknown as {
    roles: { key: string; name: string; role_permissions: { permission_key: string }[] } | null;
  } | null)?.roles;
  if (!role) return null;

  const activities = (acts ?? []).map((a) => a.activity as ActivityType);
  const p = profile as { business_type?: string; region?: string | null; details?: Record<string, unknown>; onboarding_completed_at?: string | null } | null;
  return {
    businessType: businessConfig(p?.business_type ?? activities[0]).value,
    region: p?.region ?? null,
    details: p?.details ?? {},
    onboardingComplete: !p || !!p.onboarding_completed_at,
    user: { id: user.id, email: user.email },
    org,
    activities,
    role: { key: role.key, name: role.name },
    currency: (settings as { currency?: string } | null)?.currency ?? "AZN",
    orgLocale: (settings as { locale?: string } | null)?.locale ?? "en",
    timezone: (settings as { timezone?: string } | null)?.timezone ?? "Asia/Baku",
    permissions: new Set(role.role_permissions.map((p) => p.permission_key)),
  };
});
