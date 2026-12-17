import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { BillingData } from "@/lib/admin-billing";
import { AdminBillingView } from "@/components/admin-billing-view";

export const metadata: Metadata = { title: "AgroPilot · Abunə və ödənişlər", robots: { index: false, follow: false } };

export default async function BillingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_billing");
  if (error || !data) notFound();
  return <AdminBillingView b={data as BillingData} email={user.email ?? ""} />;
}
