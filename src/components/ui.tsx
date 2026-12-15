import type { ReactNode } from "react";

const inputCls =
  "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

export function Field(props: {
  label: string; name: string; type?: string; required?: boolean; placeholder?: string;
  autoComplete?: string; defaultValue?: string; step?: string; min?: string; maxLength?: number;
}) {
  const { label, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-neutral-700">{label}</span>
      <input {...rest} className={inputCls} />
    </label>
  );
}

export function Select(props: {
  label: string; name: string; options: { value: string; label: string }[];
  required?: boolean; defaultValue?: string; placeholder?: string;
}) {
  const { label, options, placeholder, ...rest } = props;
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-neutral-700">{label}</span>
      <select {...rest} className={inputCls}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

export function TextArea({ label, name }: { label: string; name: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-neutral-700">{label}</span>
      <textarea name={name} rows={2} maxLength={500} className={inputCls} />
    </label>
  );
}

export function Card({ title, children, help }: { title?: string; help?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-200/70 bg-white p-5 shadow-sm sm:p-6">
      {title && <h2 className="text-base font-semibold text-neutral-900">{title}</h2>}
      {help && <p className="mt-1 text-sm text-neutral-500">{help}</p>}
      <div className={title ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{children}</h1>
      {sub && <p className="mt-1 text-sm text-neutral-500">{sub}</p>}
    </div>
  );
}

export function StatCard({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4">
      <p className="text-sm text-neutral-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${tone === "warn" ? "text-amber-600" : "text-green-800"}`}>{value}</p>
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "red" | "amber" | "green" }) {
  const c = { neutral: "bg-neutral-100 text-neutral-600", red: "bg-red-50 text-red-700", amber: "bg-amber-50 text-amber-700", green: "bg-green-50 text-green-700" }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${c}`}>{children}</span>;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs uppercase tracking-wide text-neutral-500">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">{children}</tbody>
      </table>
      {empty && <p className="px-3 py-6 text-center text-sm text-neutral-500">{empty}</p>}
    </div>
  );
}
export const Td = ({ children, right }: { children?: ReactNode; right?: boolean }) => (
  <td className={`whitespace-nowrap px-3 py-2 ${right ? "text-right tabular-nums" : ""}`}>{children}</td>
);

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <p className="text-2xl font-bold tracking-tight text-primary">AgroPilot</p>
          <span className="text-xs font-medium text-neutral-500">Azərbaycanca</span>
        </div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-xl font-semibold text-neutral-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-neutral-500">{subtitle}</p>}
          <div className="mt-6 space-y-4">{children}</div>
        </div>
      </div>
    </main>
  );
}
