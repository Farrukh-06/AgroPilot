import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { businessConfig } from "@/config/business-types";
import { Card, PageTitle, ExportLink } from "@/components/ui";
import { ImportWizard } from "@/components/import-wizard";
import { IMPORT_DEFS } from "@/lib/imports";
import { allowedImportKinds, asImportKind, canAddBalances } from "@/lib/import-access";

export const metadata = { title: "Excel-dən idxal" };

export default async function ImportPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ type?: string }> }) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();
  const kinds = allowedImportKinds(ctx);
  if (!kinds.length) notFound();
  const kind = asImportKind(sp.type) && kinds.includes(asImportKind(sp.type)!) ? asImportKind(sp.type)! : kinds[0];
  const def = IMPORT_DEFS[kind];
  const biz = businessConfig(ctx.businessType);
  const slug = ctx.org.slug;
  const listLabel = (biz.labels?.[def.module] ?? def.short) + " siyahısına keç";

  return (
    <div className="space-y-6">
      <PageTitle sub={`${ctx.org.name} · köhnə Excel cədvəlinizi və ya dəftərdəki qeydləri bir dəfəyə köçürün`}>Excel-dən idxal</PageTitle>

      {kinds.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label="İdxal növü">
          {kinds.map((k) => (
            <a key={k} href={`/${slug}/import?type=${k}`} aria-current={k === kind ? "page" : undefined}
              className={`rounded-full border px-3 py-1.5 text-sm ${k === kind ? "border-green-700 bg-green-700 text-white" : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50"}`}>
              {IMPORT_DEFS[k].title}
            </a>
          ))}
        </nav>
      )}

      <Card title="1. Şablonu yükləyin" help={def.intro}>
        <div className="space-y-3 text-sm text-neutral-700">
          <ExportLink href={`/${slug}/import/template?type=${kind}`}>Şablonu yüklə (.xlsx)</ExportLink>
          <p>
            Öz cədvəliniz varsa, şablon şərt deyil: başlıqlar tanınır ({def.fields.filter((f) => f.required).map((f) => `“${f.header.replace(" *", "")}”`).join(", ")} mütləqdir).
            Azərbaycan, rus və ingilis dilində başlıqlar qəbul olunur.
          </p>
          <details className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2">
            <summary className="cursor-pointer font-medium">Sütunlar</summary>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {def.fields.map((f) => (
                <li key={f.key}><b>{f.header.replace(" *", "")}</b>{f.required ? " — mütləq" : ""}{f.hint ? ` (${f.hint})` : ""}</li>
              ))}
            </ul>
            <p className="mt-2 text-neutral-500">
              {kind === "products"
                ? "Qalıq bu günün tarixi ilə ilkin qalıq kimi yazılır. Anbar boşdursa, əsas anbara düşür; adı yazılan anbar yoxdursa, yaradılır."
                : "Borc “əvvəlki borc” kimi yazılır: satış və ya alış sayılmır, yalnız balansa düşür. Sonra ödənişləri adi qaydada qəbul edə bilərsiniz."}
              {" "}Artıq mövcud olan adlar ötürülür, ona görə eyni faylı iki dəfə yükləmək təhlükəsizdir.
            </p>
          </details>
          {!canAddBalances(ctx, kind) && <p className="text-amber-700">Sizin rolunuz borc əlavə etməyə icazə vermir — yalnız əlaqə məlumatları idxal oluna bilər.</p>}
        </div>
      </Card>

      <Card title="2. Faylı yükləyin və yoxlayın">
        <ImportWizard key={kind} slug={slug} kind={kind} listHref={`/${slug}/${def.module}`} listLabel={listLabel} />
      </Card>
    </div>
  );
}
