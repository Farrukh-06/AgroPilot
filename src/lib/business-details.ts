import type { BusinessTypeConfig } from "@/config/business-types";

/** Validates step-2 answers against the business type's field list; unknown keys are dropped. */
export function parseDetails(cfg: BusinessTypeConfig, formData: FormData): { details?: Record<string, unknown>; error?: string } {
  const details: Record<string, unknown> = {};
  for (const f of cfg.details) {
    if (f.kind === "multi") {
      const vals = formData.getAll(`d_${f.key}`).map(String).filter((x) => f.options.some((o) => o.value === x));
      if (f.required && vals.length === 0) return { error: "err.required" };
      if (vals.length) details[f.key] = vals;
      continue;
    }
    const raw = String(formData.get(`d_${f.key}`) ?? "").trim();
    if (!raw) {
      if (f.required) return { error: "err.required" };
      continue;
    }
    if (f.kind === "number") {
      const n = Number(raw.replace(",", "."));
      if (!Number.isFinite(n)) return { error: "err.number" };
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) return { error: "err.out_of_range" };
      details[f.key] = n;
    } else if (f.kind === "select") {
      if (!f.options.some((o) => o.value === raw)) return { error: "err.generic" };
      details[f.key] = raw;
    } else {
      details[f.key] = raw.slice(0, f.max ?? 200);
    }
  }
  return { details };
}

