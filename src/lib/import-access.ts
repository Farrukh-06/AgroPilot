import { visibleModules } from "@/config/modules";
import type { OrgContext } from "@/lib/org-context";
import { IMPORT_DEFS, IMPORT_KINDS, type ImportKind } from "@/lib/imports";

export const asImportKind = (v: unknown): ImportKind | null =>
  IMPORT_KINDS.includes(v as ImportKind) ? (v as ImportKind) : null;

/** Import kinds this member may use: the module is enabled for the business type and they can write to it. */
export function allowedImportKinds(ctx: OrgContext): ImportKind[] {
  const mods = visibleModules(ctx.businessType, ctx.permissions);
  return IMPORT_KINDS.filter((k) => {
    const d = IMPORT_DEFS[k];
    return mods.some((m) => m.path === d.module && m.built) && ctx.permissions.has(d.writePerm);
  });
}

/** Whether this member may also add opening debts / stock with the import. */
export function canAddBalances(ctx: OrgContext, kind: ImportKind) {
  if (kind === "products") return true;
  return ctx.permissions.has(kind === "customers" ? "sales.write" : "purchases.write");
}
