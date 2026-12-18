import { getT } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber, type Locale } from "@/i18n";
import { createOrgClient } from "@/lib/supabase/server";
import { ActionForm } from "@/components/form";
import { Card } from "@/components/ui";
import { cancelRecord } from "@/app/business-actions";

export type CancelKind = "sale" | "purchase" | "payment" | "expense" | "transfer" | "stock_in";

/** "Ləğv et": undoes a mistaken record and everything it posted. The database re-checks permission. */
export async function CancelButton({ slug, kind, id }: { slug: string; kind: CancelKind; id: string }) {
  const { t } = await getT();
  return (
    <ActionForm action={cancelRecord} submitLabel={t("cancel.button")} variant="subtle" bare confirm={t(`cancel.confirm.${kind}`)}
      className="flex flex-col items-end gap-1 [&_[role=alert]]:w-56 [&_[role=alert]]:whitespace-normal [&_[role=alert]]:text-left [&_[role=alert]]:text-xs">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
    </ActionForm>
  );
}

type Item = { product?: string; qty?: number; unit?: string };
type Details = {
  date?: string; amount?: number; party?: string; by?: string; opening?: boolean; direction?: string; method?: string;
  documents?: number; category?: string; source?: string; description?: string; items?: Item[];
  product?: string; unit?: string; qty?: number; from?: string; to?: string; warehouse?: string; type?: string;
};

const KIND_LABEL: Record<CancelKind, string> = {
  sale: "Satış", purchase: "Satınalma", payment: "Ödəniş", expense: "Xərc", transfer: "Köçürmə", stock_in: "Ehtiyat əlavəsi",
};

function describe(kind: CancelKind, d: Details, locale: Locale) {
  const qty = (q: number | undefined, u?: string) => `${formatNumber(Math.abs(Number(q ?? 0)), locale, 2)} ${u ?? ""}`.trim();
  const items = (d.items ?? []).slice(0, 3).map((i) => `${i.product} ${qty(i.qty, i.unit)}`);
  const more = (d.items?.length ?? 0) > 3 ? ` +${(d.items?.length ?? 0) - 3}` : "";
  switch (kind) {
    case "sale":
    case "purchase":
      return [d.party, d.opening ? "əvvəlki borc" : items.join(", ") + more].filter(Boolean).join(" · ");
    case "payment":
      return [d.direction === "supplier_payment" ? "Təchizatçıya" : "Müştəridən", d.party, (d.documents ?? 0) > 1 ? `${d.documents} sənəd` : ""].filter(Boolean).join(" · ");
    case "expense":
      return [d.description || d.category, items.join(", ") + more].filter(Boolean).join(" · ");
    case "transfer":
      return `${d.product} ${qty(d.qty, d.unit)} · ${d.from} → ${d.to}`;
    case "stock_in":
      return `${d.product} ${qty(d.qty, d.unit)} · ${d.warehouse ?? ""}`;
  }
}

/** History of what was cancelled, so a cancellation never silently disappears. */
export async function CancelHistory({ orgId, kinds, currency, limit = 10 }: { orgId: string; kinds: CancelKind[]; currency: string; limit?: number }) {
  const { locale, t } = await getT();
  const s = await createOrgClient(orgId);
  const { data } = await s.rpc("cancellation_history", { p_org: orgId, p_kinds: kinds, p_limit: limit });
  const rows = (data ?? []) as { id: number; kind: CancelKind; cancelled_at: string; details: Details }[];
  if (rows.length === 0) return null;
  return (
    <Card title={t("cancel.history")} help="Səhvən daxil edilib ləğv olunan qeydlər. Ehtiyat və balanslar artıq geri qaytarılıb.">
      <ul className="divide-y divide-neutral-100 text-sm" data-testid="cancel-history">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
            <span className="min-w-0">
              <span className="mr-2 inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600">{KIND_LABEL[r.kind] ?? r.kind}</span>
              <span className="text-neutral-800 line-through decoration-neutral-400">{describe(r.kind, r.details, locale)}</span>
              <span className="block text-xs text-neutral-500">
                {r.details.date ? formatDate(r.details.date, locale) + " tarixli · " : ""}
                {formatDate(r.cancelled_at, locale)} {r.details.by ? `· ${r.details.by} ${t("cancel.by")}` : ""}
              </span>
            </span>
            {r.details.amount != null && <span className="shrink-0 tabular-nums text-neutral-500 line-through">{formatMoney(Math.abs(Number(r.details.amount)), locale, currency)}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
