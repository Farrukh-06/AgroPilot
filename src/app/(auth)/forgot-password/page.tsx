"use client";
import Link from "next/link";
import { use, useActionState } from "react";
import { requestPasswordReset } from "@/app/actions";
import { AuthCard, Field } from "@/components/ui";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";
import { useT } from "@/i18n/client";

export default function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const { link } = use(searchParams);
  const t = useT();
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  return (
    <AuthCard title={t("auth.reset_title")} subtitle={t("auth.reset_sub")}>
      {(link === "expired" || link === "other_browser") && !state && (
        <p role="alert" data-testid="link-notice" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{t(link === "expired" ? "auth.reset_link_expired" : "auth.reset_link_other_browser")}</p>
      )}
      <form action={action} onSubmit={keepValues(action)} className="space-y-4">
        <Field label={t("auth.email")} name="email" type="email" required autoComplete="email" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>{t("auth.send_link")}</SubmitButton>
      </form>
      <Link href="/sign-in" className="text-sm text-green-700 hover:underline">{t("auth.back_to_sign_in")}</Link>
    </AuthCard>
  );
}
