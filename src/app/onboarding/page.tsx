import { redirect } from "next/navigation";
import { getWorkspacePath } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import OnboardingForm from "./onboarding-form";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const workspacePath = await getWorkspacePath(supabase, user.id);
  if (workspacePath) redirect(workspacePath);

  return <OnboardingForm />;
}
