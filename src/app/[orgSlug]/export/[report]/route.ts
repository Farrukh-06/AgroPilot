import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { getT } from "@/i18n/server";
import { visibleModules } from "@/config/modules";
import { buildXlsx } from "@/lib/xlsx";
import { exportByKey, exportGate, resolvePeriod, NotFound } from "@/lib/exports";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ascii = (s: string) => s.normalize("NFKD").replace(/ə/gi, "e").replace(/ı/g, "i").replace(/[^\x20-\x7e]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();

export async function GET(request: Request, { params }: { params: Promise<{ orgSlug: string; report: string }> }) {
  const { orgSlug, report } = await params;
  const def = exportByKey(report);
  const ctx = await getOrgContext(orgSlug);
  if (!def || !ctx) return new Response("Not found", { status: 404 });

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") === "supplier" ? "supplier" : "customer";
  const id = url.searchParams.get("id") ?? undefined;
  if (def.key === "statement" && !(id && /^[0-9a-f-]{36}$/i.test(id))) return new Response("Not found", { status: 404 });

  const gate = exportGate(def, kind);
  const allowed =
    (gate.module === "reports" || visibleModules(ctx.businessType, ctx.permissions).some((m) => m.path === gate.module && m.built)) &&
    (!gate.permission || ctx.permissions.has(gate.permission));
  if (!allowed) return new Response("Forbidden", { status: 403 });

  const { from, to, today } = resolvePeriod(url.searchParams.get("from"), url.searchParams.get("to"), ctx.timezone);
  const { t } = await getT();
  const s = await createOrgClient(ctx.org.id);
  try {
    const sheets = await def.build({ s, ctx, t, today, p: { from, to, id, kind } });
    const body = buildXlsx(sheets);
    const stamp = def.ranged ? `${from}_${to}` : today;
    const base = `${ascii(ctx.org.name) || "agropilot"}-${def.file}-${stamp}.xlsx`;
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": XLSX,
        "Content-Disposition": `attachment; filename="${base}"; filename*=UTF-8''${encodeURIComponent(base)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof NotFound) return new Response("Not found", { status: 404 });
    console.error("export failed", def.key, err);
    return new Response("Hesabatı hazırlamaq alınmadı. Bir az sonra yenidən cəhd edin.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
