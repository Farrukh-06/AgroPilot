"use client";
import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { completeOnboarding, signOut, startOnboarding } from "@/app/actions";
import { BUSINESS, BUSINESS_TYPES, type BusinessType, type BusinessTypeConfig, type DetailField } from "@/config/business-types";
import { FormMessage, SubmitButton } from "@/components/form";
import { LogoMark } from "@/components/icons";

const input = "app-control w-full rounded-lg border px-3 py-3 text-base outline-none transition focus:ring-2 focus:ring-primary/20";

function Label({ text, required, children }: { text: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-neutral-700">{text}{required && <span className="text-red-600"> *</span>}</span>
      {children}
    </label>
  );
}

export function OnboardingShell({ step, name, children }: { step: 1 | 2; name: string; children: ReactNode }) {
  const steps = ["Hesab", "Biznes növü", "Biznes məlumatları", "İş paneli"];
  const current = step + 1;
  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3"><LogoMark /><p className="text-xl font-bold tracking-tight text-foreground">AgroPilot</p></div>
          <form action={signOut}><button className="text-sm text-neutral-500 hover:underline">Çıxış</button></form>
        </div>
        <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Quraşdırma addımları">
          {steps.map((s, i) => {
            const n = i + 1;
            const state = n < current ? "done" : n === current ? "current" : "todo";
            return (
              <li key={s} aria-current={state === "current" ? "step" : undefined}>
                <div className={`h-1.5 rounded-full ${state === "todo" ? "bg-neutral-200" : "bg-primary"}`} />
                <p className={`mt-2 text-xs ${state === "current" ? "font-semibold text-neutral-900" : "text-neutral-500"}`}>{n}. {s}</p>
              </li>
            );
          })}
        </ol>
        {step === 1 && name && <p className="mb-2 text-sm text-neutral-500">Xoş gəlmisiniz, {name}!</p>}
        {children}
      </div>
    </main>
  );
}

type StartValues = { businessType: BusinessType; name: string; country: string; region: string; city: string; phone: string; currency: string };

