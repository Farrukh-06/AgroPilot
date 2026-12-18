import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(list) {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component; the proxy refreshes sessions instead.
          }
        },
      },
    },
  );
}

/** Tables and views that belong to one organization (they have an organization_id column). */
const ORG_SCOPED = new Set([
  "audit_logs", "billing_payments", "cost_centers", "crop_cycles", "crop_treatments", "customer_balances", "customers",
  "expenses", "harvests", "incomes", "irrigation_events", "irrigation_plans", "organization_activities", "organization_invitations", "organization_members",
  "organization_profiles", "organization_settings", "organization_subscriptions", "payments", "product_categories",
  "products", "purchase_balances", "purchase_items", "purchases", "request_keys", "sale_balances", "sale_items", "sales",
  "stock_batches", "stock_movements", "supplier_balances", "suppliers", "warehouses",
]);

/**
 * A client for one organization's pages. Row-level security lets a user read every organization they belong to,
 * so every read, update and delete on an organization table is narrowed to this organization automatically.
 * A person who belongs to two businesses never sees one business's data inside the other.
 */
export async function createOrgClient(orgId: string) {
  const client = await createClient();
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === "from") {
        return (table: string) => {
          const qb = target.from(table);
          if (!ORG_SCOPED.has(table)) return qb;
          return new Proxy(qb, {
            get(t, p) {
              const v = Reflect.get(t, p, t);
              if (p === "select" || p === "update" || p === "delete") {
                return (...args: unknown[]) => (v as (...a: unknown[]) => { eq: (c: string, x: string) => unknown }).apply(t, args).eq("organization_id", orgId);
              }
              return typeof v === "function" ? v.bind(t) : v;
            },
          });
        };
      }
      const v = Reflect.get(target, prop, receiver);
      return typeof v === "function" ? v.bind(target) : v;
    },
  }) as typeof client;
}
