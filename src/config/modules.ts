import { businessConfig } from "./business-types";

export type AppModule = {
  key: string;
  /** Dictionary key for the label */
  labelKey: string;
  /** URL segment under /[orgSlug]/ */
  path: string;
  /** Required permission key, or null if every member can see it. */
  permission: string | null;
  /** true = only shown when the organization's business type lists it (see business-types.ts). */
  typed: boolean;
  /** false = not implemented yet (shown as "Soon", never as working). */
  built: boolean;
  group: "main" | "inventory" | "trade" | "finance" | "system";
};

const m = (path: string, permission: string | null, group: AppModule["group"], built = false, typed = false): AppModule => ({
  group,
  key: path,
  labelKey: `nav.${path.replace(/-/g, "_")}`,
  path,
  permission,
  typed,
  built,
});

export const MODULES: AppModule[] = [
  m("overview", null, "main", true),
  m("inventory", "inventory.read", "inventory", true),
  m("products", "inventory.read", "inventory", true),
  m("warehouses", "inventory.read", "inventory", true),
  m("stock-movements", "inventory.read", "inventory", true),
  m("production", "production.read", "main", true, true),
  m("crops", "production.read", "main", true, true),
  m("treatments", "production.read", "main", true, true),
  m("irrigation", "production.read", "main", true, true),
  m("crop-costs", "production.read", "main", true, true),
  m("purchases", "purchases.read", "trade", true, true),
  m("sales", "sales.read", "trade", true, true),
  m("customers", "contacts.read", "trade", true),
  m("suppliers", "contacts.read", "trade", true, true),
  m("income", "finance.read", "finance", true),
  m("expenses", "finance.read", "finance", true, true),
  m("payments", "finance.read", "finance", true),
  m("reports", null, "finance", true),
  m("settings", null, "system", true),
];

/** Modules for a business type: typed modules only when the type uses them, then by permission. */
export function visibleModules(businessType: string, permissions: Set<string>) {
  const cfg = businessConfig(businessType);
  return MODULES.filter(
    (mod) =>
      (mod.permission === null || permissions.has(mod.permission)) &&
      (!mod.typed || cfg.modules.includes(mod.path)),
  );
}

/** Sidebar / page label for a module, using the business type's wording when it has one. */
export function moduleLabel(mod: AppModule, businessType: string, t: (k: string) => string) {
  return businessConfig(businessType).labels?.[mod.path] ?? t(mod.labelKey);
}
