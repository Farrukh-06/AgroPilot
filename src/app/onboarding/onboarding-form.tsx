"use client";
import { useActionState, useState } from "react";
import { createOrganization, signOut } from "@/app/actions";
import { ACTIVITIES } from "@/config/activities";
import { Field } from "@/components/ui";
import { FormMessage, SubmitButton } from "@/components/form";
import LanguageSwitcher from "@/components/language-switcher";
import { useI18n } from "@/i18n/client";
import type { Locale } from "@/i18n";

const isAzerbaijan = (c: string) => ["azerbaijan", "azərbaycan", "azerbaycan", "азербайджан"].includes(c.trim().toLowerCase());

export default function OnboardingForm() {
  const { t, locale } = useI18n();
  const [state, action, pending] = useActionState(createOrganization, undefined);
  const [country, setCountry] = useState("Azerbaijan");
  const [touched, setTouched] = useState(false);
  const [chosen, setChosen] = useState<Locale>("az");
  // Azerbaijani by default when the business is in Azerbaijan; otherwise the current UI language.
  const orgLocale: Locale = touched ? chosen : isAzerbaijan(country) ? "az" : locale;

  return (
    <main className="min-h-screen bg-neutral-50 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <p className="text-2xl font-bold tracking-tight text-green-800">AgroPilot</p>
          <LanguageSwitcher />
        </div>
        <form action={action} className="space-y-8 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
          <div>
            <h1 className="text-xl font-semibold">{t("ob.title")}</h1>
            <p className="mt-1 text-sm text-neutral-500">{t("ob.sub")}</p>
          </div>

          <section className="space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">{t("ob.details")}</h2>
            <Field label={t("ob.business_name")} name="name" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-neutral-700">{t("ob.country")}</span>
                <input name="country" required value={country} onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/20" />
              </label>
              <Field label={t("ob.city")} name="city" />
              <Field label={t("ob.phone")} name="phone" type="tel" />
              <Field label={t("ob.email")} name="email" type="email" />
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">{t("ob.activities")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {ACTIVITIES.map((a) => (
                <label key={a.value}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-neutral-200 p-3 transition has-[:checked]:border-green-600 has-[:checked]:bg-green-50">
                  <input type="checkbox" name="activities" value={a.value} className="mt-1 h-4 w-4 accent-green-700" />
                  <span>
                    <span className="block text-sm font-medium">{t(`act.${a.value}`)}</span>
                    <span className="block text-xs text-neutral-500">{t(`act.${a.value}.d`)}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">{t("ob.settings")}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("ob.currency")} name="currency" required defaultValue="AZN" maxLength={3} />
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-neutral-700">{t("ob.language")}</span>
                <select name="locale" value={orgLocale}
                  onChange={(e) => { setTouched(true); setChosen(e.target.value as Locale); }}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
                  <option value="en">{t("lang.en")}</option>
                  <option value="az">{t("lang.az")}</option>
                  <option value="ru">{t("lang.ru")}</option>
                </select>
              </label>
            </div>
          </section>

          <FormMessage state={state} />
          <SubmitButton pending={pending}>{t("ob.submit")}</SubmitButton>
        </form>
        <form action={signOut} className="mt-4 text-center">
          <button className="text-sm text-neutral-500 hover:underline">{t("common.sign_out")}</button>
        </form>
      </div>
    </main>
  );
}
