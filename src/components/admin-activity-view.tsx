// View for /admin/activity: what every business recorded, newest first (data loading stays in the page).
import { AdminShell } from "@/components/admin-shell";
import { Card, Badge } from "@/components/ui";
import { az } from "@/i18n/az";
import { formatMoney } from "@/i18n";
import { fmtDate } from "@/lib/billing";

type Item = { product: string | null; qty: number | null; unit: string | null; price?: number | null };
export type ActivityEvent = {
  at: string; kind: string; date: string | null; amount: number | null; party: string | null; note: string | null;
  items: Item[] | null; org_id: string; org: string; slug: string; user: string | null;
};
export type ActivityData = { events: ActivityEvent[]; orgs: { id: string; name: string }[]; has_more: boolean };

const TZ = "Asia/Baku";
const LABEL: Record<string, string> = {
  sale: "Satış", purchase: "Alış",
  debt_customer: "Müştərinin köhnə borcu", debt_supplier: "Təchizatçıya köhnə borc",
  stock_opening: "İlkin qalıq", stock_adjustment_in: "Anbara daxilolma", stock_consumption: "Sərfiyyat",
  stock_write_off: "Silinmə", stock_transfer_in: "Anbarlararası köçürmə",
  customer_receipt: "Müştəridən ödəniş", supplier_payment: "Təchizatçıya ödəniş",
  expense: "Xərc", income: "Gəlir", harvest: "Məhsul yığımı", treatment: "Dərmanlama",
  new_product: "Yeni məhsul", new_customer: "Yeni müştəri", new_supplier: "Yeni təchizatçı",
};
const CANCEL: Record<string, string> = {
  sale: "satış", purchase: "alış", payment: "ödəniş", expense: "xərc", transfer: "köçürmə", stock_in: "anbara daxilolma",
};
const TONE: Record<string, "green" | "amber" | "red" | "neutral"> = {
  sale: "green", customer_receipt: "green", income: "green", harvest: "green",
  purchase: "amber", supplier_payment: "amber", expense: "amber", stock_write_off: "amber",
};

const dict = az as Record<string, string>;
const label = (k: string) => (k.startsWith("cancel_") ? `Ləğv edildi: ${CANCEL[k.slice(7)] ?? k.slice(7)}` : LABEL[k] ?? k);
const qty = (v: number | null) => (v == null ? "" : new Intl.NumberFormat("az-AZ", { maximumFractionDigits: 3 }).format(Number(v)));
const money = (v: number | null) => (v == null ? null : formatMoney(Number(v), "az", "AZN"));
const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const time = (iso: string) => new Intl.DateTimeFormat("az-AZ", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const dayTitle = (d: string) => new Intl.DateTimeFormat("az-AZ", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", weekday: "long" }).format(new Date(d + "T00:00:00Z"));

function items(e: ActivityEvent) {
  return (e.items ?? []).filter((i) => i.product)
    .map((i) => (i.qty == null ? i.product : [qty(i.qty), i.unit, i.product].filter(Boolean).join(" "))).join(", ");
}

/** Who the record is with: customer, supplier, warehouse, crop or category, phrased for the kind. */
function party(e: ActivityEvent) {
  if (!e.party) return null;
  if (e.kind === "expense") return dict[`cat.${e.party}`] ?? e.party;
  if (e.kind === "income") return dict[`inccat.${e.party}`] ?? e.party;
  if (["sale", "debt_customer", "customer_receipt", "new_customer", "cancel_sale"].includes(e.kind)) return `müştəri: ${e.party}`;
  if (["purchase", "debt_supplier", "supplier_payment", "new_supplier", "cancel_purchase"].includes(e.kind)) return `təchizatçı: ${e.party}`;
  if (e.kind.startsWith("stock_")) return `anbar: ${e.party}`;
  if (e.kind === "harvest" || e.kind === "treatment") return `bitki: ${e.party}`;
  if (e.kind === "new_product") return e.party;
  return e.party;
}

export function AdminActivityView({ d, email, org, before }: { d: ActivityData; email: string; org: string | null; before: string | null }) {
  const groups = new Map<string, ActivityEvent[]>();
  for (const e of d.events) {
    const k = day(e.at);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const last = d.events.at(-1)?.at;
  const qs = (p: Record<string, string | null>) => {
    const s = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
    return s ? `/admin/activity?${s}` : "/admin/activity";
  };
  const orgName = org ? d.orgs.find((o) => o.id === org)?.name : null;

  return (
    <AdminShell email={email} active="activity">
      <Card title="Bizneslərin fəaliyyəti" help="Hər biznesin yazdığı qeydlər: satış, alış, anbar, ödəniş, xərc, məhsul yığımı, dərmanlama və ləğvlər. Ən yenisi yuxarıda.">
        <form method="get" action="/admin/activity" className="flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1 sm:max-w-xs">
            <span className="mb-1 block text-sm font-medium text-neutral-700">Biznes</span>
            <select name="org" defaultValue={org ?? ""} className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
              <option value="">Bütün bizneslər</option>
              {d.orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <button type="submit" className="rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800">Göstər</button>
          {(org || before) && <a href="/admin/activity" className="px-2 py-2 text-sm text-green-700 hover:underline">Sıfırla</a>}
        </form>
        {before && <p className="mt-3 text-xs text-neutral-500">{fmtDate(day(before))} tarixindən əvvəlki qeydlər. <a className="text-green-700 hover:underline" href={qs({ org })}>Ən yenilərə qayıt</a></p>}
      </Card>

      {d.events.length === 0 ? (
        <Card><p className="text-sm text-neutral-500">{orgName ? `${orgName} hələ heç nə yazmayıb.` : "Hələ heç bir qeyd yoxdur."}</p></Card>
      ) : (
        [...groups.entries()].map(([k, list]) => (
          <section key={k} aria-label={k}>
            <h2 className="mb-2 text-sm font-semibold text-neutral-600">{dayTitle(k)} <span className="font-normal text-neutral-400">· {list.length}</span></h2>
            <ul className="divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white" data-testid="activity-list">
              {list.map((e, i) => {
                const what = items(e);
                const who = party(e);
                const amt = money(e.amount);
                const tone = e.kind.startsWith("cancel_") ? "red" : TONE[e.kind] ?? "neutral";
                return (
                  <li key={`${e.at}-${i}`} className="flex gap-3 px-4 py-3">
                    <span className="w-11 shrink-0 pt-0.5 text-xs tabular-nums text-neutral-500">{time(e.at)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <a href={qs({ org: e.org_id })} className="text-sm font-semibold text-neutral-900 hover:underline">{e.org}</a>
                        <Badge tone={tone}>{label(e.kind)}</Badge>
                        {amt && <span className="text-sm font-semibold tabular-nums text-neutral-900">{amt}</span>}
                      </div>
                      {what && <p className="mt-1 break-words text-sm text-neutral-800">{what}</p>}
                      <p className="mt-0.5 break-words text-xs text-neutral-500">
                        {[who, e.note, e.date && e.date !== k ? `tarix: ${fmtDate(e.date)}` : null, e.user ? `yazan: ${e.user}` : null]
                          .filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {d.has_more && last && (
        <div className="flex justify-center">
          <a href={qs({ org, before: last })} className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Daha köhnə qeydlər</a>
        </div>
      )}
    </AdminShell>
  );
}
