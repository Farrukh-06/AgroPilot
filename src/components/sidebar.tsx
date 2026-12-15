"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/app/actions";
import { useT } from "@/i18n/client";
import LanguageSwitcher from "./language-switcher";
import { Icon, LogoMark } from "./icons";

type Item = { key: string; labelKey: string; href: string; built: boolean; group: string };
const GROUPS = ["main", "inventory", "trade", "finance", "system"] as const;

export default function Sidebar(props: { orgName: string; roleName: string; email: string; items: Item[] }) {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {GROUPS.map((g) => {
        const items = props.items.filter((i) => i.group === g);
        if (items.length === 0) return null;
        return (
          <div key={g}>
            {g !== "main" && (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{t(`nav.g_${g}`)}</p>
            )}
            <div className="space-y-0.5">
              {items.map((i) => {
                const active = pathname === i.href;
                return i.built ? (
                  <Link key={i.key} href={i.href} onClick={() => setOpen(false)}
                    className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-green-50 text-green-800" : "text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"}`}>
                    <Icon name={i.key.replace(/-/g, "_")} className={`h-[18px] w-[18px] ${active ? "text-green-700" : "text-neutral-400 group-hover:text-neutral-600"}`} />
                    {t(i.labelKey)}
                  </Link>
                ) : (
                  <span key={i.key} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-neutral-400">
                    <Icon name={i.key.replace(/-/g, "_")} className="h-[18px] w-[18px] text-neutral-300" />
                    <span className="flex-1">{t(i.labelKey)}</span>
                    <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-neutral-400">{t("common.soon")}</span>
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="space-y-3 border-t border-neutral-200/80 p-4">
      <LanguageSwitcher className="w-full" />
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-100 text-sm font-semibold text-green-800">
          {(props.email[0] ?? "?").toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-neutral-800">{props.email}</p>
          <p className="text-xs text-neutral-500">{props.roleName}</p>
        </div>
      </div>
      <form action={signOut}>
        <button className="text-sm text-neutral-500 hover:text-neutral-800 hover:underline">{t("common.sign_out")}</button>
      </form>
    </div>
  );

  const brand = (
    <div className="flex items-center gap-3">
      <LogoMark />
      <div className="min-w-0">
        <p className="text-base font-bold leading-tight tracking-tight text-neutral-900">AgroPilot</p>
        <p className="truncate text-xs text-neutral-500">{props.orgName}</p>
      </div>
    </div>
  );

  return (
    <>
      <header className="flex items-center justify-between border-b border-neutral-200/80 bg-white px-4 py-3 lg:hidden">
        {brand}
        <button onClick={() => setOpen((o) => !o)} className="min-h-11 min-w-11 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm" aria-expanded={open}>
          {open ? t("nav.close") : t("nav.menu")}
        </button>
      </header>
      {open && <div className="flex max-h-[80vh] flex-col border-b border-neutral-200 bg-white lg:hidden">{nav}{footer}</div>}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-neutral-200/80 bg-white lg:flex">
        <div className="border-b border-neutral-200/80 px-5 py-4">{brand}</div>
        {nav}
        {footer}
      </aside>
    </>
  );
}
