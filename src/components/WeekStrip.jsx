// WeekStrip — the urvak-style weekday strip: seven day pills for the current
// Monday-start week, a dot on the days you trained, today lifted out.
import { EXERCISE_BY_ID } from '../lib/data.js';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_MS = 86400000;

function addDays(iso, n) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
function mondayOf(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}

export default function WeekStrip({ history = [], todayISO, className = '' }) {
  if (!todayISO) return null;
  const monday = mondayOf(todayISO);
  const trained = new Set();
  for (const h of history) {
    if (h && !h.deletedAt && h.dateISO) trained.add(String(h.dateISO).slice(0, 10));
  }
  const days = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(monday, i);
    return { iso, letter: LETTERS[i], num: Number(iso.slice(8)), trained: trained.has(iso), isToday: iso === todayISO, future: iso > todayISO };
  });
  const doneThisWeek = days.filter((d) => d.trained).length;
  return (
    <div className={`flex gap-1.5 ${className}`} role="group" aria-label={`This week: ${doneThisWeek} training day${doneThisWeek === 1 ? '' : 's'} so far`}>
      {days.map((d) => (
        <div
          key={d.iso}
          aria-current={d.isToday ? 'date' : undefined}
          className={`flex-1 rounded-xl border px-0.5 py-1.5 text-center ${d.isToday ? 'bg-ink text-bg border-ink' : 'bg-surface border-line'} ${d.future ? 'opacity-60' : ''}`}
        >
          <p className={`text-[10px] font-bold uppercase leading-none ${d.isToday ? 'text-bg/70' : 'text-ink3'}`}>{d.letter}</p>
          <p className="text-sm font-bold tabular-nums leading-tight mt-0.5">{d.num}</p>
          <span aria-hidden className={`mx-auto mt-0.5 block h-1 w-1 rounded-full ${d.trained ? (d.isToday ? 'bg-bg' : 'bg-ascent-fill') : 'bg-transparent'}`} />
        </div>
      ))}
    </div>
  );
}
