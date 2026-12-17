"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/app/actions";
import { AuthCard, Field } from "@/components/ui";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";
import { useT } from "@/i18n/client";

export default function ForgotPasswordPage() {
  const t = useT();
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  return (
    <AuthCard title={t("auth.reset_title")} subtitle={t("auth.reset_sub")}>
      <form action={action} onSubmit={keepValues(action)} className="space-y-4">
        <Field label={t("auth.email")} name="email" type="email" required autoComplete="email" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>{t("auth.send_link")}</SubmitButton>
      </form>
      <Link href="/sign-in" className="text-sm text-green-700 hover:underline">{t("auth.back_to_sign_in")}</Link>
    </AuthCard>
  );
}
