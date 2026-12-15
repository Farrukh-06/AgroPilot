import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDate, formatNumber, type Locale } from "@/i18n";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type Opt = { value: string; label: string };
export const num = (v: unknown) => Number(v ?? 0);

/** Options for the stock-operation forms (active products/warehouses, batches with stock). */
export async function loadOperationData(s: SupabaseClient, locale: Locale, noExpiry = "") {
  const [p, w, b, c, sup] = await Promise.all([
    s.from("products").select("id,name,sku,unit").eq("is_active", true).order("name"),
    s.from("warehouses").select("id,name").eq("is_active", true).order("name"),
    s.from("stock_batches").select("id,product_id,warehouse_id,batch_no,expiry_date,qty_on_hand").gt("qty_on_hand", 0).order("expiry_date", { ascending: true, nullsFirst: false }),
    s.from("cost_centers").select("id,name").eq("is_active", true).order("name"),
    s.from("suppliers").select("id,name").order("name"),
  ]);
  const products = (p.data ?? []) as Row[];
  const warehouses = (w.data ?? []) as Row[];
  const pMap = new Map(products.map((x) => [x.id as string, x]));
  const wMap = new Map(warehouses.map((x) => [x.id as string, x.name as string]));
  return {
    products: products.map((x): Opt => ({ value: x.id, label: `${x.name}${x.sku ? ` (${x.sku})` : ""} · ${x.unit}` })),
    warehouses: warehouses.map((x): Opt => ({ value: x.id, label: x.name })),
    costCenters: ((c.data ?? []) as Row[]).map((x): Opt => ({ value: x.id, label: x.name })),
    suppliers: ((sup.data ?? []) as Row[]).map((x): Opt => ({ value: x.id, label: x.name })),
    batches: ((b.data ?? []) as Row[]).filter((x) => pMap.has(x.product_id)).map((x) => ({
      id: x.id as string, productId: x.product_id as string, warehouseId: x.warehouse_id as string,
      label: `${x.batch_no} · ${formatNumber(num(x.qty_on_hand), locale, 3)} ${pMap.get(x.product_id)?.unit ?? ""}${x.expiry_date ? ` · ${formatDate(x.expiry_date, locale)}` : noExpiry}${wMap.get(x.warehouse_id) ? ` · ${wMap.get(x.warehouse_id)}` : ""}`,
    })),
  };
}

/** Strip characters that have meaning inside a PostgREST filter expression. */
export const cleanSearch = (q: string) => q.replace(/[%,()*\\:]/g, " ").trim().slice(0, 60);
export const today = () => new Date().toISOString().slice(0, 10);