export function BusinessStartForm({ initial }: { initial?: StartValues }) {
  const [state, action, pending] = useActionState(startOnboarding, undefined);
  const [type, setType] = useState<BusinessType | "">(initial?.businessType ?? "");
  return (
    <form action={action} className="app-auth-panel space-y-8 rounded-2xl border p-6 sm:p-8">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Biznesiniz nə ilə məşğuldur?</h1>
        <p className="mt-1 text-sm text-neutral-500">Seçiminizə uyğun iş paneli, ehtiyat kateqoriyaları və hesabatlar hazırlanacaq.</p>
      </div>

      <fieldset>
        <legend className="sr-only">Biznes növü</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {BUSINESS_TYPES.map((v) => {
            const b = BUSINESS[v];
            const on = type === v;
            return (
              <label key={v} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${on ? "border-primary bg-green-50 ring-2 ring-primary/20" : "border-neutral-200 bg-white hover:border-neutral-300"}`}>
                <input type="radio" name="businessType" value={v} checked={on} onChange={() => setType(v)} className="mt-1 h-4 w-4 accent-green-700" required />
                <span>
                  <span className="block text-sm font-semibold text-neutral-900"><span aria-hidden="true">{b.emoji}</span> {b.label}</span>
                  <span className="mt-0.5 block text-xs text-neutral-500">{b.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Biznes və yerləşmə</h2>
        <Label text="Biznesin adı" required><input name="name" required minLength={2} maxLength={120} defaultValue={initial?.name} className={input} autoComplete="organization" /></Label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Label text="Ölkə" required><input name="country" required defaultValue={initial?.country ?? "Azərbaycan"} maxLength={80} className={input} /></Label>
          <Label text="Rayon / region"><input name="region" defaultValue={initial?.region} maxLength={80} placeholder="Məs.: Lənkəran" className={input} /></Label>
          <Label text="Şəhər / kənd"><input name="city" defaultValue={initial?.city} maxLength={80} className={input} /></Label>
          <Label text="Əlaqə telefonu"><input name="phone" type="tel" defaultValue={initial?.phone} maxLength={40} className={input} autoComplete="tel" /></Label>
          <Label text="Valyuta" required>
            <select name="currency" defaultValue={initial?.currency ?? "AZN"} className={input}>
              <option value="AZN">AZN — Azərbaycan manatı</option>
              <option value="USD">USD — ABŞ dolları</option>
              <option value="EUR">EUR — Avro</option>
              <option value="TRY">TRY — Türk lirəsi</option>
              <option value="RUB">RUB — Rusiya rublu</option>
              <option value="GEL">GEL — Gürcü larisi</option>
            </select>
          </Label>
        </div>
      </section>

      <FormMessage state={state} />
      <div className="flex justify-end"><SubmitButton pending={pending}>Davam et →</SubmitButton></div>
    </form>
  );
}

function DetailInput({ f }: { f: DetailField }) {
  const name = `d_${f.key}`;
  if (f.kind === "select")
    return (
      <Label text={f.label} required={f.required}>
        <select name={name} required={f.required} defaultValue="" className={input}>
          <option value="">Seçin…</option>
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Label>
    );
  if (f.kind === "multi")
    return (
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-sm font-medium text-neutral-700">{f.label}</legend>
        <div className="flex flex-wrap gap-2">
          {f.options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-green-50">
              <input type="checkbox" name={name} value={o.value} className="accent-green-700" />{o.label}
            </label>
          ))}
        </div>
      </fieldset>
    );
  if (f.kind === "number")
    return (
      <Label text={f.suffix ? `${f.label} (${f.suffix})` : f.label} required={f.required}>
        <input name={name} type="number" inputMode="decimal" required={f.required} min={f.min} max={f.max} step={f.step ?? "any"} className={input} />
      </Label>
    );
  return (
    <Label text={f.label} required={f.required}>
      <input name={name} required={f.required} maxLength={f.max ?? 200} placeholder={f.placeholder} className={input} />
    </Label>
  );
}

export function BusinessDetailsForm({ config, orgName }: { config: BusinessTypeConfig; orgName: string }) {
  const [state, action, pending] = useActionState(completeOnboarding, undefined);
  const wide = (f: DetailField) => f.kind === "multi" || (f.kind === "text" && (f.max ?? 0) > 100);
  return (
    <form action={action} className="app-auth-panel space-y-8 rounded-2xl border p-6 sm:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-medium text-green-700"><span aria-hidden="true">{config.emoji}</span> {config.label}</p>
          <h1 className="mt-1 text-xl font-semibold text-neutral-900">{orgName} haqqında bir neçə sual</h1>
          <p className="mt-1 text-sm text-neutral-500">Bu məlumatlar iş panelinizi biznesinizə uyğunlaşdırmaq üçün istifadə olunur.</p>
        </div>
        <Link href="/onboarding?step=start" className="shrink-0 text-sm font-medium text-green-700 hover:underline">← Biznes növünü dəyiş</Link>
      </div>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Fəaliyyət və ölçü</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {config.details.map((f) => (
            <div key={f.key} className={wide(f) ? "sm:col-span-2" : ""}><DetailInput f={f} /></div>
          ))}
        </div>
        {config.site && (
          <p className="text-xs text-neutral-500">
            Hər {config.site.singular.toLowerCase()} üçün ayrıca qeyd yaradılacaq; adlarını və sahələrini sonra “{config.site.plural}” bölməsində dəqiqləşdirə bilərsiniz.
          </p>
        )}
      </section>

      {config.categories.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Ehtiyat kateqoriyaları</h2>
            <p className="mt-1 text-sm text-neutral-500">İşlədiyiniz məhsul qruplarını seçin. Sonra əlavə edə və ya dəyişə bilərsiniz.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {config.categories.map((c) => (
              <label key={c} className="flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-green-50">
                <input type="checkbox" name="categories" value={c} defaultChecked className="accent-green-700" />{c}
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Anbar</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Label text="Əsas anbarın adı"><input name="warehouse" defaultValue={config.warehouseDefault} maxLength={80} className={input} /></Label>
        </div>
      </section>

      <FormMessage state={state} />
      <div className="flex justify-end"><SubmitButton pending={pending}>İş panelini yarat →</SubmitButton></div>
    </form>
  );
}
