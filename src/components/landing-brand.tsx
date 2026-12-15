import Link from "next/link";

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <Link className={`landing-brand${compact ? " landing-brand-compact" : ""}`} href="/" aria-label="AgroPilot ana səhifə">
      <span className="brand-symbol" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          <path d="M25.8 5.4C15 6.1 7.8 10.7 7.1 18.1c-.3 3.1 1.6 5.1 4.5 4.8 6.2-.7 11-6.3 14.2-17.5Z" fill="currentColor" />
          <path d="M5.7 27c4.3-6.8 9.7-12.4 16.4-17" stroke="var(--white)" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
      {!compact && <span>AgroPilot</span>}
    </Link>
  );
}

export function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4.5 15.5 15 5m0 0H6m9 0v9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function FeatureIcon({ name }: { name: "inventory" | "warehouse" | "finance" | "analytics" }) {
  const paths = {
    inventory: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z M3 7.5 12 12l9-4.5M12 12v9",
    warehouse: "M3 20.5h18M5 20.5V9l7-5 7 5v11.5M9 20.5v-6h6v6",
    finance: "M4 18V9m5 9V5m6 13v-6m5 6V3M2 21h20",
    analytics: "M4 18.5 9 13l4 3 7-9M15 7h5v5",
  };
  return (
    <svg className="feature-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
