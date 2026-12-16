"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_VALUES } from "@/config/activities";
import { isLocale, type Locale } from "@/i18n";
import { LOCALE_COOKIE } from "@/i18n/server";
import { mapDbError } from "@/lib/db-errors";
import { getOnboardingState } from "@/lib/org-context";
import { BUSINESS, BUSINESS_TYPES, type BusinessTypeConfig } from "@/config/business-types";

export type FormState = { error?: string; message?: string } | undefined;

// Zod messages are dictionary keys; the UI translates them.
const first = (e: z.ZodError) => e.issues[0]?.message ?? "err.generic";

async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  return h.get("origin") ?? "http://localhost:3000";
}

async function writeLocaleCookie(locale: Locale) {
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}

/** Persist the language choice: cookie (all pages) + profile (follows the user across devices). */
export async function setLocale(locale: string) {
  if (!isLocale(locale)) return;
  await writeLocaleCookie(locale);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await supabase.from("profiles").update({ locale }).eq("id", user.id);
  revalidatePath("/", "layout");
}

const credentials = z.object({
  email: z.email("err.email"),
  password: z.string().min(8, "err.password_min"),
});

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = credentials.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: first(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: "err.invalid_credentials" };

  // Restore the saved language preference (profile first, then organization default).
  const { data: profile } = await supabase.from("profiles").select("locale").eq("id", data.user.id).maybeSingle();
  let saved = (profile as { locale?: string | null } | null)?.locale;
  if (!isLocale(saved)) {
    const { data: s } = await supabase.from("organization_settings").select("locale").limit(1).maybeSingle();
    saved = (s as { locale?: string } | null)?.locale;
  }
  if (isLocale(saved)) await writeLocaleCookie(saved);
  redirect("/");
}

/** Maps Supabase Auth errors to dictionary keys. */
function authError(e: { code?: string; status?: number; message?: string }): string {
  switch (e.code) {
    case "email_address_invalid": return "err.email";
    case "user_already_exists": case "email_exists": return "err.email_taken";
    case "weak_password": return "err.weak_password";
    case "over_email_send_rate_limit": case "over_request_rate_limit": return "err.rate_limit";
    case "signup_disabled": return "err.signup_disabled";
  }
  return e.status === 429 ? "err.rate_limit" : "err.generic";
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = credentials
    .extend({ fullName: z.string().trim().min(2, "err.full_name").max(100, "err.full_name") })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: first(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${await siteUrl()}/auth/callback`,
    },
  });
  if (error) return { error: authError(error) };
  // Supabase returns a user with no identities when the email is already registered (anti-enumeration).
  if (data.user && (data.user.identities?.length ?? 0) === 0) return { error: "err.email_taken" };
  if (data.session) redirect("/onboarding");
  return { message: "auth.account_created" };
}

export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email: z.email("err.email") }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: first(parsed.error) };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/reset-password`,
  });
  // Same message whether or not the account exists (no user enumeration).
  return { message: "auth.reset_sent" };
}

export async function updatePassword(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ password: z.string().min(8, "err.password_min"), confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "err.passwords_match", path: ["confirm"] })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: first(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "err.generic" };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}

const optional = (s: z.ZodString) => s.or(z.literal("")).optional();

const onboarding = z.object({
  name: z.string().trim().min(2, "err.business_name").max(120, "err.business_name"),
  country: z.string().trim().min(2, "err.country").max(80, "err.country"),
  city: optional(z.string().trim().max(80)),
  phone: optional(z.string().trim().max(40)),
  email: z.email("err.contact_email").or(z.literal("")).optional(),
  currency: z.string().trim().length(3, "err.currency"),
  locale: z.enum(["en", "az", "ru"]),
  activities: z.array(z.enum(ACTIVITY_VALUES)).min(1, "err.select_activity"),
});

export async function createOrganization(_: FormState, formData: FormData): Promise<FormState> {
  const raw = { ...Object.fromEntries(formData), activities: formData.getAll("activities") };
  const parsed = onboarding.safeParse(raw);
  if (!parsed.success) return { error: first(parsed.error) };
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_organization", {
    p_name: v.name,
    p_country: v.country,
    p_city: v.city ?? null,
    p_phone: v.phone ?? null,
    p_email: v.email ?? null,
    p_activities: v.activities,
    p_currency: v.currency.toUpperCase(),
    p_locale: v.locale,
  });
  if (error || !data) return { error: mapDbError(error) };

  // The language chosen during setup becomes the user's preference.
  await writeLocaleCookie(v.locale);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await supabase.from("profiles").update({ locale: v.locale }).eq("id", user.id);
  redirect(`/${(data as { slug: string }).slug}/overview`);
}

