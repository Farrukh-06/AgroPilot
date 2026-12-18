import { getOrgContext } from "@/lib/org-context";
import { createOrgClient } from "@/lib/supabase/server";
import { visibleModules } from "@/config/modules";
import { exportByKey, exportGate } from "@/lib/exports";
import { PARTY, loadPartyLedger } from "@/lib/debts";
import { buildStatementPdf } from "@/lib/statement-pdf";
import { num, type Row } from "@/lib/inventory-data";
import { today as todayIn } from "@/lib/dates";

const ascii = (s: string) => s.normalize("NFKD").replace(/ə/gi, "e").replace(/ı/g, "i").replace(/[^\x20-\x7e]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();

export async function GET(request: Request, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") === "supplier" ? "supplier" : "customer";
  const id = url.searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const gate = exportGate(exportByKey("statement")!, kind);
  const allowed = visibleModules(ctx.businessType, ctx.permissions).some((m) => m.path === gate.module && m.built) && (!gate.permission || ctx.permissions.has(gate.permission));
  if (!allowed) return new Response("Forbidden", { status: 403 });

  const k = PARTY[kind];
  const s = await createOrgClient(ctx.org.id);
  const [{ data: party }, { data: org }] = await Promise.all([
    s.from(k.view).select("id,name,phone,address,outstanding_amount,overdue_amount,next_due_date").eq("id", id).maybeSingle(),
    s.from("organizations").select("contact_phone,contact_email").eq("id", ctx.org.id).maybeSingle(),
  ]);
  if (!party) return new Response("Not found", { status: 404 });
  const p = party as Row;
  const today = todayIn(ctx.timezone);
  try {
    const { docs, entries } = await loadPartyLedger(s, kind, id, num(p.outstanding_amount), 5000);
    const pdf = await buildStatementPdf({
      kind, today, currency: ctx.currency, entries, docDate: k.docDate, docLabel: k.docLabel,
      org: { name: ctx.org.name, city: ctx.org.city, phone: (org as Row | null)?.contact_phone, email: (org as Row | null)?.contact_email },
      party: { name: p.name, phone: p.phone, address: p.address },
      outstanding: num(p.outstanding_amount), overdue: num(p.overdue_amount), nextDue: p.next_due_date,
      openDocs: docs.filter((x) => num(x.outstanding_amount) > 0).sort((a, b) => String(a[k.docDate]).localeCompare(String(b[k.docDate]))),
    });
    const file = `${ascii(p.name) || "hesab"}-hesab-cixarisi-${today}.pdf`;
    const inline = url.searchParams.get("download") !== "1";
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file}"; filename*=UTF-8''${encodeURIComponent(file)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("statement pdf failed", err);
    return new Response("PDF hazırlamaq alınmadı. Bir az sonra yenidən cəhd edin.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
