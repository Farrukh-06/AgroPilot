import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminActivityView, type ActivityData } from "@/components/admin-activity-view";

export const metadata: Metadata = { title: "AgroPilot · Fəaliyyət", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ org?: string; before?: string }> }) {
  const sp = await searchParams;
  const org = sp.org && UUID.test(sp.org) ? sp.org : null;
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? sp.before : null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_activity", { p_org: org, p_before: before, p_limit: 150 });
  // Anyone who is not a platform admin gets the same 404 as a page that does not exist.
  if (error || !data) notFound();
  return <AdminActivityView d={data as ActivityData} email={user.email ?? ""} org={org} before={before} />;
}
