import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminInvitesView, type InvitesData } from "@/components/admin-invites-view";

export const metadata: Metadata = { title: "AgroPilot · Dəvətlər", robots: { index: false, follow: false } };

export default async function InvitesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data, error } = await supabase.rpc("admin_signup_invites");
  // Anyone who is not a platform admin gets the same 404 as a page that does not exist.
  if (error || !data) notFound();
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  return <AdminInvitesView d={data as InvitesData} email={user.email ?? ""} origin={origin} now={new Date().toISOString()} />;
}
