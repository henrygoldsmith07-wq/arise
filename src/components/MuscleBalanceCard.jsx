// MuscleBalanceCard — the Push-style "See where you're growing" card:
// front/back muscle map coloured by weekly-set zone, legend, and the
// per-muscle list with segmented 16-set bars. Reads the same weekly hard-set
// rows as WeeklyVolumeCard, so the map, the list and the numbers agree.
// The bodies are tappable (click-any-muscle): tap a muscle on the body and
// its row in the list is highlighted; tap again to clear.
import { useMemo, useState } from 'react';
import { localDateISO } from '../lib/dateOnly.js';
import { GUIDED_MUSCLES } from '../lib/blockPlan.js';
import { weeklyMuscleVolume } from '../lib/muscleVolumeHistory.js';
import { MuscleBodies, ZoneLegend, MuscleRow } from './visuals/MuscleMap.jsx';

export default function MuscleBalanceCard({ store, className = '' }) {
  const today = localDateISO();
  const [selected, setSelected] = useState(null);
  const priorities = store?.gymPrefs?.musclePriority || {};
  const rows = useMemo(
    () => weeklyMuscleVolume(store?.history || [], { todayISO: today, schedule: store?.activeSchedule }),
    [store?.history, store?.activeSchedule, today],
  );
  const current = rows[rows.length - 1] || null;
  const lastWithData = [...rows].reverse().find((r) => r.total > 0) || null;
  const shown = current && current.total > 0 ? current : lastWithData || current;
  const byMuscle = shown?.byMuscle || {};
  const showingCurrent = !current || shown === current;
  const weekLabel = shown?.weekISO ? new Date(`${shown.weekISO}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
  const trained = GUIDED_MUSCLES.filter((m) => (Number(byMuscle[m]) || 0) > 0);
  const ordered = [...GUIDED_MUSCLES].sort((a, b) => {
    if (selected) {
      if (a === selected) return -1;
      if (b === selected) return 1;
    }
    return (Number(byMuscle[b]) || 0) - (Number(byMuscle[a]) || 0);
  });
  return (
    <section className={`rounded-xl border border-line bg-surface p-3 space-y-3 ${className}`} aria-label="Muscle balance" data-testid="muscle-balance">
      <div>
        <h3 className="text-sm font-bold">Muscle balance</h3>
        <p className="text-[11px] text-ink3">{showingCurrent ? 'Hard sets this week against the 6–20 weekly guide. Tap a muscle to pick it out.' : `No hard sets yet this week — showing the week of ${weekLabel}. Tap a muscle to pick it out.`}</p>
      </div>
      <div className="rounded-xl bg-surface2/60 border border-line p-3">
        <MuscleBodies byMuscle={byMuscle} priorities={priorities} selected={selected} onSelect={setSelected} />
        <div className="mt-2"><ZoneLegend /></div>
      </div>
      <ul className="divide-y divide-line/60">
        {ordered.map((m) => (
          <MuscleRow key={m} muscle={m} sets={Number(byMuscle[m]) || 0} priority={priorities[m] || 'grow'} max={16} active={selected === m} />
        ))}
      </ul>
      {trained.length === 0 && <p className="text-[11px] text-ink3">No hard sets logged this week yet — the map fills in as you train.</p>}
    </section>
  );
}