/* ---------------- business onboarding (2 steps, resumable) ---------------- */

const businessStart = z.object({
  businessType: z.enum(BUSINESS_TYPES, "err.select_business_type"),
  name: z.string().trim().min(2, "err.business_name").max(120, "err.business_name"),
  country: z.string().trim().min(2, "err.country").max(80, "err.country"),
  region: optional(z.string().trim().max(80)),
  city: optional(z.string().trim().max(80)),
  phone: optional(z.string().trim().max(40)),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "err.currency"),
});

/** Step 1: business type + identity/location. Creates the organization (or updates it while onboarding is unfinished). */
export async function startOnboarding(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = businessStart.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: first(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const { error } = await supabase.rpc("start_onboarding", {
    p_business_type: v.businessType,
    p_name: v.name,
    p_country: v.country,
    p_region: v.region || null,
    p_city: v.city || null,
    p_phone: v.phone || null,
    p_currency: v.currency.toUpperCase(),
    p_locale: "az",
  });
  if (error) return { error: mapDbError(error) };
  await supabase.from("profiles").update({ locale: "az" }).eq("id", user.id);
  revalidatePath("/onboarding");
  redirect("/onboarding?step=details");
}

/** Validates step-2 answers against the business type's field list; unknown keys are dropped. */
function parseDetails(cfg: BusinessTypeConfig, formData: FormData): { details?: Record<string, unknown>; error?: string } {
  const details: Record<string, unknown> = {};
  for (const f of cfg.details) {
    if (f.kind === "multi") {
      const vals = formData.getAll(`d_${f.key}`).map(String).filter((x) => f.options.some((o) => o.value === x));
      if (f.required && vals.length === 0) return { error: "err.required" };
      if (vals.length) details[f.key] = vals;
      continue;
    }
    const raw = String(formData.get(`d_${f.key}`) ?? "").trim();
    if (!raw) {
      if (f.required) return { error: "err.required" };
      continue;
    }
    if (f.kind === "number") {
      const n = Number(raw.replace(",", "."));
      if (!Number.isFinite(n)) return { error: "err.number" };
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) return { error: "err.out_of_range" };
      details[f.key] = n;
    } else if (f.kind === "select") {
      if (!f.options.some((o) => o.value === raw)) return { error: "err.generic" };
      details[f.key] = raw;
    } else {
      details[f.key] = raw.slice(0, f.max ?? 200);
    }
  }
  return { details };
}

/** Step 2: type-specific details. Saves them, creates chosen inventory categories, warehouse and production sites. */
export async function completeOnboarding(_: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const state = await getOnboardingState(supabase, user.id);
  if (state.step === "done") redirect(`/${state.slug}/overview`);
  if (state.step === "start") redirect("/onboarding");

  const cfg = BUSINESS[state.businessType];
  const { details, error } = parseDetails(cfg, formData);
  if (error || !details) return { error: error ?? "err.generic" };

  const categories = formData.getAll("categories").map(String).filter((c) => cfg.categories.includes(c));
  const warehouse = String(formData.get("warehouse") ?? "").trim().slice(0, 80);
  const siteCount = cfg.site ? Number(details[cfg.site.countKey] ?? 0) : 0;
  const siteArea = cfg.site ? Number(details[cfg.site.areaKey] ?? 0) : 0;

  const { data, error: rpcError } = await supabase.rpc("complete_onboarding", {
    p_org: state.org.id,
    p_details: details,
    p_categories: categories,
    p_warehouse: warehouse || null,
    p_site_count: Number.isFinite(siteCount) ? Math.trunc(siteCount) : 0,
    p_site_area: Number.isFinite(siteArea) ? siteArea : null,
  });
  if (rpcError || !data) return { error: mapDbError(rpcError) };
  revalidatePath("/", "layout");
  redirect(`/${(data as { slug: string }).slug}/overview`);
}
