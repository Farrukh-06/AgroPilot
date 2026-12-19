import { isSafeNext } from "@/lib/safe-next";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

const AUTH_PAGES = ["/sign-in", "/sign-up", "/forgot-password"];
/** Privacy policy and terms must be readable without an account (linked from sign-up and the landing page). */
const LEGAL_PAGES = ["/mexfilik", "/sertler"];

function redirectTo(request: NextRequest, path: string, from: NextResponse) {
  const res = NextResponse.redirect(new URL(path, request.url));
  from.cookies.getAll().forEach((c) => res.cookies.set(c));
  return res;
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Google Search Console ownership file (public/google….html) must be reachable without a login.
  const isPublic = path === "/" || path === "/robots.txt" || path === "/sitemap.xml" || /^\/google[0-9a-f]+\.html$/.test(path) || AUTH_PAGES.includes(path) || LEGAL_PAGES.includes(path) || path.startsWith("/auth/");
  const hasSupabaseConfig = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );

  if (!hasSupabaseConfig) {
    const response = NextResponse.next({ request });
    return isPublic ? response : redirectTo(request, "/sign-in", response);
  }

  const { response, user } = await updateSession(request);

  if (!user && !isPublic) {
    // Invitation links bring the person back after signing in / up.
    const next = isSafeNext(path) ? `?next=${encodeURIComponent(path)}` : "";
    return redirectTo(request, `/sign-in${next}`, response);
  }
  if (user && AUTH_PAGES.includes(path)) return redirectTo(request, "/hesabim", response);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
