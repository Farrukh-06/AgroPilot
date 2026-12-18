"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createOrgClient } from "@/lib/supabase/server";
import { getOrgContext } from "@/lib/org-context";
import { mapDbError } from "@/lib/db-errors";
import type { FormState } from "./actions";
import { businessConfig, STAGE_VALUES } from "@/config/business-types";
import { INCOME_CATEGORIES } from "@/lib/income";

// Every message below is a dictionary key; the UI translates it.
const first = (e: z.ZodError) => e.issues[0]?.message ?? "err.generic";

const text = (max: number) => z.string().trim().max(max, "err.generic");
const reqText = (max: number) => text(max).min(1, "err.required");
const optText = (max: number) => text(max).optional().transform((v) => (v ? v : undefined));
const posNum = z.coerce.number("err.number").positive("err.positive");
const nonNeg = z.preprocess((v) => (v === "" || v == null ? 0 : v), z.coerce.number("err.number").min(0, "err.positive"));
const optNonNeg = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number("err.number").min(0, "err.positive").optional());
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "err.date");
const optDate = z.string().optional().transform((v) => (v ? v : undefined)).pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "err.date").optional());
const optUuid = z.string().optional().transform((v) => (v ? v : undefined)).pipe(z.uuid("err.required").optional());
const method = z.enum(["cash", "bank", "other"]);

// The organization is always resolved on the server from the URL slug + the signed-in user's membership.
// Any organization id sent by the browser is ignored.
const base = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/), requestId: optUuid });

type Ctx = NonNullable<Awaited<ReturnType<typeof getOrgContext>>>;
type DbResult = PromiseLike<{ error: { message?: string; code?: string } | null }>;

async function guard(slug: string, perm: string): Promise<Ctx | null> {
  const ctx = await getOrgContext(slug);
  return ctx && ctx.permissions.has(perm) ? ctx : null;
}

/** Runs a write once per requestId (blocks double-submits), then revalidates the organization's pages. */
async function run(ctx: Ctx, requestId: string | undefined, fn: (s: SupabaseClient) => DbResult): Promise<FormState> {
  const s = await createOrgClient(ctx.org.id);
  if (requestId) {
    const { error: kErr } = await s.from("request_keys").insert({ organization_id: ctx.org.id, key: requestId });
    if (kErr) return { error: kErr.code === "23505" ? "err.duplicate_request" : mapDbError(kErr) };
  }
  const { error } = await fn(s);
  if (error) {
    if (requestId) await s.from("request_keys").delete().eq("organization_id", ctx.org.id).eq("key", requestId);
    return { error: mapDbError(error) };
  }
  revalidatePath(`/${ctx.org.slug}`, "layout");
  return { message: "msg.saved" };
}

/** Parse + authorize + execute. */
async function act<S extends z.ZodObject>(
  fd: FormData, schema: S, perm: string,
  fn: (d: z.infer<S>, ctx: Ctx, s: SupabaseClient) => DbResult,
): Promise<FormState> {
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const d = p.data as z.infer<S> & { slug: string; requestId?: string };
  const ctx = await guard(d.slug, perm);
  if (!ctx) return { error: "err.not_allowed" };
  return run(ctx, d.requestId, (s) => fn(d, ctx, s));
}

/* ---------------- master data ---------------- */
export async function createCategory(_: FormState, fd: FormData) {
  return act(fd, base.extend({ name: reqText(80) }), "inventory.write", (d, c, s) =>
    s.from("product_categories").insert({ organization_id: c.org.id, name: d.name }));
}
export async function updateCategory(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required"), name: reqText(80) }), "inventory.write", (d, c, s) =>
    s.from("product_categories").update({ name: d.name }).eq("id", d.id).eq("organization_id", c.org.id));
}
export async function deleteCategory(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required") }), "inventory.write", (d, c, s) =>
    s.from("product_categories").delete().eq("id", d.id).eq("organization_id", c.org.id));
}

const productFields = { name: reqText(120), sku: optText(60), kind: z.enum(["input", "produce", "other"]), categoryId: optUuid, minStock: nonNeg };
/** Type-specific product fields (`a_<key>`), validated against the organization's business type. Unknown keys are dropped. */
function productAttributes(fd: FormData, businessType: string): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const f of businessConfig(businessType).productAttributes) {
    const raw = String(fd.get(`a_${f.key}`) ?? "").trim();
    if (!raw) continue;
    if (f.kind === "number") {
      const n = Number(raw.replace(",", "."));
      if (Number.isFinite(n) && (f.min === undefined || n >= f.min) && (f.max === undefined || n <= f.max)) out[f.key] = n;
    } else if (f.kind === "select") {
      if (f.options.some((o) => o.value === raw)) out[f.key] = raw;
    } else out[f.key] = raw.slice(0, f.max ?? 80);
  }
  return out;
}

