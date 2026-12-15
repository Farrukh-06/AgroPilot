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
  if (error) return { error: "err.generic" };
  if (data.session) redirect("/");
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
