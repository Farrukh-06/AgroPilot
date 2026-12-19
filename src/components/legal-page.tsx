import type { ReactNode } from "react";
import Link from "next/link";
import { BrandMark } from "./landing-brand";
import { LEGAL_DATE, LEGAL_EMAIL, LEGAL_EXISTING_USERS_FROM, LEGAL_PHONE } from "@/lib/legal";

export { LEGAL_EMAIL, LEGAL_PHONE };

/** Shared layout for /mexfilik and /sertler: brand header, readable column, links between the two. */
export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <BrandMark />
          <nav className="flex gap-4 text-sm" aria-label="Hüquqi sənədlər">
            <Link href="/mexfilik" className="text-neutral-700 hover:text-green-800">Məxfilik</Link>
            <Link href="/sertler" className="text-neutral-700 hover:text-green-800">Şərtlər</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <article className="legal-doc rounded-2xl border border-neutral-200 bg-white p-5 sm:p-10">
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm text-neutral-500">Qüvvəyə minmə tarixi: {LEGAL_DATE} (yeni istifadəçilər üçün); {LEGAL_EXISTING_USERS_FROM} (bu tarixdən əvvəl qeydiyyatdan keçmiş istifadəçilər üçün).</p>
          <p className="mt-6 text-neutral-700">{intro}</p>
          {children}
        </article>
        <p className="mt-6 text-center text-sm text-neutral-500">
          Sualınız var? <a className="text-green-700 hover:underline" href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a> · WhatsApp {LEGAL_PHONE}
        </p>
      </main>
    </div>
  );
}

/** Numbered section with a heading. */
export function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-8" aria-labelledby={`s${n}`}>
      <h2 id={`s${n}`} className="text-lg font-semibold text-neutral-900">{n}. {title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-neutral-700">{children}</div>
    </section>
  );
}

export function List({ items }: { items: ReactNode[] }) {
  return <ul className="list-disc space-y-1.5 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
}
