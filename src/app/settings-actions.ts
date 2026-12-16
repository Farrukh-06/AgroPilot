"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOrgContext } from "@/lib/org-context";
import { mapDbError } from "@/lib/db-errors";
import { parseDetails } from "@/lib/business-details";
import { BUSINESS, BUSINESS_TYPES } from "@/config/business-types";
import type { FormState } from "./actions";

const first = (e: z.ZodError) => e.issues[0]?.message ?? "err.generic";
const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
const optional = (s: z.ZodString) => s.or(z.literal("")).optional();
const ROLES = ["admin", "manager", "staff", "viewer"] as const;

/** Resolves the organization from the slug and checks the permission on the server. */
async function guard(fd: FormData, perm: string) {
  const s = slug.safeParse(fd.get("slug"));
  if (!s.success) return null;
  const ctx = await getOrgContext(s.data);
  return ctx && ctx.permissions.has(perm) ? ctx : null;
}

const settingsSchema = z.object({
  name: z.string().trim().min(2, "err.business_name").max(120, "err.business_name"),
  country: z.string().trim().min(2, "err.country").max(80, "err.country"),
  region: optional(z.string().trim().max(80)),
  city: optional(z.string().trim().max(80)),
  phone: optional(z.string().trim().max(40)),
  email: z.email("err.contact_email").or(z.literal("")).optional(),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "err.currency"),
  timezone: z.string().trim().regex(/^[A-Za-z_]+(\/[A-Za-z_+-]+){0,2}$/, "err.generic"),
  businessType: z.enum(BUSINESS_TYPES, "err.select_business_type"),
});

/** Organization profile, business type and type-specific details. */
export async function updateOrgSettings(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await guard(fd, "org.manage");
  if (!ctx) return { error: "err.not_allowed" };
  const p = settingsSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;

  // Details belong to a business type: a changed type starts with empty details (filled in afterwards).
  let details: Record<string, unknown> = {};
  if (v.businessType === ctx.businessType) {
    const r = parseDetails(BUSINESS[v.businessType], fd);
    if (r.error || !r.details) return { error: r.error ?? "err.generic" };
    details = r.details;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_organization_settings", {
    p_org: ctx.org.id,
    p_name: v.name,
    p_country: v.country,
    p_region: v.region || null,
    p_city: v.city || null,
    p_phone: v.phone || null,
    p_email: v.email || null,
    p_currency: v.currency.toUpperCase(),
    p_timezone: v.timezone,
    p_business_type: v.businessType,
    p_details: details,
  });
  if (error) return { error: mapDbError(error) };
  revalidatePath(`/${ctx.org.slug}`, "layout");
  return { message: v.businessType === ctx.businessType ? "msg.saved" : "msg.type_changed" };
}

export async function createInvite(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await guard(fd, "members.manage");
  if (!ctx) return { error: "err.not_allowed" };
  const p = z.object({ role: z.enum(ROLES, "err.required"), email: z.email("err.email").or(z.literal("")).optional() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_invitation", { p_org: ctx.org.id, p_role_key: p.data.role, p_email: p.data.email || null });
  if (error) return { error: mapDbError(error) };
  revalidatePath(`/${ctx.org.slug}/settings`);
  return { message: "msg.invite_created" };
}

export async function revokeInvite(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await guard(fd, "members.manage");
  if (!ctx) return { error: "err.not_allowed" };
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) return { error: "err.generic" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_org: ctx.org.id, p_id: id.data });
  if (error) return { error: mapDbError(error) };
  revalidatePath(`/${ctx.org.slug}/settings`);
  return { message: "msg.saved" };
}

export async function changeMemberRole(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await guard(fd, "members.manage");
  if (!ctx) return { error: "err.not_allowed" };
  const p = z.object({ userId: z.uuid(), role: z.enum(["owner", ...ROLES]) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "err.generic" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_member_role", { p_org: ctx.org.id, p_user: p.data.userId, p_role_key: p.data.role });
  if (error) return { error: mapDbError(error) };
  revalidatePath(`/${ctx.org.slug}`, "layout");
  return { message: "msg.saved" };
}

export async function removeMember(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await guard(fd, "members.manage");
  if (!ctx) return { error: "err.not_allowed" };
  const userId = z.uuid().safeParse(fd.get("userId"));
  if (!userId.success) return { error: "err.generic" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_member", { p_org: ctx.org.id, p_user: userId.data });
  if (error) return { error: mapDbError(error) };
  revalidatePath(`/${ctx.org.slug}/settings`);
  return { message: "msg.saved" };
}

/** Invitation page: joins the organization and opens its dashboard. */
export async function acceptInvite(_: FormState, fd: FormData): Promise<FormState> {
  const token = z.string().regex(/^[a-f0-9]{64}$/).safeParse(fd.get("token"));
  if (!token.success) return { error: "err.invite_invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invitation", { p_token: token.data });
  if (error || !data) return { error: mapDbError(error) };
  revalidatePath("/", "layout");
  redirect(`/${data as string}/overview`);
}
