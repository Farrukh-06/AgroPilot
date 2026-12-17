"use client";

import { useRef, useState } from "react";
import type { UploadResponse, PreviewRow } from "@/app/[orgSlug]/import/upload/route";

type Kind = "products" | "customers" | "suppliers";
type Preview = Extract<UploadResponse, { committed: false }>;
type Result = Extract<UploadResponse, { committed: true }>["result"];

// Formatted by hand: some phone browsers lack Azerbaijani number formats ("1.250,75 ₼" everywhere).
const group = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const money = (n: number) => {
  const [i, d] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "−" : ""}${group(i)},${d} ₼`;
};
const num = (n: number) => {
  const [i, d] = String(Math.round(Math.abs(n) * 1000) / 1000).split(".");
  return `${n < 0 ? "−" : ""}${group(i)}${d ? `,${d}` : ""}`;
};
const day = (iso: unknown) => (typeof iso === "string" && iso ? iso.split("-").reverse().join(".") : "");

const COLS: Record<Kind, { key: string; label: string; fmt?: (v: unknown) => string; right?: boolean }[]> = {
  products: [
    { key: "name", label: "Ad" },
    { key: "unit", label: "Vahid" },
    { key: "category", label: "Kateqoriya" },
    { key: "qty", label: "Qalıq", right: true, fmt: (v) => (v == null ? "" : num(Number(v))) },
    { key: "unit_cost", label: "Maya dəyəri", right: true, fmt: (v) => (v == null ? "" : money(Number(v))) },
    { key: "warehouse", label: "Anbar" },
  ],
  customers: [
    { key: "name", label: "Ad" },
    { key: "phone", label: "Telefon" },
    { key: "debt", label: "Borc", right: true, fmt: (v) => (v == null ? "" : money(Number(v))) },
    { key: "debt_date", label: "Borc tarixi", fmt: day },
    { key: "due", label: "Ödəniş tarixi", fmt: day },
  ],
  suppliers: [],
};
COLS.suppliers = COLS.customers;

const STATUS = {
  ready: { label: "Hazır", cls: "bg-green-50 text-green-700" },
  skip: { label: "Ötürüləcək", cls: "bg-neutral-100 text-neutral-600" },
  error: { label: "Xəta", cls: "bg-red-50 text-red-700" },
} as const;

export function ImportWizard({ slug, kind, listHref, listLabel }: { slug: string; kind: Kind; listHref: string; listLabel: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState<"" | "preview" | "commit">("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [drag, setDrag] = useState(false);

  async function send(f: File, commit: boolean, rid: string) {
    const fd = new FormData();
    fd.set("type", kind);
    fd.set("file", f);
    if (commit) { fd.set("commit", "1"); fd.set("requestId", rid); }
    const res = await fetch(`/${slug}/import/upload`, { method: "POST", body: fd });
    if (res.redirected) return { ok: false as const, error: "Sessiyanın müddəti bitib. Səhifəni yeniləyib yenidən daxil olun." };
    const body = (await res.json().catch(() => null)) as UploadResponse | null;
    if (!body) return { ok: false as const, error: "Serverə qoşulmaq alınmadı. Yenidən cəhd edin." };
    return body;
  }

  async function choose(f: File | undefined) {
    if (!f) return;
    setFile(f); setPreview(null); setResult(null); setError(""); setOnlyProblems(false);
    const rid = crypto.randomUUID();
    setRequestId(rid);
    setBusy("preview");
    try {
      const body = await send(f, false, rid);
      if (!body.ok) setError(body.error);
      else if (!body.committed) {
        setPreview(body);
        setOnlyProblems(body.counts.error > 0 && body.rows.length > 30);
      }
    } catch {
      setError("Serverə qoşulmaq alınmadı. İnternet bağlantısını yoxlayın.");
    } finally {
      setBusy("");
      if (input.current) input.current.value = "";
    }
  }

  async function commit() {
    if (!file || !preview) return;
    setBusy("commit"); setError("");
    try {
      const body = await send(file, true, requestId);
      if (!body.ok) setError(body.error);
      else if (body.committed) { setResult(body.result); setPreview(null); }
    } catch {
      setError("Serverə qoşulmaq alınmadı. İnternet bağlantısını yoxlayın.");
    } finally {
      setBusy("");
    }
  }

  function reset() {
    setFile(null); setPreview(null); setResult(null); setError("");
    input.current?.click();
  }

  if (result) {
    const isProducts = kind === "products";
    return (
      <div className="space-y-4" data-testid="import-result">
        <div className="rounded-xl border border-green-200 bg-green-50 p-4 sm:p-5">
          <p className="text-base font-semibold text-green-900">İdxal tamamlandı</p>
          <ul className="mt-2 space-y-1 text-sm text-green-900">
            <li>{result.created} yeni {isProducts ? "məhsul" : kind === "customers" ? "müştəri" : "təchizatçı"} əlavə olundu</li>
            {isProducts && result.stock_rows > 0 && <li>{result.stock_rows} məhsul üçün ilkin anbar qalığı yazıldı</li>}
            {isProducts && result.categories_created > 0 && <li>{result.categories_created} yeni kateqoriya yaradıldı</li>}
            {isProducts && result.warehouses_created > 0 && <li>{result.warehouses_created} yeni anbar yaradıldı</li>}
            {!isProducts && result.debts > 0 && <li>{result.debts} əvvəlki borc yazıldı — cəmi {money(Number(result.debt_total))}</li>}
            {result.skipped > 0 && <li>{result.skipped} sətir artıq mövcud olduğu üçün ötürüldü{result.skipped_names.length ? `: ${result.skipped_names.slice(0, 5).join(", ")}${result.skipped > 5 ? "…" : ""}` : ""}</li>}
          </ul>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={listHref} className="inline-flex min-h-11 items-center rounded-lg bg-green-700 px-4 text-sm font-medium text-white hover:bg-green-800">{listLabel}</a>
          <button type="button" onClick={reset} className="min-h-11 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium hover:bg-neutral-50">Başqa fayl idxal et</button>
        </div>
        <input ref={input} type="file" accept=".xlsx,.csv,.xls" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
      </div>
    );
  }

  const rows: PreviewRow[] = preview ? (onlyProblems ? preview.rows.filter((r) => r.status !== "ready" || r.warnings.length) : preview.rows) : [];
  const shown = rows.slice(0, 500);

  return (
    <div className="space-y-4">
      <label
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files?.[0]); }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${drag ? "border-green-600 bg-green-50" : "border-neutral-300 bg-neutral-50 hover:bg-neutral-100"}`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-8 w-8 text-green-700" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
        </svg>
        <span className="text-sm font-medium text-neutral-800">
          {busy === "preview" ? "Fayl yoxlanılır…" : file ? `${file.name} — başqa fayl seçmək üçün toxunun` : "Excel faylını seçin və ya bura sürüşdürün"}
        </span>
        <span className="text-xs text-neutral-500">.xlsx və ya .csv, ən çox 2000 sətir. Əvvəlcə yoxlanılır — təsdiq etməsəniz heç nə yazılmır.</span>
        <input ref={input} type="file" accept=".xlsx,.csv,.xls" className="sr-only" disabled={!!busy} onChange={(e) => choose(e.target.files?.[0])} data-testid="import-file" />
      </label>

      {error && <p role="alert" data-testid="import-error" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      {preview && (
        <div className="space-y-4" data-testid="import-preview">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl border border-green-200 bg-green-50 p-3"><p className="text-xs text-green-800">İdxal olunacaq</p><p className="text-xl font-semibold text-green-900">{preview.counts.ready}</p></div>
            <div className="rounded-xl border border-neutral-200 bg-white p-3"><p className="text-xs text-neutral-600">Artıq var, ötürülür</p><p className="text-xl font-semibold text-neutral-800">{preview.counts.skip}</p></div>
            <div className={`rounded-xl border p-3 ${preview.counts.error ? "border-red-200 bg-red-50" : "border-neutral-200 bg-white"}`}><p className={`text-xs ${preview.counts.error ? "text-red-700" : "text-neutral-600"}`}>Xətalı sətir</p><p className={`text-xl font-semibold ${preview.counts.error ? "text-red-800" : "text-neutral-800"}`}>{preview.counts.error}</p></div>
          </div>

          <div className="space-y-1 text-sm text-neutral-600">
            <p>
              Vərəq: <b>{preview.sheet}</b>, başlıq {preview.headerRow}-ci sətirdə. Tanınan sütunlar:{" "}
              {preview.matched.map((m) => `${m.header} (${m.column})`).join(", ")}.
            </p>
            {preview.ignoredColumns.length > 0 && <p className="text-neutral-500">Nəzərə alınmayan sütunlar: {preview.ignoredColumns.join(", ")}.</p>}
            {kind === "products" && preview.totals.stockRows > 0 && (
              <p>{preview.totals.stockRows} məhsul anbara ilkin qalıq kimi daxil ediləcək, dəyəri {money(preview.totals.stockValue)}.</p>
            )}
            {kind !== "products" && preview.totals.debtRows > 0 && (
              <p>{preview.totals.debtRows} {kind === "customers" ? "müştərinin borcu" : "təchizatçıya borc"} yazılacaq, cəmi {money(preview.totals.debtTotal)}.</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} className="h-4 w-4" />
              Yalnız problemli sətirləri göstər
            </label>
            <span className="text-xs text-neutral-500">{rows.length > shown.length ? `İlk ${shown.length} sətir göstərilir (cəmi ${rows.length})` : `${rows.length} sətir`}</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-xs uppercase tracking-wide text-neutral-500">
                  <th className="px-3 py-2 font-medium">Sətir</th>
                  <th className="px-3 py-2 font-medium">Vəziyyət</th>
                  {COLS[kind].map((c) => <th key={c.key} className={`whitespace-nowrap px-3 py-2 font-medium ${c.right ? "text-right" : ""}`}>{c.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {shown.map((r) => (
                  <tr key={r.row} className={r.status === "error" ? "bg-red-50/40" : r.status === "skip" ? "text-neutral-500" : ""}>
                    <td className="px-3 py-2 align-top tabular-nums text-neutral-500">{r.row}</td>
                    <td className="px-3 py-2 align-top"><span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span></td>
                    {COLS[kind].map((c, i) => (
                      <td key={c.key} className={`px-3 py-2 align-top ${c.right ? "whitespace-nowrap text-right tabular-nums" : i === 0 ? "min-w-44" : "whitespace-nowrap"}`}>
                        {c.fmt ? c.fmt(r.values[c.key]) : String(r.values[c.key] ?? "")}
                        {i === 0 && (r.errors.length > 0 || r.warnings.length > 0) && (
                          <ul className="mt-1 space-y-0.5 text-xs">
                            {r.errors.map((m, j) => <li key={`e${j}`} className="text-red-700">• {m}</li>)}
                            {r.warnings.map((m, j) => <li key={`w${j}`} className="text-amber-700">• {m}</li>)}
                          </ul>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length === 0 && <p className="px-3 py-6 text-center text-sm text-neutral-500">Problemli sətir yoxdur.</p>}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button type="button" onClick={commit} disabled={!!busy || preview.counts.ready === 0} data-testid="import-commit"
              className="min-h-11 rounded-lg bg-green-700 px-5 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50">
              {busy === "commit" ? "İdxal olunur…" : preview.counts.ready === 0 ? "İdxal ediləcək yeni sətir yoxdur" : `${preview.counts.ready} sətri idxal et`}
            </button>
            {preview.counts.error > 0 && preview.counts.ready > 0 && (
              <p className="text-sm text-neutral-600">{preview.counts.error} xətalı sətir ötürüləcək. Onları faylda düzəldib sonra yenidən yükləyə bilərsiniz — artıq idxal olunanlar təkrar yazılmayacaq.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
