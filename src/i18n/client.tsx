"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { makeT, formatMoney, formatNumber, formatDate, type Locale, type TFunction } from "./index";

type Ctx = { locale: Locale; t: TFunction };
const I18nContext = createContext<Ctx>({ locale: "en", t: makeT("en") });

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: makeT(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const { locale, t } = useContext(I18nContext);
  return {
    locale,
    t,
    money: (n: number, currency: string) => formatMoney(n, locale, currency),
    num: (n: number, digits = 3) => formatNumber(n, locale, digits),
    date: (d: string | Date) => formatDate(d, locale),
  };
}
export const useT = () => useContext(I18nContext).t;
