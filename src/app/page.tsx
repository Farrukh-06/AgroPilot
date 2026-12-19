import LandingPage from "@/components/landing-page";
import { createClient } from "@/lib/supabase/server";
import type { Metadata } from "next";

const DESCRIPTION = "Aqrokimya mağazaları, istixanalar və fermerlər üçün uçot proqramı: anbar qalığı, satış və nisyə borclar, təchizatçılar, xərclər, məhsul yığımı və hesabatlar — bir yerdə, Azərbaycan dilində.";

export const metadata: Metadata = {
  title: "AgroPilot — aqrar biznes üçün anbar, satış və borc uçotu",
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website", locale: "az_AZ", url: "/", siteName: "AgroPilot",
    title: "AgroPilot — aqrar biznesinizi bir yerdən idarə edin",
    description: DESCRIPTION,
  },
};

export default async function Home() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return <LandingPage />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Signed-in visitors see the landing page too, with a "go to my account" button instead of sign-in.
  return <LandingPage signedIn={!!user} />;
}
