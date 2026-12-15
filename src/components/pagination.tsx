import Link from "next/link";
import { getT } from "@/i18n/server";

export default async function Pagination({ page, pages, total, hrefFor }: { page: number; pages: number; total: number; hrefFor: (p: number) => string }) {
  const { t } = await getT();
  const btn = "rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50";
  const off = "rounded-lg border border-neutral-200 px-3 py-1.5 text-sm text-neutral-300";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 text-sm text-neutral-500">
      <span>{t("common.results", { n: total })}</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          {page > 1 ? <Link className={btn} href={hrefFor(page - 1)}>{t("common.prev")}</Link> : <span className={off}>{t("common.prev")}</span>}
          <span>{t("common.page", { p: page, n: pages })}</span>
          {page < pages ? <Link className={btn} href={hrefFor(page + 1)}>{t("common.next")}</Link> : <span className={off}>{t("common.next")}</span>}
        </div>
      )}
    </div>
  );
}
