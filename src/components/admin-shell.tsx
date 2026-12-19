import type { ReactNode } from "react";

/** Header + navigation shared by the platform admin pages. */
export function AdminShell({ email, active, sub, children }: { email: string; active: "usage" | "activity" | "billing" | "invites" | "users" | "notices"; sub?: string; children: ReactNode }) {
  const tab = (href: string, label: string, on: boolean) => (
    <a href={href} aria-current={on ? "page" : undefined}
      className={`rounded-full px-3 py-1.5 text-sm font-medium ${on ? "bg-green-700 text-white" : "text-neutral-700 hover:bg-neutral-100"}`}>{label}</a>
  );
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <p className="text-lg font-semibold text-green-800">AgroPilot · Admin</p>
            <p className="truncate text-xs text-neutral-500">{email}{sub ? ` · ${sub}` : ""}</p>
          </div>
          <nav className="flex flex-wrap items-center gap-1" aria-label="Admin">
            {tab("/admin", "İstifadə", active === "usage")}
            {tab("/admin/activity", "Fəaliyyət", active === "activity")}
            {tab("/admin/billing", "Abunə və ödənişlər", active === "billing")}
            {tab("/admin/invites", "Dəvətlər", active === "invites")}
            {tab("/admin/users", "İstifadəçilər", active === "users")}
            {tab("/admin/notices", "Xəbərdarlıqlar", active === "notices")}
            <a href="/hesabim" className="ml-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Tətbiqə qayıt</a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl space-y-6 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

/** Phone number → digits for a wa.me link (Azerbaijani numbers get the 994 prefix). */
export function phoneDigits(p?: string | null) {
  const d = (p ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("994")) return d;
  if (d.startsWith("0") && d.length === 10) return "994" + d.slice(1);
  return d.length === 9 ? "994" + d : d;
}
