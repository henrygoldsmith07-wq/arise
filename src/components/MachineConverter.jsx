// MachineConverter — "Switch gyms. Never guess." Pick a lift and two machines;
// see the estimated equivalent load, with a calibration slider that dials the
// estimate to how it feels (persisted per lift in gymPrefs.machineCalibration).
import { useEffect, useMemo, useState } from 'react';
import { EXERCISE_BY_ID } from '../lib/data.js';
import { MACHINE_EXERCISES, machinesFor, convertLoad } from '../lib/machineConverter.js';
import { fmtWeight, weightInputValue, weightInputToKg } from '../lib/units.ts';

export default function MachineConverter({ store, setStore, unit = 'kg' }) {
  const [exerciseId, setExerciseId] = useState(MACHINE_EXERCISES[0]);
  const list = useMemo(() => machinesFor(exerciseId), [exerciseId]);
  const [fromId, setFromId] = useState(list[0]?.id);
  const [toId, setToId] = useState(list[1]?.id || list[0]?.id);
  const [input, setInput] = useState('60');

  useEffect(() => {
    const next = machinesFor(exerciseId);
    setFromId(next[0]?.id);
    setToId(next[1]?.id || next[0]?.id);
  }, [exerciseId]);

  const from = list.find((m) => m.id === fromId) || list[0];
  const to = list.find((m) => m.id === toId) || list[1] || list[0];
  const calibration = Number(store?.gymPrefs?.machineCalibration?.[exerciseId]) || 1;
  const weightKg = Number(weightInputToKg(input, unit)) || 0;
  const result = convertLoad({ weightKg, from, to, calibration });
  const ex = EXERCISE_BY_ID[exerciseId];

  const setCalibration = (value) => {
    if (!setStore) return;
    setStore({
      ...store,
      gymPrefs: {
        ...(store.gymPrefs || {}),
        machineCalibration: { ...(store.gymPrefs?.machineCalibration || {}), [exerciseId]: value },
        updatedAt: new Date().toISOString(),
      },
    });
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-3 sm:p-4 space-y-3" aria-label="Switch gyms" data-testid="machine-converter">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Switch gyms</p>
        <h3 className="font-display text-xl font-bold tracking-tight">Never guess a weight again</h3>
        <p className="text-[11px] text-ink3 mt-0.5">Your usual load on one machine, estimated on another. Estimates start from each machine’s typical feel — dial it to yours.</p>
      </div>
      <div className="grid gap-2">
        <label className="text-[11px] font-bold text-ink3">Lift
          <select value={exerciseId} onChange={(e) => setExerciseId(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2.5 text-sm font-semibold">
            {MACHINE_EXERCISES.map((id) => <option key={id} value={id}>{EXERCISE_BY_ID[id]?.name || id}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="text-[11px] font-bold text-ink3">From
            <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2.5 text-sm font-semibold">
              {list.map((m) => <option key={m.id} value={m.id}>{m.brand} · {m.machine}</option>)}
            </select>
          </label>
          <label className="text-[11px] font-bold text-ink3">To
            <select value={toId} onChange={(e) => setToId(e.target.value)} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2.5 text-sm font-semibold">
              {list.map((m) => <option key={m.id} value={m.id}>{m.brand} · {m.machine}</option>)}
            </select>
          </label>
        </div>
        <label className="text-[11px] font-bold text-ink3">Your usual weight ({unit})
          <input value={input} onChange={(e) => setInput(e.target.value)} inputMode="decimal" className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2.5 text-sm font-bold tabular-nums" />
        </label>
      </div>
      <div className="rounded-xl bg-surface2/70 border border-line p-3 flex items-end justify-between gap-3" aria-live="polite">
        <div className="min-w-0">
          <p className="text-[11px] text-ink3">Estimated equivalent on {to?.brand}</p>
          <p className="text-[11px] text-ink3 truncate">{to?.machine}</p>
        </div>
        <p className="font-display text-4xl font-bold tabular-nums leading-none shrink-0">{fmtWeight(result.totalKg, unit)}<span className="text-sm ml-1 text-ink3">{unit}</span></p>
      </div>
      {result.perSideKg != null && (
        <p className="text-[11px] text-ink2 tabular-nums">Load {fmtWeight(result.perSideKg, unit)} {unit} per side — the total includes the empty machine ({fmtWeight(to.baseKg, unit)} {unit}).</p>
      )}
      <label className="block text-[11px] font-bold text-ink3">
        Dialed to how it feels · {Math.round(calibration * 100)}%
        <input type="range" min="0.8" max="1.2" step="0.01" value={calibration} onChange={(e) => setCalibration(Number(e.target.value))} aria-label={`Calibration for ${ex?.name || exerciseId}: ${Math.round(calibration * 100)} percent`} className="mt-1 w-full min-h-11 accent-[var(--ascent-fill)]" />
      </label>
      <p className="text-[11px] text-ink3">Starting estimates only — machines differ by cam, lever and stack. Your calibration stays on this device.</p>
    </section>
  );
}
