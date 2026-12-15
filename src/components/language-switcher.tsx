"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocale } from "@/app/actions";
import { LOCALES } from "@/i18n";
import { useI18n } from "@/i18n/client";

export default function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={t("common.language")}
      value={locale}
      disabled={pending}
      onChange={(e) => start(async () => { await setLocale(e.target.value); router.refresh(); })}
      className={`rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-sm ${className}`}
    >
      {LOCALES.map((l) => (
        <option key={l} value={l}>{t(`lang.${l}`)}</option>
      ))}
    </select>
  );
}
