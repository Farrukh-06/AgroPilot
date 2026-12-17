"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/actions";

// Platform admin only: every RPC below re-checks the caller is a platform admin.
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarixi düzgün seçin");
const optDate = z.string().optional().transform((v) => (v ? v : undefined)).pipe(date.optional());
const money = z.preprocess((v) => String(v ?? "").replace(",", ".").trim(), z.coerce.number("Məbləği rəqəmlə yazın").positive("Məbləğ 0-dan böyük olmalıdır").max(100000, "Məbləğ çox böyükdür"));
const optMoney = z.preprocess((v) => (v === "" || v == null ? undefined : String(v).replace(",", ".").trim()), z.coerce.number("Qiyməti rəqəmlə yazın").min(0, "Qiymət mənfi ola bilməz").max(100000).optional());
const first = (e: z.ZodError) => e.issues[0]?.message ?? "Məlumatları yoxlayın";

function fail(error: { message?: string; code?: string } | null): FormState {
  const m = error?.message ?? "";
  if (error?.code === "42501" || m.includes("Not allowed")) return { error: "İcazə yoxdur." };
  if (m.includes("Only the latest")) return { error: "Yalnız son ödənişi silmək olar." };
  if (m.includes("Not found")) return { error: "Tapılmadı." };
  return { error: "Yadda saxlamaq alınmadı. Yenidən cəhd edin." };
}
const done = (message: string): FormState => {
  revalidatePath("/admin", "layout");
  return { message };
};

export async function recordBillingPayment(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    org: z.uuid(), amount: money, months: z.coerce.number().int().min(1, "Ay sayı 1-36").max(36, "Ay sayı 1-36"),
    paidOn: date, plan: z.enum(["starter", "pro", "custom", "free"], "Planı seçin"),
    method: z.enum(["bank", "cash", "card", "other"]), note: z.string().trim().max(500).optional(),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;
  const s = await createClient();
  const { data, error } = await s.rpc("admin_record_billing_payment", {
    p_org: v.org, p_amount: v.amount, p_months: v.months, p_paid_on: v.paidOn, p_plan: v.plan, p_method: v.method, p_note: v.note || null,
  });
  if (error) return fail(error);
  const r = data as { period_from: string; period_to: string };
  const f = (d: string) => d.split("-").reverse().join(".");
  return done(`Ödəniş yazıldı: ${f(r.period_from)} – ${f(r.period_to)} dövrü ödənildi.`);
}

export async function updateSubscription(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    org: z.uuid(), plan: z.enum(["trial", "starter", "pro", "custom", "free"]), price: optMoney,
    trialEndsOn: date, paidUntil: optDate, notes: z.string().trim().max(1000).optional(),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;
  const s = await createClient();
  const { error } = await s.rpc("admin_update_subscription", {
    p_org: v.org, p_plan: v.plan, p_price: v.price ?? null, p_trial_ends_on: v.trialEndsOn, p_paid_until: v.paidUntil ?? null, p_notes: v.notes || null,
  });
  return error ? fail(error) : done("Abunə yeniləndi.");
}

export async function deleteBillingPayment(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ id: z.uuid() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Tapılmadı." };
  const s = await createClient();
  const { error } = await s.rpc("admin_delete_billing_payment", { p_id: p.data.id });
  return error ? fail(error) : done("Ödəniş silindi, əvvəlki ödəniş tarixi bərpa olundu.");
}

export async function updateBillingSettings(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ phone: z.string().trim().max(40), instructions: z.string().trim().max(1000) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const s = await createClient();
  const { error } = await s.rpc("admin_update_billing_settings", { p_phone: p.data.phone, p_instructions: p.data.instructions });
  return error ? fail(error) : done("Ödəniş məlumatları yadda saxlanıldı.");
}
