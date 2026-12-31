// Sparkline — a small line for "in your usual range" cards (Apex). Renders
// values oldest → newest with a dot on the latest point; optional `lo`/`hi`
// draw the usual-range band behind the line.
export default function Sparkline({ values = [], lo = null, hi = null, width = 120, height = 36, color = 'var(--ascent)', className = '', ariaLabel }) {
  const vals = values.filter((v) => Number.isFinite(v));
  if (vals.length < 2) return null;
  const pad = 4;
  const min = Math.min(...vals, lo ?? Infinity);
  const max = Math.max(...vals, hi ?? -Infinity);
  const span = max - min || 1;
  const x = (i) => pad + (i / (vals.length - 1)) * (width - pad * 2);
  const y = (v) => height - pad - ((v - min) / span) * (height - pad * 2);
  const d = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = vals[vals.length - 1];
  const band = Number.isFinite(lo) && Number.isFinite(hi) ? (
    <rect x={pad} y={y(hi)} width={width - pad * 2} height={Math.max(2, y(lo) - y(hi))} rx="2" fill="var(--ascent)" opacity="0.14" />
  ) : null;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} style={{ width, height, display: 'block' }} role="img" aria-label={ariaLabel || `Trend, latest ${last}`}>
      {band}
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(vals.length - 1)} cy={y(last)} r="2.6" fill={color} />
    </svg>
  );
}
