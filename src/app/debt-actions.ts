"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient, createOrgClient } from "@/lib/supabase/server";
import { getOrgContext } from "@/lib/org-context";
import { mapDbError } from "@/lib/db-errors";
import type { FormState } from "./actions";

// Customers (they owe us) and suppliers (we owe them) share one set of actions.
type Kind = "customer" | "supplier";
const TABLE = { customer: "customers", supplier: "suppliers" } as const;
const PATH = { customer: "customers", supplier: "suppliers" } as const;

const first = (e: z.ZodError) => e.issues[0]?.message ?? "err.generic";
const text = (max: number) => z.string().trim().max(max, "err.generic");
const optText = (max: number) => text(max).optional().transform((v) => (v ? v : undefined));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "err.date");
const optDate = z.string().optional().transform((v) => (v ? v : undefined)).pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "err.date").optional());
const optMoney = z.preprocess((v) => (v === "" || v == null ? undefined : String(v).replace(",", ".")), z.coerce.number("err.number").min(0, "err.positive").optional());
const money = z.preprocess((v) => String(v ?? "").replace(",", "."), z.coerce.number("err.number").positive("err.positive"));
const method = z.enum(["cash", "bank", "other"]);
const base = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/), kind: z.enum(["customer", "supplier"]), requestId: z.string().optional() });

const contact = base.extend({
  name: text(120).min(1, "err.required"),
  phone: optText(40),
  email: z.string().trim().optional().transform((v) => (v ? v : undefined)).pipe(z.email("err.email").optional()),
  address: optText(300),
  notes: optText(1000),
});

async function load(fd: FormData, perm: (k: Kind) => string[]) {
  const kind = fd.get("kind") === "supplier" ? "supplier" : "customer";
  const ctx = await getOrgContext(String(fd.get("slug") ?? ""));
  if (!ctx || !perm(kind).some((p) => ctx.permissions.has(p))) return null;
  return { ctx, kind: kind as Kind, s: await createOrgClient(ctx.org.id) };
}

/** Blocks a double submit of the same form (same request id). */
async function once(s: Awaited<ReturnType<typeof createClient>>, orgId: string, requestId?: string) {
  if (!requestId || !/^[0-9a-f-]{36}$/i.test(requestId)) return null;
  const { error } = await s.from("request_keys").insert({ organization_id: orgId, key: requestId });
  return error ? (error.code === "23505" ? "err.duplicate_request" : mapDbError(error)) : null;
}

async function release(s: Awaited<ReturnType<typeof createClient>>, orgId: string, requestId?: string) {
  if (requestId) await s.from("request_keys").delete().eq("organization_id", orgId).eq("key", requestId);
}

/** New customer / supplier, optionally with a debt carried over from before AgroPilot. */
export async function createParty(_: FormState, fd: FormData): Promise<FormState> {
  const p = contact.extend({ openingDebt: optMoney, openingDate: optDate, openingDue: optDate }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;
  const l = await load(fd, () => ["contacts.write"]);
  if (!l) return { error: "err.not_allowed" };
  const { ctx, kind, s } = l;
  if (v.openingDebt && !ctx.permissions.has(kind === "customer" ? "sales.write" : "purchases.write")) return { error: "err.not_allowed" };
  const dup = await once(s, ctx.org.id, v.requestId);
  if (dup) return { error: dup };

  const { data, error } = await s.from(TABLE[kind]).insert({
    organization_id: ctx.org.id, name: v.name, phone: v.phone ?? null, email: v.email ?? null, address: v.address ?? null, notes: v.notes ?? null,
  }).select("id").single();
  if (error || !data) {
    await release(s, ctx.org.id, v.requestId);
    return { error: mapDbError(error) };
  }

  if (v.openingDebt && v.openingDebt > 0) {
    const { error: dErr } = await s.rpc("add_opening_debt", {
      p_org: ctx.org.id, p_party_kind: kind, p_party: data.id, p_amount: v.openingDebt,
      p_date: v.openingDate ?? new Intl.DateTimeFormat("en-CA", { timeZone: ctx.timezone }).format(new Date()),
      p_due: v.openingDue ?? null, p_notes: null,
    });
    // The contact exists; the debt can be added again from its page.
    if (dErr) {
      revalidatePath(`/${ctx.org.slug}`, "layout");
      redirect(`/${ctx.org.slug}/${PATH[kind]}/${data.id}?debt_error=1`);
    }
  }
  revalidatePath(`/${ctx.org.slug}`, "layout");
  redirect(`/${ctx.org.slug}/${PATH[kind]}/${data.id}`);
}

export async function updateParty(_: FormState, fd: FormData): Promise<FormState> {
  const p = contact.extend({ id: z.uuid() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;
  const l = await load(fd, () => ["contacts.write"]);
  if (!l) return { error: "err.not_allowed" };
  const { ctx, kind, s } = l;
  const { data, error } = await s.from(TABLE[kind])
    .update({ name: v.name, phone: v.phone ?? null, email: v.email ?? null, address: v.address ?? null, notes: v.notes ?? null })
    .eq("id", v.id).eq("organization_id", ctx.org.id).select("id");
  if (error) return { error: mapDbError(error) };
  if (!data?.length) return { error: "err.not_found" };
  revalidatePath(`/${ctx.org.slug}`, "layout");
  return { message: "msg.saved" };
}

/** Debt from before AgroPilot (notebook): no stock or revenue, only the balance. */
export async function addOpeningDebt(_: FormState, fd: FormData): Promise<FormState> {
  const p = base.extend({ id: z.uuid(), amount: money, date, due: optDate, notes: optText(300) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;
  const l = await load(fd, (k) => [k === "customer" ? "sales.write" : "purchases.write"]);
  if (!l) return { error: "err.not_allowed" };
  const { ctx, kind, s } = l;
  const dup = await once(s, ctx.org.id, v.requestId);
  if (dup) return { error: dup };
  const { error } = await s.rpc("add_opening_debt", {
    p_org: ctx.org.id, p_party_kind: kind, p_party: v.id, p_amount: v.amount, p_date: v.date, p_due: v.due ?? null, p_notes: v.notes ?? null,
  });
  if (error) {
    await release(s, ctx.org.id, v.requestId);
    return { error: mapDbError(error) };
  }
  revalidatePath(`/${ctx.org.slug}`, "layout");
  return { message: "msg.saved" };
}

/** Lump-sum payment: settles the oldest open debts first. */
export async function settleDebt(_: FormState, fd: FormData): Promise<FormState> {
  const p = base.extend({ id: z.uuid(), amount: money, date, method, notes: optText(300) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const v = p.data;
  const l = await load(fd, (k) => (k === "customer" ? ["sales.write", "finance.write"] : ["finance.write"]));
  if (!l) return { error: "err.not_allowed" };
  const { ctx, kind, s } = l;
  const dup = await once(s, ctx.org.id, v.requestId);
  if (dup) return { error: dup };
  const args = { p_org: ctx.org.id, p_amount: v.amount, p_date: v.date, p_method: v.method, p_notes: v.notes ?? null };
  const { error } = kind === "customer"
    ? await s.rpc("receive_customer_payment", { ...args, p_customer: v.id })
    : await s.rpc("pay_supplier", { ...args, p_supplier: v.id });
  if (error) {
    await release(s, ctx.org.id, v.requestId);
    return { error: mapDbError(error) };
  }
  revalidatePath(`/${ctx.org.slug}`, "layout");
  return { message: kind === "customer" ? "msg.payment_received" : "msg.payment_made" };
}
