import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { moduleLabel, visibleModules } from "@/config/modules";
import { getT } from "@/i18n/server";

export default async function ModulePage({ params }: { params: Promise<{ orgSlug: string; module: string }> }) {
  const { orgSlug, module } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();
  const mod = visibleModules(ctx.businessType, ctx.permissions).find((m) => m.path === module);
  if (!mod) notFound();
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-3xl rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center">
      <h1 className="text-xl font-semibold">{moduleLabel(mod, ctx.businessType, t)}</h1>
      <p className="mt-2 text-sm text-neutral-500">{t("mod.not_built")}</p>
    </div>
  );
}
