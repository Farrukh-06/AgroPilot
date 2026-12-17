"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/actions";

// Platform admin only: every RPC below re-checks the caller is a platform admin.
function fail(error: { message?: string; code?: string } | null): FormState {
  const m = error?.message ?? "";
  if (error?.code === "42501" || m.includes("Not allowed")) return { error: "İcazə yoxdur." };
  if (m.includes("Not found")) return { error: "Dəvət tapılmadı və ya artıq istifadə olunub." };
  return { error: "Alınmadı. Yenidən cəhd edin." };
}
const done = (message: string): FormState => {
  revalidatePath("/admin/invites");
  return { message };
};

export async function createSignupInvite(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    note: z.string().trim().max(120, "Qeyd çox uzundur").optional(),
    days: z.coerce.number().int().refine((d) => [7, 14, 30, 60].includes(d), "Müddəti seçin"),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Məlumatları yoxlayın" };
  const s = await createClient();
  const { data, error } = await s.rpc("admin_create_signup_invite", { p_note: p.data.note || null, p_days: p.data.days });
  if (error) return fail(error);
  return done(`Dəvət yaradıldı (kod ${(data as { code: string }).code}). Aşağıdakı siyahıdan linki kopyalayın və ya WhatsApp-da göndərin.`);
}

export async function revokeSignupInvite(_: FormState, fd: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) return { error: "Dəvət tapılmadı." };
  const s = await createClient();
  const { error } = await s.rpc("admin_revoke_signup_invite", { p_id: id.data });
  if (error) return fail(error);
  return done("Dəvət ləğv edildi.");
}

export async function setRegistrationMode(_: FormState, fd: FormData): Promise<FormState> {
  const mode = z.enum(["invite", "open"]).safeParse(fd.get("mode"));
  if (!mode.success) return { error: "Rejimi seçin." };
  const s = await createClient();
  const { error } = await s.rpc("admin_set_registration_mode", { p_mode: mode.data });
  if (error) return fail(error);
  return done(mode.data === "open" ? "Qeydiyyat hamı üçün açıldı." : "Qeydiyyat yalnız dəvətlə olacaq.");
}
