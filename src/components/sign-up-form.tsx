"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signUp } from "@/app/actions";
import { Field } from "@/components/ui";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";
import { useT } from "@/i18n/client";

export function SignUpForm({ next, invite }: { next?: string; invite?: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(signUp, undefined);
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <>
      {invite && (
        <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800" data-testid="invite-ok">
          Dəvət kodu qəbul edildi: <span className="font-mono font-semibold">{invite}</span>
        </p>
      )}
      <form action={action} onSubmit={keepValues(action)} className="space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        {invite && <input type="hidden" name="invite" value={invite} />}
        <Field label={t("auth.full_name")} name="fullName" required autoComplete="name" />
        <Field label={t("auth.email")} name="email" type="email" required autoComplete="email" />
        <Field label={t("auth.password_min")} name="password" type="password" required autoComplete="new-password" />
        <FormMessage state={state} />
        <SubmitButton pending={pending}>{t("auth.create_account")}</SubmitButton>
        <p className="text-xs leading-relaxed text-neutral-500" data-testid="signup-consent">
          Hesab yaratmaqla <Link href="/sertler" target="_blank" className="text-primary hover:underline">İstifadə şərtlərini</Link> və{" "}
          <Link href="/mexfilik" target="_blank" className="text-primary hover:underline">Məxfilik siyasətini</Link> qəbul edir, məlumatlarınızın bu sənədlərə uyğun emalına razılıq verirsiniz.
        </p>
      </form>
      <p className="text-sm text-neutral-500">
        {t("auth.have_account")} <Link href={`/sign-in${q}`} className="text-primary hover:underline">{t("auth.sign_in")}</Link>
      </p>
    </>
  );
}
