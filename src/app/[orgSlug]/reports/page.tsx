import { requireModule } from "@/lib/module-guard";
import { visibleModules } from "@/config/modules";
import { Card, PageTitle, ExportLink, Field } from "@/components/ui";
import { EXPORTS, exportGate, resolvePeriod } from "@/lib/exports";
import { addDays } from "@/lib/dates";

const fmt = (iso: string) => iso.split("-").reverse().join(".");

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await requireModule(orgSlug, "reports");
  const { from, to, today } = resolvePeriod(sp.from ?? null, sp.to ?? null, ctx.timezone);

  const mods = new Set(visibleModules(ctx.businessType, ctx.permissions).filter((m) => m.built).map((m) => m.path));
  const available = EXPORTS.filter((d) => {
    if (d.key === "statement") return false;
    const g = exportGate(d);
    return (g.module === "reports" || mods.has(g.module)) && (!g.permission || ctx.permissions.has(g.permission));
  });

  const [y, m] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthStart = `${y}-${pad(m)}-01`;
  const prevStart = m === 1 ? `${y - 1}-12-01` : `${y}-${pad(m - 1)}-01`;
  const qStart = `${y}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}-01`;
  const presets = [
    { label: "Bu ay", from: monthStart, to: today },
    { label: "Keçən ay", from: prevStart, to: addDays(monthStart, -1) },
    { label: "Bu rüb", from: qStart, to: today },
    { label: "Son 12 ay", from: `${y - 1}-${pad(m)}-01`, to: today },
    { label: "Bu il", from: `${y}-01-01`, to: today },
    { label: "Keçən il", from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
  ];
  const base = `/${ctx.org.slug}/reports`;
  const href = (key: string, ranged: boolean) => `/${ctx.org.slug}/export/${key}${ranged ? `?from=${from}&to=${to}` : ""}`;

  return (
    <div className="space-y-6">
      <PageTitle sub={`${ctx.org.name} · Excel faylları mühasibə, bank və ya vergi üçün hazırdır`}>Hesabatlar və ixrac</PageTitle>

      <Card title="Dövr" help={`Seçilmiş dövr: ${fmt(from)} – ${fmt(to)}. Anbar qalığı və borc siyahıları həmişə bu günə vəziyyəti göstərir.`}>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => {
            const active = p.from === from && p.to === to;
            return (
              <a key={p.label} href={`${base}?from=${p.from}&to=${p.to}`}
                className={`rounded-full border px-3 py-1.5 text-sm ${active ? "border-green-700 bg-green-700 text-white" : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50"}`}>
                {p.label}
              </a>
            );
          })}
        </div>
        <form method="get" action={base} className="mt-4 grid grid-cols-2 items-end gap-3 sm:flex">
          <Field label="Başlanğıc" name="from" type="date" defaultValue={from} required />
          <Field label="Son" name="to" type="date" defaultValue={to} required />
          <button type="submit" className="col-span-2 min-h-11 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium hover:bg-neutral-50">Dövrü tətbiq et</button>
        </form>
      </Card>

      <section className="grid gap-4 md:grid-cols-2">
        {available.map((d) => (
          <div key={d.key} className="app-card flex flex-col justify-between gap-4 rounded-xl border p-5">
            <div>
              <h2 className="text-base font-semibold text-neutral-900">{d.title}</h2>
              <p className="mt-1 text-sm text-neutral-600">{d.description}</p>
              <p className="mt-2 text-xs text-neutral-500">{d.ranged ? `${fmt(from)} – ${fmt(to)}` : `${fmt(today)} vəziyyətinə`}</p>
            </div>
            <div><ExportLink href={href(d.key, d.ranged)}>Excel-ə yüklə</ExportLink></div>
          </div>
        ))}
      </section>
      <p className="text-xs text-neutral-500">
        Fayllar .xlsx formatındadır (Excel, Google Sheets, LibreOffice, telefonda da açılır). Cəmlər süzgəcə (filter) uyğun avtomatik yenilənir.
        Müştəri və ya təchizatçının hesab çıxarışını onun səhifəsindən yükləyin.
      </p>
    </div>
  );
}
