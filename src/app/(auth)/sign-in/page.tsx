"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "@/app/actions";
import { AuthCard, Field } from "@/components/ui";
import { FormMessage, SubmitButton } from "@/components/form";
import { useT } from "@/i18n/client";

export default function SignInPage() {
  const t = useT();
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <AuthCard title={t("auth.sign_in")} subtitle={t("auth.sign_in_sub")}>
      <form action={action} className="space-y-4">
        <Field label={t("auth.email")} name="email" type="email" required autoComplete="email" />
        <Field label={t("auth.password")} name="password" type="password" required autoComplete="current-password" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>{t("auth.sign_in")}</SubmitButton>
      </form>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-green-700 hover:underline">{t("auth.forgot")}</Link>
        <Link href="/sign-up" className="text-green-700 hover:underline">{t("auth.create_account")}</Link>
      </div>
    </AuthCard>
  );
}
