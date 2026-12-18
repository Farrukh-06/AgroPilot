import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AdminUsersData } from "@/lib/admin-users";
import { AdminUsersView } from "@/components/admin-users-view";

export const metadata: Metadata = { title: "AgroPilot · İstifadəçilər", robots: { index: false, follow: false } };

export default async function AdminUsersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_users");
  if (error || !data) notFound();
  return <AdminUsersView data={data as AdminUsersData} email={user.email ?? ""} />;
}
