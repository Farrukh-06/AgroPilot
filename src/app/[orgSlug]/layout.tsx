import { notFound, redirect } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { moduleLabel, visibleModules } from "@/config/modules";
import { businessConfig } from "@/config/business-types";
import { getT } from "@/i18n/server";
import Sidebar from "@/components/sidebar";
import { createClient } from "@/lib/supabase/server";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();
  // Business details not saved yet: finish onboarding first.
  if (!ctx.onboardingComplete) redirect("/onboarding");
  const { t } = await getT();
  // Platform admins get a link to /admin (the RPC answers false for everyone else).
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");

  const items = visibleModules(ctx.businessType, ctx.permissions).map((m) => ({
    key: m.key, labelKey: m.labelKey, label: moduleLabel(m, ctx.businessType, t), href: `/${ctx.org.slug}/${m.path}`, built: m.built, group: m.group,
  }));

  return (
    <div className="min-h-screen bg-[#f5f7f6] lg:flex">
      <Sidebar orgName={ctx.org.name} businessLabel={businessConfig(ctx.businessType).short} roleName={t(`role.${ctx.role.key}`)} email={ctx.user.email ?? ""} items={items} isAdmin={isAdmin === true} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8 xl:px-10">{children}</main>
    </div>
  );
}
