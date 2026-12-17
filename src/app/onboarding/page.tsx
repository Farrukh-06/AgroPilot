import { redirect } from "next/navigation";
import { getOnboardingState } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { BUSINESS } from "@/config/business-types";
import { BusinessStartForm, BusinessDetailsForm, OnboardingShell } from "./onboarding-form";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const state = await getOnboardingState(supabase, user.id);
  if (state.step === "done") redirect(`/${state.slug}/overview`);

  const { step } = await searchParams;
  const fullName = (user.user_metadata?.full_name as string | undefined) ?? "";

  if (state.step === "start" || step === "start") {
    // Pilot phase: a brand-new business needs a valid invite (saved at sign-up, or typed here). Platform admins are exempt.
    let needInvite = false;
    if (state.step === "start") {
      const saved = (user.user_metadata?.signup_invite as string | undefined) ?? null;
      const [{ data: st }, { data: isAdmin }] = await Promise.all([
        supabase.rpc("signup_status", { p_code: saved }),
        supabase.rpc("is_platform_admin"),
      ]);
      const s = st as { mode: string; invite: string } | null;
      needInvite = s?.mode !== "open" && s?.invite !== "valid" && !isAdmin;
    }
    const initial = state.step === "details"
      ? { businessType: state.businessType, name: state.org.name, country: state.org.country, region: state.region ?? "", city: state.org.city ?? "", phone: state.org.contact_phone ?? "", currency: state.currency }
      : undefined;
    return (
      <OnboardingShell step={1} name={fullName}>
        <BusinessStartForm initial={initial} needInvite={needInvite} />
      </OnboardingShell>
    );
  }

  return (
    <OnboardingShell step={2} name={fullName}>
      <BusinessDetailsForm config={BUSINESS[state.businessType]} orgName={state.org.name} />
    </OnboardingShell>
  );
}