export async function createProduct(_: FormState, fd: FormData) {
  return act(fd, base.extend({ ...productFields, unit: reqText(16) }), "inventory.write", (d, c, s) =>
    s.from("products").insert({
      organization_id: c.org.id, name: d.name, sku: d.sku ?? null, unit: d.unit, kind: d.kind,
      category_id: d.categoryId ?? null, min_stock: d.minStock, attributes: productAttributes(fd, c.businessType),
    }));
}
export async function updateProduct(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required"), ...productFields }), "inventory.write", (d, c, s) =>
    s.from("products").update({
      name: d.name, sku: d.sku ?? null, kind: d.kind, category_id: d.categoryId ?? null, min_stock: d.minStock,
      ...(fd.has("attrs") ? { attributes: productAttributes(fd, c.businessType) } : {}),
    }).eq("id", d.id).eq("organization_id", c.org.id));
}
export async function setProductActive(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required"), active: z.enum(["true", "false"]) }), "inventory.write", (d, c, s) =>
    s.from("products").update({ is_active: d.active === "true" }).eq("id", d.id).eq("organization_id", c.org.id));
}

export async function createWarehouse(_: FormState, fd: FormData) {
  return act(fd, base.extend({ name: reqText(80), location: optText(200) }), "inventory.write", (d, c, s) =>
    s.from("warehouses").insert({ organization_id: c.org.id, name: d.name, location: d.location ?? null }));
}
export async function updateWarehouse(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required"), name: reqText(80), location: optText(200) }), "inventory.write", (d, c, s) =>
    s.from("warehouses").update({ name: d.name, location: d.location ?? null }).eq("id", d.id).eq("organization_id", c.org.id));
}
export async function setWarehouseActive(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required"), active: z.enum(["true", "false"]) }), "inventory.write", (d, c, s) =>
    s.from("warehouses").update({ is_active: d.active === "true" }).eq("id", d.id).eq("organization_id", c.org.id));
}

const contact = base.extend({
  name: reqText(120), phone: optText(40),
  email: z.string().trim().optional().transform((v) => (v ? v : undefined)).pipe(z.email("err.email").optional()),
  address: optText(300), notes: optText(1000),
});
const contactRow = (d: z.infer<typeof contact>, orgId: string) => ({
  organization_id: orgId, name: d.name, phone: d.phone ?? null, email: d.email ?? null, address: d.address ?? null, notes: d.notes ?? null,
});
export async function createSupplier(_: FormState, fd: FormData) {
  return act(fd, contact, "contacts.write", (d, c, s) => s.from("suppliers").insert(contactRow(d, c.org.id)));
}
export async function createCustomer(_: FormState, fd: FormData) {
  return act(fd, contact, "contacts.write", (d, c, s) => s.from("customers").insert(contactRow(d, c.org.id)));
}

/* ---------------- stock operations ---------------- */
export async function openingStock(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    productId: z.uuid("err.required"), warehouseId: z.uuid("err.required"), qty: posNum, unitCost: nonNeg,
    batchNo: optText(60), expiry: optDate, date,
  }), "inventory.write", (d, c, s) =>
    s.rpc("record_opening_stock", {
      p_org: c.org.id, p_product: d.productId, p_warehouse: d.warehouseId, p_qty: d.qty, p_unit_cost: d.unitCost,
      p_batch_no: d.batchNo ?? null, p_expiry: d.expiry ?? null, p_date: d.date,
    }));
}

export async function stockOut(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    productId: z.uuid("err.required"), warehouseId: z.uuid("err.required"), batchId: optUuid, qty: posNum, date,
    reason: z.enum(["consumption", "write_off"]), costCenterId: optUuid, notes: optText(500),
  }), "inventory.write", (d, c, s) =>
    s.rpc("record_stock_out", {
      p_org: c.org.id, p_product: d.productId, p_warehouse: d.warehouseId, p_batch: d.batchId ?? null, p_qty: d.qty,
      p_date: d.date, p_reason: d.reason, p_cost_center: d.costCenterId ?? null, p_notes: d.notes ?? null,
    }));
}

export async function transferStock(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    productId: z.uuid("err.required"), fromId: z.uuid("err.required"), toId: z.uuid("err.required"),
    batchId: optUuid, qty: posNum, date, notes: optText(500),
  }), "inventory.write", (d, c, s) =>
    s.rpc("transfer_stock", {
      p_org: c.org.id, p_product: d.productId, p_from: d.fromId, p_to: d.toId, p_batch: d.batchId ?? null,
      p_qty: d.qty, p_date: d.date, p_notes: d.notes ?? null,
    }));
}

