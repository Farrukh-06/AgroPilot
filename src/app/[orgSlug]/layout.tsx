import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { visibleModules } from "@/config/modules";
import { getT } from "@/i18n/server";
import Sidebar from "@/components/sidebar";

export default async function OrgLayout({ children, params }: { children: React.ReactNode; params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();
  const { t } = await getT();

  const items = visibleModules(ctx.activities, ctx.permissions).map((m) => ({
    key: m.key, labelKey: m.labelKey, href: `/${ctx.org.slug}/${m.path}`, built: m.built, group: m.group,
  }));

  return (
    <div className="min-h-screen bg-background lg:flex">
      <Sidebar orgName={ctx.org.name} roleName={t(`role.${ctx.role.key}`)} email={ctx.user.email ?? ""} items={items} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8 xl:px-10">{children}</main>
    </div>
  );
}
