import { redirect, RedirectType } from "next/navigation";
import { getWorkspacePath } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

/** "My account": sends a signed-in user to their dashboard, or to onboarding when setup is unfinished. */
export default async function AccountRedirect() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in", RedirectType.replace);
  redirect((await getWorkspacePath(supabase, user.id)) ?? "/onboarding", RedirectType.replace);
}
