import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { BillingData } from "@/lib/admin-billing";
import { AdminBillingOrgView } from "@/components/admin-billing-org-view";

export const metadata: Metadata = { title: "AgroPilot · Abunə", robots: { index: false, follow: false } };

export default async function BillingOrgPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(orgId)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_billing");
  if (error || !data) notFound();
  const b = data as BillingData;
  const o = b.organizations.find((x) => x.id === orgId);
  if (!o) notFound();
  return <AdminBillingOrgView o={o} today={b.today} email={user.email ?? ""} />;
}
