import type { ActivityType } from "./activities";

export type AppModule = {
  key: string;
  /** Dictionary key for the label */
  labelKey: string;
  /** URL segment under /[orgSlug]/ */
  path: string;
  /** Required permission key, or null if every member can see it. */
  permission: string | null;
  /** Activities that enable this module, or null for all activities. */
  activities: ActivityType[] | null;
  /** false = not implemented yet (shown as "Soon", never as working). */
  built: boolean;
  group: "main" | "inventory" | "trade" | "finance" | "system";
};

const m = (path: string, permission: string | null, group: AppModule["group"], built = false, activities: ActivityType[] | null = null): AppModule => ({
  group,
  key: path,
  labelKey: `nav.${path.replace(/-/g, "_")}`,
  path,
  permission,
  activities,
  built,
});

export const MODULES: AppModule[] = [
  m("overview", null, "main", true),
  m("inventory", "inventory.read", "inventory", true),
  m("products", "inventory.read", "inventory", true),
  m("warehouses", "inventory.read", "inventory", true),
  m("stock-movements", "inventory.read", "inventory", true),
  m("purchases", "purchases.read", "trade", false),
  m("sales", "sales.read", "trade", false),
  m("customers", "contacts.read", "trade", false),
  m("suppliers", "contacts.read", "trade", false),
  m("income", "finance.read", "finance", false),
  m("expenses", "finance.read", "finance", false),
  m("payments", "finance.read", "finance", false),
  m("reports", "reports.read", "finance", false),
  m("settings", "org.manage", "system", false),
];

export function visibleModules(activities: ActivityType[], permissions: Set<string>) {
  return MODULES.filter(
    (mod) =>
      (mod.permission === null || permissions.has(mod.permission)) &&
      (mod.activities === null || mod.activities.some((a) => activities.includes(a))),
  );
}
