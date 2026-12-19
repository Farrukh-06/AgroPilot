"use server";

import { redirect, RedirectType } from "next/navigation";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isLocale, type Locale } from "@/i18n";
import { LOCALE_COOKIE } from "@/i18n/server";
import { mapDbError } from "@/lib/db-errors";
import { getOnboardingState } from "@/lib/org-context";
import { BUSINESS, BUSINESS_TYPES, type BusinessTypeConfig } from "@/config/business-types";
import { parseDetails } from "@/lib/business-details";
import { safeNext } from "@/lib/safe-next";
import { LEGAL_VERSION } from "@/lib/legal";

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
  if (error?.code === "email_not_confirmed") return { error: "err.email_not_confirmed" };
  if (error || !data.user) return { error: "err.invalid_credentials" };

  // Restore the saved language preference (profile first, then organization default).
  const { data: profile } = await supabase.from("profiles").select("locale").eq("id", data.user.id).maybeSingle();
  let saved = (profile as { locale?: string | null } | null)?.locale;
  if (!isLocale(saved)) {
    const { data: s } = await supabase.from("organization_settings").select("locale").limit(1).maybeSingle();
    saved = (s as { locale?: string } | null)?.locale;
  }
  if (isLocale(saved)) await writeLocaleCookie(saved);
  redirect(safeNext(formData.get("next")) ?? "/hesabim", RedirectType.replace);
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
  // Explicit consent (incl. storage outside Azerbaijan) is required by the Law on Personal Data; the box is checked in the browser too.
  if (formData.get("consent") !== "on") return { error: "err.consent_required" };
  const supabase = await createClient();
  const next = safeNext(formData.get("next"));
  // Pilot phase: a new business needs an invite code (people joining an existing business via /invite/… do not).
  // The code is kept on the user so onboarding can claim it after e-mail confirmation; start_onboarding enforces it.
  const invite = String(formData.get("invite") ?? "").replace(/[^A-Za-z0-9]/g, "").toLowerCase().slice(0, 40);
  if (!next?.startsWith("/invite/")) {
    const { data: st } = await supabase.rpc("signup_status", { p_code: invite || null });
    const s = st as { mode: string; invite: string } | null;
    if (s?.mode !== "open" && s?.invite !== "valid") {
      return { error: !invite ? "err.signup_invite_required" : s?.invite === "used" ? "err.signup_invite_used" : "err.signup_invite_invalid" };
    }
  }
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // Which version of the terms and privacy policy the person accepted, and when (shown under the sign-up button).
      data: { full_name: parsed.data.fullName, ...(invite ? { signup_invite: invite } : {}), terms_version: LEGAL_VERSION, terms_accepted_at: new Date().toISOString(), data_transfer_consent: true },
      emailRedirectTo: `${await siteUrl()}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`,
    },
  });
  if (error) return { error: authError(error) };
  // Supabase returns a user with no identities when the email is already registered (anti-enumeration).
  if (data.user && (data.user.identities?.length ?? 0) === 0) return { error: "err.email_taken" };
  if (data.session) redirect(next ?? "/onboarding", RedirectType.replace);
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
  redirect("/hesabim", RedirectType.replace);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in", RedirectType.replace);
}

const optional = (s: z.ZodString) => s.or(z.literal("")).optional();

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
    p_invite: String(formData.get("invite") ?? "").trim() || null,
  });
  if (error) return { error: mapDbError(error) };
  await supabase.from("profiles").update({ locale: "az" }).eq("id", user.id);
  revalidatePath("/onboarding");
  redirect("/onboarding?step=details", RedirectType.replace);
}

/** Step 2: type-specific details. Saves them, creates chosen inventory categories, warehouse and production sites. */
export async function completeOnboarding(_: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const state = await getOnboardingState(supabase, user.id);
  if (state.step === "done") redirect(`/${state.slug}/overview`, RedirectType.replace);
  if (state.step === "start") redirect("/onboarding", RedirectType.replace);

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
  redirect(`/${(data as { slug: string }).slug}/overview`, RedirectType.replace);
}
