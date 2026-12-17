import { Card, StatCard, Table, Td, Badge } from "@/components/ui";
import { businessConfig } from "@/config/business-types";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Overview = {
  generated_at: string;
  totals: Record<string, number>;
  funnel: { step: string; n: number }[];
  features: { feature: string; orgs: number; records: number }[];
  business_types: { type: string; n: number }[];
  regions: { region: string; n: number }[];
  signups: { day: string; users: number; orgs: number }[];
  organizations: Row[];
};

const TZ = "Asia/Baku";
const date = (iso?: string | null) =>
  iso ? new Intl.DateTimeFormat("az", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(new Date(iso)) : "—";
const n = (v: unknown) => new Intl.NumberFormat("az").format(Number(v ?? 0));
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

function ago(iso: string | null | undefined, now: number) {
  if (!iso) return "heç vaxt";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (m < 60) return `${m} dəq əvvəl`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} saat əvvəl`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d} gün əvvəl` : date(iso);
}

function health(o: Row, now: number): { label: string; tone: "green" | "amber" | "red" | "neutral" } {
  if (!o.onboarding_completed_at) return { label: "Quraşdırma yarımçıq", tone: "amber" };
  const last = o.last_activity ? (now - Date.parse(o.last_activity)) / 864e5 : Infinity;
  if (last <= 7) return { label: "Aktiv", tone: "green" };
  if (last <= 30) return { label: "Sönür", tone: "amber" };
  if (Number(o.products) + Number(o.sales) + Number(o.purchases) === 0) return { label: "Heç nə əlavə etməyib", tone: "red" };
  return { label: "Passiv", tone: "red" };
}

const phoneDigits = (p?: string | null) => {
  const d = (p ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("994")) return d;
  if (d.startsWith("0") && d.length === 10) return "994" + d.slice(1);
  return d.length === 9 ? "994" + d : d;
};

