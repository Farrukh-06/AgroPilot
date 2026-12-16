import type { ReactNode } from "react";
import type { DetailField } from "@/config/business-types";

const input = "app-control w-full rounded-lg border px-3 py-3 text-base outline-none transition focus:ring-2 focus:ring-primary/20";

function Label({ text, required, children }: { text: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-neutral-700">{text}{required && <span className="text-red-600"> *</span>}</span>
      {children}
    </label>
  );
}

/** One business-detail field (form name `d_<key>`), used by onboarding and settings. */
export function DetailInput({ f, value }: { f: DetailField; value?: unknown }) {
  const name = `d_${f.key}`;
  const str = value == null ? "" : String(value);
  if (f.kind === "select")
    return (
      <Label text={f.label} required={f.required}>
        <select name={name} required={f.required} defaultValue={str} className={input}>
          <option value="">Seçin…</option>
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Label>
    );
  if (f.kind === "multi") {
    const picked = Array.isArray(value) ? value.map(String) : [];
    return (
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-sm font-medium text-neutral-700">{f.label}</legend>
        <div className="flex flex-wrap gap-2">
          {f.options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-green-50">
              <input type="checkbox" name={name} value={o.value} defaultChecked={picked.includes(o.value)} className="accent-green-700" />{o.label}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (f.kind === "number")
    return (
      <Label text={f.suffix ? `${f.label} (${f.suffix})` : f.label} required={f.required}>
        <input name={name} type="number" inputMode="decimal" required={f.required} min={f.min} max={f.max} step={f.step ?? "any"} defaultValue={str} className={input} />
      </Label>
    );
  return (
    <Label text={f.label} required={f.required}>
      <input name={name} required={f.required} maxLength={f.max ?? 200} placeholder={f.placeholder} defaultValue={str} className={input} />
    </Label>
  );
}
