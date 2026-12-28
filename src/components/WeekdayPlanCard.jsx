// WeekdayPlanCard — choose the weekdays you train (upcoming sessions are re-dated
// onto them) and move any single planned session to another day.
import { useState } from 'react';
import { normaliseWeekdays, replanToWeekdays, moveSession, weekdayLabel, weekdayOf } from '../lib/weekdaySchedule.js';
import { normaliseRideDays } from '../lib/rideAwareSchedule.js';
import { todayISO } from '../lib/schedule.js';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const MSG = { past: 'That day has passed.', taken: 'A finished session is on that day.' };

const rideDatesFor = (rideDays, fromISO) => Array.from({ length: 120 }, (_, i) => new Date(Date.parse(`${fromISO}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10)).filter(d => rideDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay()));

export default function WeekdayPlanCard({ store, setStore }){
  const schedule = store.activeSchedule;
  const [msg, setMsg] = useState('');
  if(!schedule?.sessions?.length) return null;
  const today = todayISO();
  const chosen = normaliseWeekdays(schedule.weekdays);
  const upcoming = schedule.sessions.filter(s => s.status !== 'done' && s.dateISO >= today).slice(0, 6);
  const toggle = d => {
    const next = normaliseWeekdays(chosen.includes(d) ? chosen.filter(x => x !== d) : [...chosen, d]);
    if(!next.length){ setMsg('Pick a day.'); return; }
    const rideDays = normaliseRideDays(schedule.keyRideDays);
    const replanned = replanToWeekdays(schedule, next, today, { rideDates: rideDatesFor(rideDays, today) });
    setStore({ ...store, activeSchedule: replanned });
    setMsg('Sessions re-dated.');
  };
  const move = (id, iso) => {
    if(!iso) return;
    const r = moveSession(schedule, id, iso, today);
    if(r.error){ setMsg(MSG[r.error] || 'Cannot move there.'); return; }
    setStore({ ...store, activeSchedule: r.schedule });
    setMsg(r.swapped ? 'Swapped days.' : 'Session moved.');
  };
  return (
    <section className="border-t border-line pt-3 space-y-2" aria-label="Training days" data-testid="weekday-plan">
      <p className="text-xs font-bold">Training days</p>
      <p className="text-[11px] text-ink3">Tap the weekdays you can lift. Upcoming sessions move onto them.</p>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="Training weekdays">
        {ORDER.map(d => (
          <button key={d} type="button" aria-pressed={chosen.includes(d)} onClick={() => toggle(d)}
            className={`min-h-11 min-w-11 rounded-lg border text-xs font-bold ${chosen.includes(d) ? 'bg-ink text-bg border-ink' : 'bg-surface border-line text-ink2'}`}>{weekdayLabel(d)}</button>
        ))}
      </div>
      <ul className="space-y-1.5">
        {upcoming.map(s => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
            <span className="min-w-0 break-words"><span className="font-semibold">{s.title || 'Session'}</span> · {weekdayLabel(weekdayOf(s.dateISO))} {s.dateISO.slice(5)}</span>
            <label className="flex items-center gap-1 min-w-0 max-w-full text-[11px] text-ink3">Move to
              <input type="date" min={today} value={s.dateISO} aria-label={`Move ${s.title || 'session'} to another day`}
                onChange={e => move(s.id, e.target.value)} className="min-w-0 flex-1 min-h-11 rounded-lg border border-line bg-surface px-2 text-xs" />
            </label>
          </li>
        ))}
      </ul>
      {msg && <p role="status" className="text-[11px] text-ink2" data-testid="weekday-msg">{msg}</p>}
    </section>
  );
}
