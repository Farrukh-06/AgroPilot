// Pure SVG charts (no client JS, no extra dependencies). Every chart is paired with visible numbers.
type Fmt = (n: number) => string;

function niceTop(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

export const PALETTE = ["#15803d", "#f59e0b", "#2563eb", "#e11d48", "#7c3aed", "#0891b2", "#84cc16", "#64748b"];

export function BarChart({
  data, aName, bName, aColor, bColor, fmtAxis, fmtLabel, fmtFull, yTitle, xTitle,
}: {
  data: { label: string; a: number; b: number }[];
  aName: string; bName: string; aColor: string; bColor: string;
  fmtAxis: Fmt; fmtLabel: Fmt; fmtFull: Fmt; yTitle: string; xTitle: string;
}) {
  const W = 640, H = 320, L = 64, R = 12, T = 26, B = 58;
  const pw = W - L - R, ph = H - T - B;
  const max = niceTop(Math.max(0, ...data.flatMap((d) => [d.a, d.b])));
  const y = (v: number) => T + ph - (v / max) * ph;
  const gw = pw / data.length;
  const bw = Math.min(30, gw * 0.3);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${aName} / ${bName}`} className="h-auto w-full">
      {[0, 1, 2, 3, 4].map((i) => {
        const v = (max / 4) * i;
        return (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e5e7eb" strokeDasharray={i === 0 ? undefined : "3 4"} />
            <text x={L - 8} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="#6b7280">{fmtAxis(v)}</text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const cx = L + gw * i + gw / 2;
        return (
          <g key={i}>
            {[{ v: d.a, c: aColor, x: cx - bw - 2, n: aName }, { v: d.b, c: bColor, x: cx + 2, n: bName }].map((b) => (
              <g key={b.n}>
                <rect x={b.x} y={y(b.v)} width={bw} height={Math.max(0, T + ph - y(b.v))} rx="4" fill={b.c}>
                  <title>{`${b.n} · ${d.label}: ${fmtFull(b.v)}`}</title>
                </rect>
                <text x={b.x + bw / 2} y={y(b.v) - 5} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#374151">{fmtLabel(b.v)}</text>
              </g>
            ))}
            <text x={cx} y={H - B + 18} textAnchor="middle" fontSize="11" fill="#6b7280">{d.label}</text>
          </g>
        );
      })}
      <text x={14} y={T + ph / 2} transform={`rotate(-90 14 ${T + ph / 2})`} textAnchor="middle" fontSize="10.5" fill="#6b7280">{yTitle}</text>
      <text x={L + pw / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#6b7280">{xTitle}</text>
    </svg>
  );
}

export function LineChart({
  labels, series, fmtAxis, fmtFull, fmtLabel, yTitle, xTitle,
}: {
  labels: string[]; series: { name: string; color: string; values: number[] }[];
  fmtAxis: Fmt; fmtFull: Fmt; fmtLabel: Fmt; yTitle: string; xTitle: string;
}) {
  const W = 640, H = 320, L = 64, R = 64, T = 20, B = 58;
  const pw = W - L - R, ph = H - T - B;
  const all = series.flatMap((s) => s.values);
  const mx = Math.max(0, ...all), mn = Math.min(0, ...all);
  const step = niceTop(((mx - mn) || 1) / 4);
  let top = Math.ceil(mx / step) * step;
  const bottom = Math.floor(mn / step) * step;
  if (top === bottom) top = bottom + step;
  const tickCount = Math.round((top - bottom) / step) + 1;
  const y = (v: number) => T + ph - ((v - bottom) / (top - bottom)) * ph;
  const x = (i: number) => L + (pw * (i + 0.5)) / labels.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.name).join(" / ")} className="h-auto w-full">
      {Array.from({ length: tickCount }, (_, i) => i).map((i) => {
        const v = bottom + step * i;
        return (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={Math.abs(v) < 1e-9 ? "#9ca3af" : "#e5e7eb"} strokeDasharray={Math.abs(v) < 1e-9 ? undefined : "3 4"} />
            <text x={L - 8} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="#6b7280">{fmtAxis(v)}</text>
          </g>
        );
      })}
      {labels.map((l, i) => (
        <text key={i} x={x(i)} y={H - B + 18} textAnchor="middle" fontSize="11" fill="#6b7280">{l}</text>
      ))}
      {series.map((s) => (
        <g key={s.name}>
          <polyline fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"
            points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
          {s.values.map((v, i) => (
            <circle key={i} cx={x(i)} cy={y(v)} r="4" fill="#fff" stroke={s.color} strokeWidth="2">
              <title>{`${s.name} · ${labels[i]}: ${fmtFull(v)}`}</title>
            </circle>
          ))}
          <text x={x(s.values.length - 1) + 9} y={y(s.values[s.values.length - 1]) + 3.5} fontSize="10" fontWeight="600" fill={s.color}>
            {fmtLabel(s.values[s.values.length - 1])}
          </text>
        </g>
      ))}
      <text x={14} y={T + ph / 2} transform={`rotate(-90 14 ${T + ph / 2})`} textAnchor="middle" fontSize="10.5" fill="#6b7280">{yTitle}</text>
      <text x={L + pw / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#6b7280">{xTitle}</text>
    </svg>
  );
}

export function Donut({
  segments, total, fmtMoney, fmtPct, shareLabel,
}: {
  segments: { label: string; value: number; color: string }[];
  total: number; fmtMoney: Fmt; fmtPct: Fmt; shareLabel: string;
}) {
  const r = 62, cx = 80, cy = 80, sw = 24, C = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col">
      <svg viewBox="0 0 160 160" role="img" aria-label={shareLabel} className="h-44 w-44 shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#f3f4f6" strokeWidth={sw} />
        {segments.map((s) => {
          const len = (s.value / total) * C;
          const el = (
            <circle key={s.label} cx={cx} cy={cy} r={r} fill="none" stroke={s.color} strokeWidth={sw}
              strokeDasharray={`${Math.max(0, len - 1.5)} ${C - Math.max(0, len - 1.5)}`} strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cy})`}>
              <title>{`${s.label}: ${fmtMoney(s.value)} (${fmtPct(s.value / total)})`}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#111827">{fmtMoney(total)}</text>
      </svg>
      <ul className="w-full min-w-0 flex-1 space-y-2.5">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-sm">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate text-neutral-700">{s.label}</span>
            <span className="shrink-0 tabular-nums font-medium text-neutral-900">{fmtMoney(s.value)}</span>
            <span className="w-14 shrink-0 text-right tabular-nums text-neutral-500">{fmtPct(s.value / total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  const w = 96, h = 34, p = 3;
  const mn = Math.min(...values), mx = Math.max(...values);
  const span = mx - mn || 1;
  const pts = values.map((v, i) => `${p + (i * (w - 2 * p)) / Math.max(1, values.length - 1)},${h - p - ((v - mn) / span) * (h - 2 * p)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-24" aria-hidden="true">
      <polyline fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={pts.join(" ")} />
    </svg>
  );
}