export function AdminDashboard({ o, email }: { o: Overview; email: string }) {
  const t = o.totals;
  const now = Date.parse(o.generated_at);
  const top = Math.max(1, ...o.funnel.map((f) => f.n));
  const maxDay = Math.max(1, ...o.signups.map((d) => d.users));
  const orgs = o.organizations;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div>
            <p className="text-lg font-semibold text-green-800">AgroPilot · Admin</p>
            <p className="text-xs text-neutral-500">{email} · yenilənib: {new Intl.DateTimeFormat("az", { dateStyle: "medium", timeStyle: "short", timeZone: TZ }).format(new Date(o.generated_at))}</p>
          </div>
          <a href="/" className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Tətbiqə qayıt</a>
        </div>
      </header>

      <main className="mx-auto max-w-screen-2xl space-y-6 px-4 py-6 sm:px-6">
        <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard label="Bizneslər" value={`${n(t.orgs)} (+${n(t.new_orgs_7d)} bu həftə)`} />
          <StatCard label="Son 7 gündə aktiv biznes" value={`${n(t.active_7d)} / ${n(t.orgs_onboarded)}`} />
          <StatCard label="Son 30 gündə aktiv" value={n(t.active_30d)} />
          <StatCard label="İstifadəçilər" value={`${n(t.users)} (+${n(t.new_users_7d)} bu həftə)`} />
          <StatCard label="E-poçtu təsdiqlənmiş" value={`${n(t.users_confirmed)} (${pct(t.users_confirmed, t.users)})`} />
          <StatCard label="Son 7 gündə daxil olub" value={n(t.signed_in_7d)} />
          <StatCard label="Quraşdırmanı bitirən" value={`${n(t.orgs_onboarded)} / ${n(t.orgs)}`} />
          <StatCard label="Biznessiz istifadəçi" value={n(t.users_without_org)} tone={t.users_without_org > 0 ? "warn" : undefined} />
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Qeydiyyatdan istifadəyə" help="Hər mərhələyə çatanların sayı və ilk addıma nisbəti.">
            <ul className="space-y-3">
              {o.funnel.map((f, i) => (
                <li key={f.step}>
                  <div className="flex justify-between text-sm">
                    <span className="text-neutral-700">{i + 1}. {f.step}</span>
                    <span className="font-semibold tabular-nums">{n(f.n)} <span className="font-normal text-neutral-500">· {pct(f.n, o.funnel[0].n)}</span></span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-neutral-100"><div className="h-2 rounded-full bg-green-600" style={{ width: `${(f.n / top) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Son 30 gündə qeydiyyat" help={`Cəmi ${n(o.signups.reduce((a, d) => a + d.users, 0))} istifadəçi, ${n(o.signups.reduce((a, d) => a + d.orgs, 0))} biznes.`}>
            <div className="flex h-40 items-end gap-[3px]" role="img" aria-label="Gündəlik qeydiyyatlar">
              {o.signups.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center justify-end" title={`${date(d.day)}: ${d.users} istifadəçi, ${d.orgs} biznes`}>
                  {d.users > 0 && <span className="mb-0.5 text-[10px] font-semibold text-neutral-700">{d.users}</span>}
                  <div className="w-full rounded-t bg-green-600" style={{ height: `${(d.users / maxDay) * 120}px`, minHeight: d.users ? 3 : 1, opacity: d.users ? 1 : 0.15 }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-neutral-500"><span>{date(o.signups[0]?.day)}</span><span>bu gün</span></div>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card title="Funksiyalardan istifadə" help="Neçə biznes bu funksiyanı ən azı bir dəfə istifadə edib. Məzmun göstərilmir, yalnız saylar.">
              <Table head={["Funksiya", "Biznes", "Pay", "Qeyd sayı"]}>
                {o.features.map((f) => (
                  <tr key={f.feature}>
                    <Td>{f.feature}</Td>
                    <Td right>{n(f.orgs)}</Td>
                    <Td right>{pct(f.orgs, t.orgs_onboarded)}</Td>
                    <Td right>{n(f.records)}</Td>
                  </tr>
                ))}
              </Table>
            </Card>
          </div>
          <div className="space-y-6">
            <Card title="Biznes növləri">
              <ul className="space-y-2 text-sm">
                {o.business_types.map((b) => (
                  <li key={b.type} className="flex justify-between"><span>{businessConfig(b.type).label}</span><span className="font-semibold tabular-nums">{n(b.n)}</span></li>
                ))}
              </ul>
            </Card>
            <Card title="Rayonlar">
              <ul className="space-y-2 text-sm">
                {o.regions.map((r) => (
                  <li key={r.region} className="flex justify-between"><span>{r.region}</span><span className="font-semibold tabular-nums">{n(r.n)}</span></li>
                ))}
              </ul>
            </Card>
          </div>
        </div>

        <Card title={`Bizneslər (${orgs.length})`} help="Son aktivliyə görə sıralanıb. Əlaqə məlumatı dəstək və satış üçündür; bizneslərin öz müştəri, məbləğ və məhsul məlumatları burada göstərilmir.">
          <Table head={["Biznes", "Vəziyyət", "Əlaqə", "Son aktivlik", "Üzv", "Məhsul", "Satış", "Alış", "Müştəri", "Təch.", "Xərc"]}
            empty={orgs.length === 0 ? "Hələ biznes yoxdur." : undefined}>
            {orgs.map((x) => {
              const h = health(x, now);
              const wa = phoneDigits(x.contact_phone);
              return (
                <tr key={x.slug}>
                  <Td>
                    <p className="max-w-[220px] font-medium text-neutral-900">{x.name}</p>
                    <p className="text-xs text-neutral-500">{businessConfig(x.business_type).label}{x.region || x.city ? ` · ${[x.region, x.city].filter(Boolean).join(", ")}` : ""}</p>
                    <p className="text-xs text-neutral-400">yaradılıb: {date(x.created_at)}</p>
                  </Td>
                  <Td><Badge tone={h.tone}>{h.label}</Badge></Td>
                  <Td>
                    {x.owner_email ? <a href={`mailto:${x.owner_email}`} title={x.owner_email} className="block max-w-[190px] truncate text-xs text-green-700 hover:underline">{x.owner_email}</a> : <span className="text-xs text-neutral-400">—</span>}
                    {x.contact_phone && (
                      <span className="whitespace-nowrap text-xs text-neutral-600">
                        {x.contact_phone}{wa && <> · <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="text-green-700 hover:underline">WhatsApp</a></>}
                      </span>
                    )}
                  </Td>
                  <Td>
                    <p className="whitespace-nowrap">{ago(x.last_activity, now)}</p>
                    <p className="whitespace-nowrap text-xs text-neutral-500">giriş: {ago(x.last_sign_in, now)}</p>
                  </Td>
                  {["members", "products", "sales", "purchases", "customers", "suppliers", "expenses"].map((k) => (
                    <Td key={k} right>{n(x[k])}</Td>
                  ))}
                </tr>
              );
            })}
          </Table>
        </Card>

        <p className="pb-6 text-xs text-neutral-500">
          Bu səhifəni yalnız admin siyahısındakı təsdiqlənmiş e-poçt ünvanları görə bilər. Göstərilən məlumatlar ümumi saylardır; bizneslərin
          satış məbləğləri, müştəriləri və məhsulları göstərilmir.
        </p>
      </main>
    </div>
  );
}
