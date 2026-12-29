// MuscleBalanceCard — the Push-style "See where you're growing" card:
// front/back muscle map coloured by weekly-set zone, legend, and the
// per-muscle list with segmented 16-set bars. Reads the same weekly hard-set
// rows as WeeklyVolumeCard, so the map, the list and the numbers agree.
import { useMemo } from 'react';
import { localDateISO } from '../lib/dateOnly.js';
import { GUIDED_MUSCLES } from '../lib/blockPlan.js';
import { weeklyMuscleVolume } from '../lib/muscleVolumeHistory.js';
import { MuscleBodies, ZoneLegend, MuscleRow } from './visuals/MuscleMap.jsx';

export default function MuscleBalanceCard({ store, className = '' }) {
  const today = localDateISO();
  const priorities = store?.gymPrefs?.musclePriority || {};
  const rows = useMemo(
    () => weeklyMuscleVolume(store?.history || [], { todayISO: today, schedule: store?.activeSchedule }),
    [store?.history, store?.activeSchedule, today],
  );
  const current = rows[rows.length - 1] || null;
  // A rest week (or a Monday morning before training) leaves this week at zero;
  // show the most recent week with hard sets instead of an empty map, labelled
  // honestly so nobody mistakes it for this week's work.
  const lastWithData = [...rows].reverse().find((r) => r.total > 0) || null;
  const shown = current && current.total > 0 ? current : lastWithData || current;
  const byMuscle = shown?.byMuscle || {};
  const showingCurrent = !current || shown === current;
  const weekLabel = shown?.weekISO ? new Date(`${shown.weekISO}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
  const trained = GUIDED_MUSCLES.filter((m) => (Number(byMuscle[m]) || 0) > 0);
  const ordered = [...GUIDED_MUSCLES].sort((a, b) => (Number(byMuscle[b]) || 0) - (Number(byMuscle[a]) || 0));
  return (
    <section className={`rounded-xl border border-line bg-surface p-3 space-y-3 ${className}`} aria-label="Muscle balance" data-testid="muscle-balance">
      <div>
        <h3 className="text-sm font-bold">Muscle balance</h3>
        <p className="text-[11px] text-ink3">{showingCurrent ? 'Hard sets this week against the 6–20 weekly guide.' : `No hard sets yet this week — showing the week of ${weekLabel}.`}</p>
      </div>
      <div className="rounded-xl bg-surface2/60 border border-line p-3">
        <MuscleBodies byMuscle={byMuscle} priorities={priorities} />
        <div className="mt-2"><ZoneLegend /></div>
      </div>
      <ul className="divide-y divide-line/60">
        {ordered.map((m) => (
          <MuscleRow key={m} muscle={m} sets={Number(byMuscle[m]) || 0} priority={priorities[m] || 'grow'} max={16} />
        ))}
      </ul>
      {trained.length === 0 && <p className="text-[11px] text-ink3">No hard sets logged this week yet — the map fills in as you train.</p>}
    </section>
  );
}
