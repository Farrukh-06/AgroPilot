const P: Record<string, string> = {
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z",
  inventory: "M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8",
  products: "M20 12l-8 8-9-9V3h8z M7.5 7.5h.01",
  warehouses: "M3 21h18 M5 21V8l7-5 7 5v13 M9 21v-6h6v6",
  stock_movements: "M7 7h13l-4-4 M17 17H4l4 4",
  purchases: "M3 3h2l2.5 12h11L21 7H6 M9 20h.01 M18 20h.01",
  sales: "M3 17l6-6 4 4 8-8 M15 7h6v6",
  customers: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8",
  suppliers: "M1 6h13v10H1z M14 9h4l3 3v4h-7z M5.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  income: "M12 3v14 M6 11l6 6 6-6 M4 21h16",
  expenses: "M12 21V7 M6 13l6-6 6 6 M4 3h16",
  payments: "M2 5h20v14H2z M2 10h20",
  reports: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  settings: "M4 6h16 M4 12h16 M4 18h16 M9 4v4 M15 10v4 M8 16v4",
  production: "M3 21h18 M4 21V11l8-6 8 6v10 M4 11c5 3 11 3 16 0 M12 5v16",
  crops: "M12 22V12 M12 12C12 7 8 4 3 4c0 5 4 8 9 8z M12 14c0-4 3-7 9-7 0 5-4 7-9 7z",
  treatments: "M9 3h6 M10 3v4l-5 9a3 3 0 0 0 2.6 4.5h8.8A3 3 0 0 0 19 16l-5-9V3 M7 14h10",
  irrigation: "M12 3c3.5 4.5 6 7.8 6 10.5a6 6 0 0 1-12 0C6 10.8 8.5 7.5 12 3z M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5",
  crop_costs: "M12 2v20 M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  alert: "M12 9v4 M12 17h.01 M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
};

export function Icon({ name, className = "h-[18px] w-[18px]" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={P[name] ?? P.overview} />
    </svg>
  );
}

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center justify-center rounded-xl bg-primary text-white ${className}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[60%] w-[60%]" aria-hidden="true">
        <path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 16-9 0 12-4 16-9 16z M4 20c3-5 6-8 11-11" />
      </svg>
    </span>
  );
}
