import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AdminUsersData } from "@/lib/admin-users";
import { AdminNoticesView } from "@/components/admin-notices-view";

export const metadata: Metadata = { title: "AgroPilot · Xəbərdarlıqlar", robots: { index: false, follow: false } };

export default async function AdminNoticesPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_users");
  if (error || !data) notFound();
  return <AdminNoticesView data={data as AdminUsersData} email={user.email ?? ""} preselect={org && /^[0-9a-f-]{36}$/i.test(org) ? org : undefined} />;
}
