"use client";
import { useActionState } from "react";
import { updatePassword } from "@/app/actions";
import { AuthCard, Field } from "@/components/ui";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";
import { useT } from "@/i18n/client";

export default function ResetPasswordPage() {
  const t = useT();
  const [state, action, pending] = useActionState(updatePassword, undefined);
  return (
    <AuthCard title={t("auth.new_password_title")}>
      <form action={action} onSubmit={keepValues(action)} className="space-y-4">
        <Field label={t("auth.new_password")} name="password" type="password" required autoComplete="new-password" />
        <Field label={t("auth.confirm_password")} name="confirm" type="password" required autoComplete="new-password" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>{t("auth.update_password")}</SubmitButton>
      </form>
    </AuthCard>
  );
}
