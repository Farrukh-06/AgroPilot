import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { getT } from "@/i18n/server";
import { AuthCard } from "@/components/ui";
import { SignUpForm } from "@/components/sign-up-form";
import { accessRequestUrl } from "@/lib/contact";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Status = { mode: "invite" | "open"; invite: "none" | "valid" | "invalid" | "used" | "expired" | "revoked" };

const INVITE_PROBLEM: Partial<Record<Status["invite"], string>> = {
  invalid: "Bu dəvət kodu tapılmadı. Kodu yoxlayın və ya bizdən yenisini istəyin.",
  expired: "Bu dəvət kodunun müddəti bitib. WhatsApp-da yeni kod istəyin.",
  revoked: "Bu dəvət kodu ləğv edilib. WhatsApp-da yeni kod istəyin.",
  used: "Bu dəvət kodu artıq istifadə olunub. Hesabınız varsa, daxil olun.",
};

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string; invite?: string }> }) {
  const { next, invite } = await searchParams;
  const nextOk = safeNext(next) ?? undefined;
  const code = (invite ?? "").replace(/[^A-Za-z0-9]/g, "").toLowerCase().slice(0, 40);
  const supabase = await createClient();
  const { data } = await supabase.rpc("signup_status", { p_code: code || null });
  const status: Status = (data as Status | null) ?? { mode: "invite", invite: code ? "invalid" : "none" };
  const { t } = await getT();

  // Someone invited into an existing business by its owner joins that business, no signup invite needed.
  const employee = nextOk?.startsWith("/invite/") ?? false;
  if (status.mode === "open" || employee || status.invite === "valid") {
    return (
      <AuthCard title={t("auth.sign_up_title")} subtitle={t("auth.sign_up_sub")}>
        <SignUpForm next={nextOk} invite={status.invite === "valid" ? code : undefined} />
      </AuthCard>
    );
  }

  const problem = code ? INVITE_PROBLEM[status.invite] : undefined;
  return (
    <AuthCard title="Qeydiyyat dəvətlədir" subtitle="AgroPilot hazırda seçilmiş aqrar bizneslərlə sınaq mərhələsindədir.">
      <div data-testid="invite-gate" className="space-y-4">
        <p className="text-sm text-neutral-600">
          Qoşulmaq üçün bizə WhatsApp-da yazın: biznesinizi qısaca tanıdın, sizə şəxsi dəvət linki göndərək və ilk qurulumda kömək edək.
        </p>
        <a href={accessRequestUrl()} target="_blank" rel="noopener noreferrer" data-testid="invite-whatsapp"
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800">
          WhatsApp-da yazın · 077 567 60 70
        </a>
        <div className="flex items-center gap-3 text-xs text-neutral-400"><span className="h-px flex-1 bg-neutral-200" />Dəvət kodunuz var?<span className="h-px flex-1 bg-neutral-200" /></div>
        <form method="get" action="/sign-up" className="flex gap-2">
          <label className="sr-only" htmlFor="invite">Dəvət kodu</label>
          <input id="invite" name="invite" required defaultValue={code} placeholder="Məs.: 9026f50d6b41" autoComplete="off" maxLength={40}
            className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/20" />
          <button className="shrink-0 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50">Davam et</button>
        </form>
        {problem && <p role="status" data-testid="invite-problem" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{problem}</p>}
        <p className="text-sm text-neutral-500">
          {t("auth.have_account")} <Link href="/sign-in" className="text-primary hover:underline">{t("auth.sign_in")}</Link>
        </p>
      </div>
    </AuthCard>
  );
}
