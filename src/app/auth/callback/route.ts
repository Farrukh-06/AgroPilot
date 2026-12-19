import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/hesabim";
  // Only allow same-site relative redirects (prevents open redirect).
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/hesabim";
  const isReset = safeNext.startsWith("/reset-password") || type === "recovery";

  const supabase = await createClient();
  if (tokenHash && type && OTP_TYPES.includes(type)) {
    // Works on any device: no browser-bound code verifier is needed.
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  }

  // The link failed. Supabase reports an expired or used link with error params; otherwise the code could not be
  // exchanged, which happens when the link is opened in another browser or app than the one used to sign up.
  // For a sign-up link the e-mail is already confirmed by then, so a normal password sign-in works.
  const expired = !!(searchParams.get("error") || searchParams.get("error_code") || tokenHash);
  if (isReset) return NextResponse.redirect(`${origin}/forgot-password?link=${expired ? "expired" : "other_browser"}`);
  return NextResponse.redirect(`${origin}/sign-in?link=${expired ? "expired" : "confirmed"}`);
}
