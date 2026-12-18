"use client";
import Link from "next/link";
import { use, useActionState } from "react";
import { signIn } from "@/app/actions";
import { safeNext } from "@/lib/safe-next";
import { AuthCard, Field } from "@/components/ui";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";
import { useT } from "@/i18n/client";

export default function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; link?: string }> }) {
  const { next, link } = use(searchParams);
  const nextOk = safeNext(next) ?? undefined;
  const q = nextOk ? `?next=${encodeURIComponent(nextOk)}` : "";
  const t = useT();
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <AuthCard title={t("auth.sign_in")} subtitle={t("auth.sign_in_sub")}>
      {link === "confirmed" && !state && <p role="status" data-testid="link-notice" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{t("auth.link_confirmed")}</p>}
      {link === "expired" && !state && <p role="alert" data-testid="link-notice" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{t("auth.link_expired")}</p>}
      <form action={action} onSubmit={keepValues(action)} className="space-y-4">
        {nextOk && <input type="hidden" name="next" value={nextOk} />}
        <Field label={t("auth.email")} name="email" type="email" required autoComplete="email" />
        <Field label={t("auth.password")} name="password" type="password" required autoComplete="current-password" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>{t("auth.sign_in")}</SubmitButton>
      </form>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-primary hover:underline">{t("auth.forgot")}</Link>
        <Link href={`/sign-up${q}`} className="text-primary hover:underline">{t("auth.create_account")}</Link>
      </div>
    </AuthCard>
  );
}
