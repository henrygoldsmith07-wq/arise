// YearDots — Life Dots' year-at-a-glance grid: one dot per day, lit on the
// days you trained and coloured by the main muscle of that session. Twelve
// rows (Jan–Dec) × 31 columns fits a phone without scrolling.
import { EXERCISE_BY_ID } from '../../lib/data.js';

const MUSCLE_DOT = {
  Chest: '#d9a83a',
  Back: '#5b8fe0',
  Shoulders: '#c98ad6',
  Arms: '#e08a5b',
  Legs: '#56b17e',
  Glutes: '#e06b8a',
  'Full body': '#d9a83a',
};
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Map dateISO → dominant muscle for every logged (non-deleted) session. */
export function trainedDays(history = []) {
  const map = new Map();
  for (const h of Array.isArray(history) ? history : []) {
    if (!h || h.deletedAt || !h.dateISO) continue;
    const counts = {};
    for (const b of h.blocks || []) {
      const m = EXERCISE_BY_ID[b.exerciseId]?.muscle;
      if (!m || m === 'Cardio') continue;
      // Only performed sets count: a session with four skipped leg sets and
      // three logged chest sets trained chest.
      const done = (b.sets || []).filter((set) => set && set.completed !== false && !set.skipped);
      if (!done.length) continue;
      counts[m] = (counts[m] || 0) + done.length;
    }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Full body';
    map.set(String(h.dateISO).slice(0, 10), top);
  }
  return map;
}

export default function YearDots({ history = [], todayISO, year, className = '', size = 7, gap = 2.2 }) {
  const today = todayISO || new Date().toISOString().slice(0, 10);
  const y = year || Number(today.slice(0, 4));
  const trained = trainedDays(history);
  const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const count = [...trained.keys()].filter((d) => d.startsWith(String(y))).length;
  return (
    <div className={className}>
      <div className="flex items-start gap-2" role="img" aria-label={`${count} training days in ${y}`}>
        <div className="grid shrink-0 text-[9px] leading-none text-ink3" style={{ gridTemplateRows: `repeat(12, ${size + gap}px)` }}>
          {MONTHS.map((m, i) => <span key={i} className="flex items-center" style={{ height: size + gap }}>{m}</span>)}
        </div>
        <svg viewBox={`0 0 ${31 * (size + gap)} ${12 * (size + gap)}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {DAYS.map((days, m) => {
            const n = m === 1 && !isLeap ? 28 : days;
            return Array.from({ length: n }, (_, d) => {
              const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d + 1).padStart(2, '0')}`;
              const muscle = trained.get(iso);
              const future = iso > today;
              const isToday = iso === today;
              const cx = d * (size + gap) + size / 2;
              const cy = m * (size + gap) + size / 2;
              return (
                <g key={iso}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={size / 2}
                    fill={muscle ? (MUSCLE_DOT[muscle] || 'var(--ascent-fill)') : 'var(--surface-2)'}
                    opacity={muscle ? 1 : future ? 0.35 : 0.8}
                  />
                  {isToday && <circle cx={cx} cy={cy} r={size / 2 + 1.4} fill="none" stroke="var(--ink)" strokeWidth="1.2" />}
                </g>
              );
            });
          })}
        </svg>
      </div>
      <p className="text-[11px] text-ink3 mt-1.5 tabular-nums">{count} training day{count === 1 ? '' : 's'} in {y}</p>
    </div>
  );
}
