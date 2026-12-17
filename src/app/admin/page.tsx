import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminDashboard, type Overview } from "@/components/admin-dashboard";

export const metadata: Metadata = { title: "AgroPilot · Admin", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_overview");
  // Anyone who is not a platform admin gets the same 404 as a page that does not exist.
  if (error || !data) notFound();
  return <AdminDashboard o={data as Overview} email={user.email ?? ""} />;
}
