import { getOrgContext } from "@/lib/org-context";
import { buildTemplate, IMPORT_DEFS } from "@/lib/imports";
import { allowedImportKinds, asImportKind } from "@/lib/import-access";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(request: Request, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const kind = asImportKind(new URL(request.url).searchParams.get("type"));
  const ctx = await getOrgContext(orgSlug);
  if (!kind || !ctx) return new Response("Not found", { status: 404 });
  if (!allowedImportKinds(ctx).includes(kind)) return new Response("Forbidden", { status: 403 });
  const name = `${IMPORT_DEFS[kind].file}.xlsx`;
  const ascii = `agropilot-${kind}-template.xlsx`;
  return new Response(new Uint8Array(buildTemplate(kind)), {
    headers: {
      "Content-Type": XLSX,
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