export async function adjustIn(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    productId: z.uuid("err.required"), warehouseId: z.uuid("err.required"), qty: posNum, unitCost: optNonNeg,
    batchNo: optText(60), expiry: optDate, date, notes: optText(500),
  }), "inventory.write", (d, c, s) =>
    s.rpc("record_adjustment_in", {
      p_org: c.org.id, p_product: d.productId, p_warehouse: d.warehouseId, p_qty: d.qty, p_unit_cost: d.unitCost ?? null,
      p_batch_no: d.batchNo ?? null, p_expiry: d.expiry ?? null, p_date: d.date, p_notes: d.notes ?? null,
    }));
}

/* ---------------- finance-side operations (kept as before, now server-authorized) ---------------- */
export async function createCostCenter(_: FormState, fd: FormData) {
  return act(fd, base.extend({ name: reqText(80), type: z.enum(["greenhouse", "farm", "production_cycle", "general"]) }), "finance.write", (d, c, s) =>
    s.from("cost_centers").insert({ organization_id: c.org.id, name: d.name, type: d.type }));
}
export async function createExpense(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    category: z.enum(["production_other", "salaries", "utilities", "rent", "transportation", "maintenance", "other"]),
    amount: posNum, date, description: optText(500), costCenterId: optUuid,
  }), "finance.write", (d, c, s) =>
    s.from("expenses").insert({
      organization_id: c.org.id, category: d.category, amount: d.amount, expense_date: d.date,
      description: d.description ?? null, cost_center_id: d.costCenterId ?? null,
    }));
}
export async function createIncome(_: FormState, fd: FormData) {
  return act(fd, base.extend({ category: z.enum(INCOME_CATEGORIES, "err.required"), amount: posNum, date, description: optText(500) }), "finance.write", (d, c, s) =>
    s.from("incomes").insert({ organization_id: c.org.id, category: d.category, amount: d.amount, income_date: d.date, description: d.description ?? null }));
}
export async function deleteIncome(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required") }), "finance.write", async (d, c, s) => {
    // RLS only lets manual income be deleted; sale income goes away with its sale.
    const { data, error } = await s.from("incomes").delete().eq("id", d.id).eq("organization_id", c.org.id).eq("source_type", "manual").select("id");
    if (error) return { error };
    return { error: data?.length ? null : { message: "err.not_allowed" } };
  });
}

function parseItems<T extends z.ZodType>(schema: T) {
  return z.string().transform((s, ctx) => {
    try { return JSON.parse(s) as unknown; } catch { ctx.addIssue({ code: "custom", message: "err.no_items" }); return z.NEVER; }
  }).pipe(z.array(schema).min(1, "err.no_items").max(100, "err.no_items"));
}
const purchaseItem = z.object({
  product_id: z.uuid("err.required"), warehouse_id: z.uuid("err.required"),
  quantity: z.coerce.number("err.number").positive("err.positive"), unit_cost: z.coerce.number("err.number").min(0, "err.positive"),
  batch_no: z.string().trim().max(60).optional(), expiry_date: z.string().optional(),
});
export async function createPurchase(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    supplierId: z.uuid("err.required"), date, due: optDate, paid: nonNeg, method, notes: optText(1000), items: parseItems(purchaseItem),
  }), "purchases.write", (d, c, s) =>
    s.rpc("create_purchase", {
      p_org: c.org.id, p_supplier: d.supplierId, p_date: d.date, p_due: d.due ?? null, p_items: d.items,
      p_paid: d.paid, p_method: d.method, p_notes: d.notes ?? null,
    }));
}
const saleItem = z.object({
  product_id: z.uuid("err.required"), warehouse_id: z.uuid("err.required"),
  quantity: z.coerce.number("err.number").positive("err.positive"), unit_price: z.coerce.number("err.number").min(0, "err.positive"),
});
export async function createSale(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    customerId: optUuid, date, due: optDate, paid: nonNeg, method, notes: optText(1000), items: parseItems(saleItem),
  }), "sales.write", (d, c, s) =>
    s.rpc("create_sale", {
      p_org: c.org.id, p_customer: d.customerId ?? null, p_date: d.date, p_items: d.items,
      p_paid: d.paid, p_method: d.method, p_notes: d.notes ?? null, p_due: d.due ?? null,
    }));
}
export async function recordPayment(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    kind: z.enum(["supplier_payment", "customer_receipt"]), ref: z.uuid("err.required"), amount: posNum, date, method, notes: optText(500),
  }), "finance.write", (d, c, s) =>
    s.rpc("record_payment", {
      p_org: c.org.id, p_kind: d.kind, p_ref: d.ref, p_amount: d.amount, p_date: d.date, p_method: d.method, p_notes: d.notes ?? null,
    }));
}

