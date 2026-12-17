"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/app/actions";
import { useT } from "@/i18n/client";
import { Icon, LogoMark } from "./icons";

type Item = { key: string; labelKey: string; label?: string; href: string; built: boolean; group: string };
const GROUPS = ["main", "inventory", "trade", "finance", "system"] as const;

export default function Sidebar(props: { orgName: string; businessLabel?: string; roleName: string; email: string; items: Item[]; isAdmin?: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="app-sidebar-nav flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {GROUPS.map((g) => {
        const items = props.items.filter((i) => i.group === g);
        if (items.length === 0) return null;
        return (
          <div key={g}>
            {g !== "main" && (
              <p className="app-nav-group mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider">{t(`nav.g_${g}`)}</p>
            )}
            <div className="space-y-0.5">
              {items.map((i) => {
                const active = pathname === i.href;
                return i.built ? (
                  <Link key={i.key} href={i.href} onClick={() => setOpen(false)}
                    className={`app-nav-link group flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "is-active" : ""}`}>
                    <Icon name={i.key.replace(/-/g, "_")} className={`app-nav-icon h-[18px] w-[18px]`} />
                    {i.label ?? t(i.labelKey)}
                  </Link>
                ) : (
                  <span key={i.key} className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/55">
                    <Icon name={i.key.replace(/-/g, "_")} className="h-[18px] w-[18px] text-white/40" />
                    <span className="flex-1">{i.label ?? t(i.labelKey)}</span>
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
    <div className="app-sidebar-footer space-y-3 border-t p-4">
      <p className="app-profile-meta text-xs font-medium">{t("lang.az")}</p>
      <div className="flex items-center gap-3">
        <span className="app-profile-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
          {(props.email[0] ?? "?").toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="app-profile-email truncate text-sm font-medium">{props.email}</p>
          <p className="app-profile-meta text-xs">{props.roleName}</p>
        </div>
      </div>
      {props.isAdmin && (
        <a href="/admin" className="app-sidebar-action flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline">
          <Icon name="reports" className="h-4 w-4" /> Admin panel
        </a>
      )}
      <form action={signOut}>
        <button className="app-sidebar-action min-h-11 text-sm hover:underline">{t("common.sign_out")}</button>
      </form>
    </div>
  );

  const brand = (
    <div className="flex items-center gap-3">
      <LogoMark className="app-sidebar-logo h-8 w-8" />
      <div className="min-w-0">
        <p className="text-base font-bold leading-tight tracking-tight text-current">AgroPilot</p>
        <p className="truncate text-xs text-current opacity-70">{props.orgName}{props.businessLabel ? ` · ${props.businessLabel}` : ""}</p>
      </div>
    </div>
  );

  return (
    <>
      <header className="flex items-center justify-between border-b border-neutral-200/80 bg-white px-4 py-3 lg:hidden">
        {brand}
        <button onClick={() => setOpen((o) => !o)} className="app-mobile-menu min-h-11 min-w-11 rounded-lg border px-3 py-1.5 text-sm font-medium" aria-expanded={open}>
          {open ? t("nav.close") : t("nav.menu")}
        </button>
      </header>
      {open && <div className="app-sidebar flex max-h-[80vh] flex-col border-b border-neutral-200 lg:hidden">{nav}{footer}</div>}
      <aside className="app-sidebar sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-neutral-200/80 lg:flex">
        <div className="app-sidebar-brand border-b px-5 py-4">{brand}</div>
        {nav}
        {footer}
      </aside>
    </>
  );
}
