"use client";
import Link from "next/link";
import { use, useActionState } from "react";
import { signUp } from "@/app/actions";
import { safeNext } from "@/lib/safe-next";
import { AuthCard, Field } from "@/components/ui";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";
import { useT } from "@/i18n/client";

export default function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = use(searchParams);
  const nextOk = safeNext(next) ?? undefined;
  const q = nextOk ? `?next=${encodeURIComponent(nextOk)}` : "";
  const t = useT();
  const [state, action, pending] = useActionState(signUp, undefined);
  return (
    <AuthCard title={t("auth.sign_up_title")} subtitle={t("auth.sign_up_sub")}>
      <form action={action} onSubmit={keepValues(action)} className="space-y-4">
        {nextOk && <input type="hidden" name="next" value={nextOk} />}
        <Field label={t("auth.full_name")} name="fullName" required autoComplete="name" />
        <Field label={t("auth.email")} name="email" type="email" required autoComplete="email" />
        <Field label={t("auth.password_min")} name="password" type="password" required autoComplete="new-password" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>{t("auth.create_account")}</SubmitButton>
      </form>
      <p className="text-sm text-neutral-500">
        {t("auth.have_account")} <Link href={`/sign-in${q}`} className="text-primary hover:underline">{t("auth.sign_in")}</Link>
      </p>
    </AuthCard>
  );
}
