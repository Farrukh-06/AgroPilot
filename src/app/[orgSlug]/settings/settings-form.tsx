"use client";
import { useActionState, useState } from "react";
import { updateOrgSettings } from "@/app/settings-actions";
import { BUSINESS, BUSINESS_TYPES, type BusinessType, type DetailField } from "@/config/business-types";
import { DetailInput } from "@/components/detail-input";
import { FormMessage, SubmitButton, keepValues } from "@/components/form";

const input = "app-control w-full rounded-lg border px-3 py-3 text-base outline-none transition focus:ring-2 focus:ring-primary/20";
const CURRENCIES = [["AZN", "Azərbaycan manatı"], ["USD", "ABŞ dolları"], ["EUR", "Avro"], ["TRY", "Türk lirəsi"], ["RUB", "Rusiya rublu"], ["GEL", "Gürcü larisi"]];
const TIMEZONES = ["Asia/Baku", "Asia/Tbilisi", "Europe/Istanbul", "Europe/Moscow", "Asia/Tashkent", "Asia/Almaty", "UTC"];

export type OrgValues = {
  name: string; country: string; region: string; city: string; phone: string; email: string;
  currency: string; timezone: string; businessType: BusinessType; details: Record<string, unknown>;
};

function L({ text, required, children }: { text: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-neutral-700">{text}{required && <span className="text-red-600"> *</span>}</span>
      {children}
    </label>
  );
}

export function OrgSettingsForm({ slug, initial }: { slug: string; initial: OrgValues }) {
  const [state, action, pending] = useActionState(updateOrgSettings, undefined);
  const [type, setType] = useState<BusinessType>(initial.businessType);
  const changed = type !== initial.businessType;
  const cfg = BUSINESS[initial.businessType];
  const wide = (f: DetailField) => f.kind === "multi" || (f.kind === "text" && (f.max ?? 0) > 100);
  const currencies = CURRENCIES.some(([c]) => c === initial.currency) ? CURRENCIES : [[initial.currency, initial.currency], ...CURRENCIES];
  const zones = TIMEZONES.includes(initial.timezone) ? TIMEZONES : [initial.timezone, ...TIMEZONES];

  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-8">
      <input type="hidden" name="slug" value={slug} />
      <section className="space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Biznes və əlaqə</h3>
        <L text="Biznesin adı" required><input name="name" required minLength={2} maxLength={120} defaultValue={initial.name} className={input} /></L>
        <div className="grid gap-4 sm:grid-cols-2">
          <L text="Ölkə" required><input name="country" required maxLength={80} defaultValue={initial.country} className={input} /></L>
          <L text="Rayon / region"><input name="region" maxLength={80} defaultValue={initial.region} className={input} /></L>
          <L text="Şəhər / kənd"><input name="city" maxLength={80} defaultValue={initial.city} className={input} /></L>
          <L text="Əlaqə telefonu"><input name="phone" type="tel" maxLength={40} defaultValue={initial.phone} className={input} /></L>
          <L text="Əlaqə e-poçtu"><input name="email" type="email" maxLength={254} defaultValue={initial.email} className={input} /></L>
          <L text="Valyuta" required>
            <select name="currency" defaultValue={initial.currency} className={input}>
              {currencies.map(([c, n]) => <option key={c} value={c}>{c} — {n}</option>)}
            </select>
          </L>
          <L text="Saat qurşağı" required>
            <select name="timezone" defaultValue={initial.timezone} className={input}>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </L>
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Biznes növü</h3>
        <L text="Fəaliyyət növü" required>
          <select name="businessType" value={type} onChange={(e) => setType(e.target.value as BusinessType)} className={input}>
            {BUSINESS_TYPES.map((v) => <option key={v} value={v}>{BUSINESS[v].emoji} {BUSINESS[v].label}</option>)}
          </select>
        </L>
        {changed && (
          <p role="note" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Biznes növü dəyişəndə menyu, iş paneli və məhsul sahələri yeni növə uyğunlaşır. Mövcud qeydləriniz silinmir, lakin bəzi bölmələr gizlənə bilər.
            Növə aid məlumatlar sıfırlanır — yadda saxladıqdan sonra yenidən doldurun.
          </p>
        )}
      </section>

      {!changed && cfg.details.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">{cfg.label}: fəaliyyət və ölçü</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {cfg.details.map((f) => (
              <div key={f.key} className={wide(f) ? "sm:col-span-2" : ""}><DetailInput f={f} value={initial.details[f.key]} /></div>
            ))}
          </div>
        </section>
      )}

      <FormMessage state={state} />
      <div className="flex justify-end"><SubmitButton pending={pending}>Yadda saxla</SubmitButton></div>
    </form>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <input readOnly value={url} aria-label="Dəvət linki" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-neutral-50 px-2 py-1.5 font-mono text-xs" />
      <button type="button" onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
        className="shrink-0 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
        {copied ? "Kopyalandı ✓" : "Kopyala"}
      </button>
    </div>
  );
}
