// UsualRangeCard — Apex's "is this in your usual range?" framing: each row is
// a question, today's number, the user's own usual band with a marker, and a
// sparkline. The band comes from usualRange() (their own interquartile range).
import Sparkline from './visuals/Sparkline.jsx';

export default function UsualRangeCard({ rows = [], title = 'In your usual range', className = '' }) {
  const usable = rows.filter((r) => r && r.range);
  if (!usable.length) return null;
  return (
    <section aria-label={title} className={`rounded-xl border border-line bg-surface p-3 space-y-3 ${className}`}>
      <h3 className="text-sm font-bold">{title}</h3>
      {usable.map((r) => {
        const { lo, hi, current, inRange, values } = r.range;
        const min = Math.min(lo, current);
        const max = Math.max(hi, current);
        const span = max - min || 1;
        const bandLeft = ((lo - min) / span) * 100;
        const bandRight = 100 - ((hi - min) / span) * 100;
        const marker = Math.max(0, Math.min(1, (current - min) / span)) * 100;
        const fmt = r.format || ((v) => v);
        return (
          <div key={r.id} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-xs text-ink2 min-w-0">{r.question}</p>
              <p className="text-sm font-bold tabular-nums shrink-0">{fmt(current)}{r.unit && <span className="text-[11px] font-semibold text-ink3"> {r.unit}</span>}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative h-2 flex-1 rounded-full bg-surface2" aria-hidden="true">
                <div className="absolute inset-y-0 rounded-full bg-ascent/30" style={{ left: `${bandLeft}%`, right: `${bandRight}%` }} />
                <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink" style={{ left: `${marker}%` }} />
              </div>
              <Sparkline values={values} lo={lo} hi={hi} width={64} height={24} ariaLabel={`${r.question} trend, latest ${fmt(current)}`} />
            </div>
            <p className="text-[11px] text-ink3 tabular-nums">
              Usual range {fmt(lo)}–{fmt(hi)}{r.unit ? ` ${r.unit}` : ''} · {inRange ? 'in range' : current > hi ? 'above usual' : 'below usual'}
            </p>
          </div>
        );
      })}
    </section>
  );
}