/* ---------------- production: sites, crop cycles, harvests ---------------- */
const optNum = optNonNeg;
const areaUnit = z.enum(["m2", "ha", "sot"]);

export async function createSite(_: FormState, fd: FormData) {
  return act(fd, base.extend({ name: reqText(80), area: optNum, areaUnit, notes: optText(500) }), "production.write", (d, c, s) => {
    if (c.businessType !== "greenhouse" && c.businessType !== "farm") return Promise.resolve({ error: { message: "Not allowed" } });
    return s.from("cost_centers").insert({
      organization_id: c.org.id, name: d.name, type: c.businessType, area: d.area ?? null, area_unit: d.areaUnit, notes: d.notes ?? null,
    });
  });
}
export async function updateSite(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required"), name: reqText(80), area: optNum, areaUnit, notes: optText(500) }), "production.write", (d, c, s) =>
    s.from("cost_centers").update({ name: d.name, area: d.area ?? null, area_unit: d.areaUnit, notes: d.notes ?? null })
      .eq("id", d.id).eq("organization_id", c.org.id).in("type", ["greenhouse", "farm"]));
}

const stage = z.enum(STAGE_VALUES);
export async function createCropCycle(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    siteId: optUuid, crop: reqText(80), variety: optText(80), area: optNum, plantedOn: optDate, expectedOn: optDate,
    stage, expectedYield: optNum, yieldUnit: reqText(16), notes: optText(500),
  }), "production.write", (d, c, s) => {
    if (d.plantedOn && d.expectedOn && d.expectedOn < d.plantedOn) return Promise.resolve({ error: { message: "err.harvest_before_planting" } });
    return s.from("crop_cycles").insert({
      organization_id: c.org.id, cost_center_id: d.siteId ?? null, crop: d.crop, variety: d.variety ?? null, area: d.area ?? null,
      planted_on: d.plantedOn ?? null, expected_harvest_on: d.expectedOn ?? null, stage: d.stage,
      expected_yield: d.expectedYield ?? null, yield_unit: d.yieldUnit, notes: d.notes ?? null,
    });
  });
}
export async function updateCropStage(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required"), stage }), "production.write", (d, c, s) =>
    s.from("crop_cycles").update({ stage: d.stage }).eq("id", d.id).eq("organization_id", c.org.id));
}
export async function recordHarvest(_: FormState, fd: FormData) {
  const schema = base.extend({
    cycleId: z.uuid("err.required"), date, qty: posNum, unit: optText(16), notes: optText(500),
    productId: optUuid, warehouseId: optUuid, unitCost: optNonNeg, phiOk: z.string().optional(),
  });
  return act(fd, schema, "production.write", async (d, c, s) => {
    // Pre-harvest interval: refuse a harvest inside a spraying waiting period unless the user confirms it.
    if (d.phiOk !== "on") {
      const { data: unsafe } = await s.from("crop_treatments").select("id").eq("organization_id", c.org.id)
        .eq("crop_cycle_id", d.cycleId).gt("safe_harvest_on", d.date).limit(1);
      if (unsafe?.length) return { error: { message: "err.phi_active" } };
    }
    // Posting to stock needs both a product and a warehouse, and inventory rights.
    if (!!d.productId !== !!d.warehouseId) return { error: { message: "err.harvest_stock_pair" } };
    if (d.productId && !c.permissions.has("inventory.write")) return { error: { message: "err.not_allowed" } };
    if (!d.productId && !d.unit) return { error: { message: "err.required" } };
    return s.rpc("record_harvest", {
      p_org: c.org.id, p_cycle: d.cycleId, p_date: d.date, p_qty: d.qty, p_unit: d.unit ?? null, p_notes: d.notes ?? null,
      p_product: d.productId ?? null, p_warehouse: d.warehouseId ?? null, p_unit_cost: d.unitCost ?? 0,
    });
  });
}
/* ---------------- spraying log (dərmanlama jurnalı) ---------------- */
const optInt = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number("err.number").int("err.number").min(0, "err.positive").max(365, "err.number").optional());
export async function recordTreatment(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    cycleId: z.uuid("err.required"), date, productId: optUuid, productName: optText(120), active: optText(120), target: optText(120),
    dose: optNonNeg, doseUnit: optText(20), qty: optNonNeg, warehouseId: optUuid, phi: optInt, operator: optText(80), notes: optText(500),
  }), "production.write", (d, c, s) => {
    if (!d.productId && !d.productName) return Promise.resolve({ error: { message: "err.required" } });
    if (d.qty && !c.permissions.has("inventory.write")) return Promise.resolve({ error: { message: "err.not_allowed" } });
    return s.rpc("record_treatment", {
      p_org: c.org.id, p_cycle: d.cycleId, p_date: d.date, p_product: d.productId ?? null, p_product_name: d.productName ?? null,
      p_active: d.active ?? null, p_target: d.target ?? null, p_dose: d.dose ?? null, p_dose_unit: d.doseUnit ?? null,
      p_qty: d.qty ?? null, p_warehouse: d.warehouseId ?? null, p_phi: d.phi ?? null, p_operator: d.operator ?? null, p_notes: d.notes ?? null,
    });
  });
}
export async function deleteTreatment(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required") }), "production.write", (d, c, s) =>
    s.rpc("delete_treatment", { p_org: c.org.id, p_id: d.id }));
}

