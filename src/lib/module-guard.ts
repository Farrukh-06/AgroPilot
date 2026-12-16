import { notFound } from "next/navigation";
import { getOrgContext, type OrgContext } from "@/lib/org-context";
import { visibleModules } from "@/config/modules";

/** Loads the org and 404s unless this module is enabled for its business type and the user may read it. */
export async function requireModule(slug: string, path: string): Promise<OrgContext> {
  const ctx = await getOrgContext(slug);
  if (!ctx || !visibleModules(ctx.businessType, ctx.permissions).some((m) => m.path === path && m.built)) notFound();
  return ctx;
}
