import { redirect } from "next/navigation";
import LandingPage from "@/components/landing-page";
import { getWorkspacePath } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return <LandingPage />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const workspacePath = await getWorkspacePath(supabase, user.id);
    redirect(workspacePath ?? "/onboarding");
  }

  return <LandingPage />;
}
