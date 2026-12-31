// BarProgress — the loaded bar: one plate per completed session of the
// programme, an outlined slot for every remaining one. The plates carry the
// count (`done` of `total`) so the bar and the number always agree. Capped at
// 12 slots: beyond that the bar fills proportionally.
export default function BarProgress({ done = 0, total = 0, className = '', label }) {
  const t = Math.max(1, Number(total) || 0);
  const d = Math.max(0, Math.min(Number(done) || 0, Number(total) || 0));
  const slots = Math.min(12, t);
  const filled = Math.round((d / t) * slots);
  return (
    <svg viewBox="0 0 320 40" className={className} role="img"
      aria-label={label || `${d} of ${t} programme sessions done`}>
      <rect x="10" y="18" width="300" height="4" rx="2" fill="var(--line)" />
      <rect x="2" y="12" width="8" height="16" rx="2" fill="var(--ink-3)" />
      <rect x="310" y="12" width="8" height="16" rx="2" fill="var(--ink-3)" />
      {Array.from({ length: slots }, (_, i) => {
        const on = i < filled;
        const x = 32 + i * 23;
        const h = 28 - (i % 3) * 4;
        return (
          <rect key={i} x={x} y={20 - h / 2} width="7" height={h} rx="2"
            fill={on ? 'var(--ascent-fill)' : 'none'}
            stroke={on ? 'none' : 'var(--line)'} strokeWidth="1" />
        );
      })}
    </svg>
  );
}