/* ---------------- irrigation (suvarma) ---------------- */
const optMin = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number("err.number").int("err.number").min(1, "err.positive").max(1440, "err.number").optional());
const optPos = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number("err.number").positive("err.positive").optional());
const optRange = (max: number) => z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number("err.number").min(0, "err.positive").max(max, "err.number").optional());
export async function recordIrrigation(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    siteId: z.uuid("err.required"), cycleId: optUuid, date, duration: optMin, water: optPos, ec: optRange(20), ph: optRange(14),
    productId: optUuid, qty: optNonNeg, warehouseId: optUuid, operator: optText(80), notes: optText(500),
  }), "production.write", (d, c, s) => {
    if (d.qty && !c.permissions.has("inventory.write")) return Promise.resolve({ error: { message: "err.not_allowed" } });
    return s.rpc("record_irrigation", {
      p_org: c.org.id, p_site: d.siteId, p_cycle: d.cycleId ?? null, p_date: d.date, p_duration: d.duration ?? null, p_water: d.water ?? null,
      p_ec: d.ec ?? null, p_ph: d.ph ?? null, p_product: d.productId ?? null, p_qty: d.qty ?? null, p_warehouse: d.warehouseId ?? null,
      p_operator: d.operator ?? null, p_notes: d.notes ?? null,
    });
  });
}
export async function deleteIrrigation(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required") }), "production.write", (d, c, s) =>
    s.rpc("delete_irrigation", { p_org: c.org.id, p_id: d.id }));
}
export async function saveIrrigationPlan(_: FormState, fd: FormData) {
  return act(fd, base.extend({
    siteId: z.uuid("err.required"), every: z.coerce.number("err.number").int("err.number").min(1, "err.positive").max(60, "err.number"),
    duration: optMin, water: optPos, notes: optText(300),
  }), "production.write", (d, c, s) =>
    s.rpc("save_irrigation_plan", { p_org: c.org.id, p_site: d.siteId, p_every: d.every, p_duration: d.duration ?? null, p_water: d.water ?? null, p_notes: d.notes ?? null }));
}
export async function deleteIrrigationPlan(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required") }), "production.write", (d, c, s) =>
    s.rpc("delete_irrigation_plan", { p_org: c.org.id, p_id: d.id }));
}

export async function deleteHarvest(_: FormState, fd: FormData) {
  return act(fd, base.extend({ id: z.uuid("err.required") }), "production.write", async (d, c, s) => {
    const { data, error } = await s.from("harvests").delete().eq("id", d.id).eq("organization_id", c.org.id).select("id");
    if (error) return { error };
    // Harvests already posted to stock are protected by RLS: nothing is deleted.
    return { error: data?.length ? null : { message: "err.harvest_posted" } };
  });
}

/* ---------------- cancel (Ləğv et) ---------------- */
// Undoes a mistaken record and everything it posted (stock, income, payments). The database function
// checks the real permission per kind and refuses when later records depend on this one.
export async function cancelRecord(_: FormState, fd: FormData): Promise<FormState> {
  const p = base.extend({
    kind: z.enum(["sale", "purchase", "payment", "expense", "transfer", "stock_in"]), id: z.uuid("err.required"),
  }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: first(p.error) };
  const ctx = await getOrgContext(p.data.slug);
  if (!ctx) return { error: "err.not_allowed" };
  const res = await run(ctx, p.data.requestId, (s) => s.rpc("cancel_record", { p_org: ctx.org.id, p_kind: p.data.kind, p_id: p.data.id }));
  return res?.message ? { message: "msg.cancelled" } : res;
}
