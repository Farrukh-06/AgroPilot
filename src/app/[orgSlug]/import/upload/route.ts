import { revalidatePath } from "next/cache";
import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { mapDbError } from "@/lib/db-errors";
import { ReadError } from "@/lib/xlsx-read";
import { importErrorText, ImportError, parseImport, type ImportKind, type ImportRow } from "@/lib/imports";
import { allowedImportKinds, asImportKind, canAddBalances } from "@/lib/import-access";

const MAX_BYTES = 4 * 1024 * 1024;
const TABLE: Record<ImportKind, string> = { products: "products", customers: "customers", suppliers: "suppliers" };

export type PreviewRow = ImportRow & { status: "ready" | "skip" | "error" };
export type UploadResponse =
  | { ok: false; error: string }
  | {
      ok: true; committed: false; fileName: string; sheet: string; headerRow: number;
      matched: { key: string; header: string; column: string }[]; ignoredColumns: string[];
      rows: PreviewRow[]; counts: { total: number; ready: number; skip: number; error: number };
      totals: { stockRows: number; stockValue: number; debtRows: number; debtTotal: number };
    }
  | {
      ok: true; committed: true;
      result: { rows: number; created: number; skipped: number; skipped_names: string[]; stock_rows: number;
        categories_created: number; warehouses_created: number; debts: number; debt_total: number };
    };

const json = (body: UploadResponse, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return json({ ok: false, error: "Səhifə tapılmadı." }, 404);

  let fd: FormData;
  try { fd = await request.formData(); } catch { return json({ ok: false, error: importErrorText("bad_file") }, 400); }
  const kind = asImportKind(fd.get("type"));
  if (!kind) return json({ ok: false, error: "Naməlum idxal növü." }, 400);
  if (!allowedImportKinds(ctx).includes(kind)) return json({ ok: false, error: "Bu əməliyyat üçün icazəniz yoxdur." }, 403);

  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return json({ ok: false, error: "Fayl seçin." }, 400);
  if (file.size > MAX_BYTES) return json({ ok: false, error: importErrorText("too_big") }, 413);

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.timezone }).format(new Date());
  let parsed;
  try {
    parsed = parseImport(kind, Buffer.from(await file.arrayBuffer()), file.name, today);
  } catch (e) {
    if (e instanceof ReadError || e instanceof ImportError) return json({ ok: false, error: importErrorText(e.message) }, 400);
    console.error("import parse failed", e);
    return json({ ok: false, error: importErrorText("bad_file") }, 400);
  }
  if (!parsed.rows.length) return json({ ok: false, error: importErrorText("empty") }, 400);

  // What already exists is skipped (importing the same file twice adds nothing twice).
  const s = await createOrgClient(ctx.org.id);
  const names = new Set<string>(), skus = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const cols = kind === "products" ? "name, sku" : "name";
    const { data, error } = await s.from(TABLE[kind]).select(cols).eq("organization_id", ctx.org.id).range(from, from + 999);
    if (error) return json({ ok: false, error: "Mövcud məlumatları yoxlamaq alınmadı. Yenidən cəhd edin." }, 500);
    for (const r of (data ?? []) as unknown as { name: string; sku?: string | null }[]) {
      names.add(r.name.trim().toLowerCase());
      if (r.sku) skus.add(r.sku.trim().toLowerCase());
    }
    if (!data || data.length < 1000) break;
  }
  const balances = canAddBalances(ctx, kind);

  const rows: PreviewRow[] = parsed.rows.map((r) => {
    const name = String(r.values.name ?? "").trim().toLowerCase();
    const sku = r.values.sku ? String(r.values.sku).trim().toLowerCase() : "";
    const errors = [...r.errors];
    if (!balances && Number(r.values.debt ?? 0) > 0) errors.push("Borc əlavə etməyə icazəniz yoxdur — borc sütununu boşaldın");
    const exists = (name && names.has(name)) || (sku && skus.has(sku));
    const status: PreviewRow["status"] = errors.length ? "error" : exists ? "skip" : "ready";
    const warnings = exists && !errors.length
      ? [kind === "products" ? "Bu məhsul artıq var — ötürüləcək (qalığı dəyişməyəcək)" : "Bu ad artıq var — ötürüləcək (borcu dəyişməyəcək)"]
      : r.warnings;
    return { ...r, errors, warnings, status };
  });
  const ready = rows.filter((r) => r.status === "ready");

  if (fd.get("commit") !== "1") {
    const stock = ready.filter((r) => Number(r.values.qty ?? 0) > 0);
    const debt = ready.filter((r) => Number(r.values.debt ?? 0) > 0);
    return json({
      ok: true, committed: false, fileName: file.name, sheet: parsed.sheet, headerRow: parsed.headerRow,
      matched: parsed.matched, ignoredColumns: parsed.ignoredColumns, rows,
      counts: { total: rows.length, ready: ready.length, skip: rows.filter((r) => r.status === "skip").length, error: rows.filter((r) => r.status === "error").length },
      totals: {
        stockRows: stock.length,
        stockValue: Math.round(stock.reduce((a, r) => a + Number(r.values.qty) * Number(r.values.unit_cost ?? 0), 0) * 100) / 100,
        debtRows: debt.length,
        debtTotal: Math.round(debt.reduce((a, r) => a + Number(r.values.debt), 0) * 100) / 100,
      },
    });
  }

  if (!ready.length) return json({ ok: false, error: "İdxal ediləcək yeni sətir yoxdur." }, 400);

  // One request id per upload: a double click imports once.
  const requestId = String(fd.get("requestId") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(requestId)) {
    const { error } = await s.from("request_keys").insert({ organization_id: ctx.org.id, key: requestId });
    if (error) return json({ ok: false, error: error.code === "23505" ? "Bu fayl artıq idxal olunub." : "Yenidən cəhd edin." }, 409);
  }

  const payload = ready.map((r) => Object.fromEntries(Object.entries(r.values).filter(([, v]) => v !== null && v !== "")));
  const { data, error } = await s.rpc("import_records", { p_org: ctx.org.id, p_kind: kind, p_rows: payload });
  if (error) {
    if (/^[0-9a-f-]{36}$/i.test(requestId)) await s.from("request_keys").delete().eq("organization_id", ctx.org.id).eq("key", requestId);
    console.error("import failed", kind, error.message);
    const { t } = await getT();
    const row = /^Row (\d+)/.exec(error.message ?? "");
    const at = row ? ` (sətir ${ready[Number(row[1]) - 1]?.row ?? row[1]})` : "";
    return json({ ok: false, error: `İdxal alınmadı${at}: ${t(mapDbError(error))} Heç nə yazılmadı.` }, 400);
  }
  revalidatePath(`/${ctx.org.slug}`, "layout");
  return json({ ok: true, committed: true, result: data as Extract<UploadResponse, { committed: true }>["result"] });
}

