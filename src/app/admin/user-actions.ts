"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/actions";

// Platform admin only: every RPC below re-checks that the caller is a platform admin.
const first = (e: z.ZodError) => e.issues[0]?.message ?? "Məlumatları yoxlayın";

function fail(error: { message?: string; code?: string } | null): FormState {
  const m = error?.message ?? "";
  if (error?.code === "42501" || m.includes("Not allowed")) return { error: "İcazə yoxdur." };
  if (m.includes("Email mismatch")) return { error: "Təsdiq üçün yazdığınız e-poçt bu hesabın e-poçtu ilə eyni deyil." };
  if (m.includes("Cannot delete an admin")) return { error: "Admin hesabını silmək olmaz." };
  if (m.includes("Only owner")) return { error: "Bu biznesdə başqa üzvlər var və bu hesab yeganə sahibdir. Əvvəlcə sahibliyi başqasına verin." };
  if (m.includes("Not found")) return { error: "Tapılmadı (artıq silinib?)." };
  return { error: "Alınmadı. Yenidən cəhd edin." };
}

const optDate = z.string().optional().transform((v) => (v ? v : undefined))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarixi düzgün seçin").optional());

export async function sendNotice(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({
    org: z.string().refine((v) => v === "all" || z.uuid().safeParse(v).success, "Biznesi seçin"),
    kind: z.enum(["payment", "warning", "info"], "Növü seçin"),
    title: z.string().trim().min(1, "Başlığı yazın").max(120, "Başlıq ən çox 120 simvol olmalıdır"),
    body: z.string().trim().min(1, "Mətni yazın").max(2000, "Mətn ən çox 2000 simvol olmalıdır"),
    expires: optDate,
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;
  const s = await createClient();
  const { error } = await s.rpc("admin_send_notice", {
    p_org: v.org === "all" ? null : v.org, p_kind: v.kind, p_title: v.title, p_body: v.body, p_expires: v.expires ?? null,
  });
  if (error) return fail(error);
  revalidatePath("/admin", "layout");
  return { message: v.org === "all" ? "Xəbərdarlıq bütün bizneslərə göndərildi." : "Xəbərdarlıq göndərildi. İstifadəçi tətbiqə girəndə görəcək." };
}

export async function deleteNotice(_: FormState, fd: FormData): Promise<FormState> {
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) return { error: "Tapılmadı." };
  const s = await createClient();
  const { error } = await s.rpc("admin_delete_notice", { p_id: id.data });
  if (error) return fail(error);
  revalidatePath("/admin", "layout");
  return { message: "Silindi." };
}

export async function deleteUser(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ id: z.uuid(), confirmEmail: z.string().trim().min(1, "Təsdiq üçün e-poçtu yazın") }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const s = await createClient();
  const { data, error } = await s.rpc("admin_delete_user", { p_user: p.data.id, p_email: p.data.confirmEmail });
  if (error) return fail(error);
  const r = data as { email: string; deleted_orgs: string[]; left_orgs: string[] };
  revalidatePath("/admin", "layout");
  const parts = [`${r.email} silindi.`];
  if (r.deleted_orgs.length) parts.push(`Silinən biznes: ${r.deleted_orgs.join(", ")}.`);
  if (r.left_orgs.length) parts.push(`Üzvlükdən çıxarıldı: ${r.left_orgs.join(", ")}.`);
  return { message: parts.join(" ") };
}
