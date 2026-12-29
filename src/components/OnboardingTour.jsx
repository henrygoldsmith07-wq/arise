// OnboardingTour — the one-shot, six-screen onboarding (KILO / urvak class)
// in Arise's own brand: warm black ground, one accent colour per screen, a
// physical weight plate as the hero object, big numerals, one caption line,
// pill Continue buttons. Every number on these screens comes from the app's
// own seeded sample data (makeDemoStore) — nothing is made up.
import { useEffect, useMemo, useRef, useState } from 'react';
import { makeDemoStore, isoDaysAgo } from '../lib/demoData.js';
import { EXERCISE_BY_ID } from '../lib/data.js';
import { weeklyMuscleVolume } from '../lib/muscleVolumeHistory.js';
import { GUIDED_MUSCLES } from '../lib/blockPlan.js';
import DotMatrix from './visuals/DotMatrix.jsx';
import WeightPlate from './visuals/WeightPlate.jsx';
import { MuscleBodies, ZoneLegend, zoneFor } from './visuals/MuscleMap.jsx';
import YearDots from './visuals/YearDots.jsx';

const BARBELL_PLATES = ['#5b8fe0', '#d9a83a', '#c94f4f', '#56b17e'];

function e1rm(set) {
  const kg = Number(set?.weightKg) || 0;
  const reps = Number(set?.reps) || 0;
  if (!(kg > 0) || !(reps > 0)) return 0;
  return kg * (1 + reps / 30);
}

function growthStory(history) {
  const series = new Map();
  for (const h of history || []) {
    if (!h || h.deletedAt) continue;
    for (const b of h.blocks || []) {
      const sets = (b.sets || []).filter((s) => s.completed !== false && !s.skipped && (Number(s.weightKg) > 0 || Number(s.reps) > 0));
      if (!sets.length) continue;
      const best = Math.max(...sets.map(e1rm), ...sets.map((s) => Number(s.weightKg) || 0));
      if (!(best > 0)) continue;
      const arr = series.get(b.exerciseId) || [];
      arr.push(Math.round(best * 10) / 10);
      series.set(b.exerciseId, arr);
    }
  }
  let pick = null;
  for (const [exerciseId, values] of series) {
    if (values.length < 3) continue;
    const first = values[0];
    const last = values[values.length - 1];
    const delta = Math.round((last - first) * 10) / 10;
    if (delta > 0 && (!pick || delta > pick.delta)) pick = { exerciseId, values, delta, last };
  }
  if (!pick) {
    const first = [...series.entries()].sort((a, b) => b[1].length - a[1].length)[0];
    if (first) pick = { exerciseId: first[0], values: first[1], delta: 0, last: first[1][first[1].length - 1] };
  }
  return pick;
}

function Barbell({ plates = 2 }) {
  const plateCols = BARBELL_PLATES.slice(0, plates);
  return (
    <svg viewBox="0 0 320 96" style={{ width: '100%', height: 'auto', display: 'block' }} aria-hidden="true">
      <rect x="20" y="45" width="280" height="6" rx="3" fill="#8b7d6c" />
      <rect x="8" y="38" width="16" height="20" rx="3" fill="#6f6354" />
      <rect x="296" y="38" width="16" height="20" rx="3" fill="#6f6354" />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={44 + i * 12} y={16 + i * 5} width="9" height={64 - i * 10} rx="3" fill={plateCols[i] || plateCols[plateCols.length - 1]} opacity={i < plates ? 1 : 0.25} />
          <rect x={267 - i * 12} y={16 + i * 5} width="9" height={64 - i * 10} rx="3" fill={plateCols[i] || plateCols[plateCols.length - 1]} opacity={i < plates ? 1 : 0.25} />
        </g>
      ))}
    </svg>
  );
}

function useCountUp(target, active, ms = 900) {
  const [value, setValue] = useState(active ? 0 : target);
  const raf = useRef(0);
  useEffect(() => {
    if (!active) { setValue(target); return undefined; }
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduce) { setValue(target); return undefined; }
    const start = performance.now();
    const from = Math.max(0, target - 40);
    const tick = (now) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round((from + (target - from) * eased) * 2) / 2);
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, active, ms]);
  return value;
}

export default function OnboardingTour({ days = 3, setDays, unit = 'kg', onUnits, onDone, onSkip, onLoadDemo }) {
  const [step, setStep] = useState(0);
  const demo = useMemo(() => makeDemoStore(), []);
  const todayISO = isoDaysAgo(0);
  const history = demo.history || [];

  const todaySession = useMemo(() => {
    const s = demo.activeSchedule?.sessions || [];
    return s.find((x) => x.dateISO >= todayISO && x.status !== 'done') || s[s.length - 1] || null;
  }, [demo, todayISO]);

  const setsToday = useMemo(() => (todaySession?.blocks || []).reduce((n, b) => n + (Number(b.sets) || 0), 0), [todaySession]);
  const firstBlock = todaySession?.blocks?.[0] || null;
  const firstExercise = firstBlock ? EXERCISE_BY_ID[firstBlock.exerciseId] : null;

  const loadSet = useMemo(() => {
    if (!firstBlock) return { kg: 20, reps: 8 };
    for (let i = history.length - 1; i >= 0; i--) {
      const b = (history[i].blocks || []).find((x) => x.exerciseId === firstBlock.exerciseId);
      if (b) {
        const best = (b.sets || []).filter((s) => s.completed !== false && Number(s.weightKg) > 0).sort((a, b2) => Number(b2.weightKg) - Number(a.weightKg))[0];
        if (best) return { kg: Number(best.weightKg), reps: Number(best.reps) || 8 };
      }
    }
    return { kg: 20, reps: 8 };
  }, [firstBlock, history]);

  const growth = useMemo(() => growthStory(history), [history]);
  const growthExercise = growth ? EXERCISE_BY_ID[growth.exerciseId] : null;

  const byMuscle = useMemo(() => {
    const rows = weeklyMuscleVolume(history, { todayISO, weeks: 8 });
    const lastWithData = [...rows].reverse().find((r) => r.total > 0);
    return (lastWithData || rows[rows.length - 1])?.byMuscle || {};
  }, [history, todayISO]);

  const shownLoad = useCountUp(loadSet.kg, step === 1, 900);

  const screens = [
    {
      id: 'hero',
      bg: 'radial-gradient(120% 70% at 50% 108%, #7a3a12 0%, #2a160c 42%, #12100d 78%)',
      accent: '#e6b45c',
      render: () => (
        <div className="flex-1 flex flex-col items-center text-center px-6 pt-10 pb-2 min-h-0">
          <p className="font-display text-4xl font-bold tracking-tight text-[#f3ead9]">Arise</p>
          <p className="text-[13px] text-[#c2b6a3] mt-1.5">Every set, every day — and the reason behind it.</p>
          <div className="relative flex-1 w-full max-w-[280px] mt-6 min-h-0">
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[260px]">
              <WeightPlate label="25 KG" sub="ARISE" />
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'lift',
      bg: 'linear-gradient(180deg, #4a1f0e 0%, #2a160c 46%, #12100d 100%)',
      accent: '#f0a35a',
      render: () => (
        <div className="flex-1 flex flex-col px-5 pt-6 pb-2 min-h-0">
          <div className="flex items-end justify-between gap-2">
            <p className="font-display text-[56px] leading-none font-bold tracking-tight text-[#f6eee0] tabular-nums">{shownLoad}<span className="text-[22px] align-baseline ml-1 text-[#d8c7ae]">{unit}</span></p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#e6b45c] pb-2">Next load</p>
          </div>
          <div className="mt-4"><Barbell plates={3} /></div>
          <div className="mt-5 rounded-2xl bg-[#1c1814] border border-[#3a322a] px-4 py-3 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-[#a39682]">Set 3 · {firstExercise?.name || 'Romanian Deadlift'}</p>
              <p className="text-base font-bold text-[#f3ead9] tabular-nums">{loadSet.kg} {unit} × {loadSet.reps}</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[#56b17e] text-[#12100d] text-base font-black" aria-hidden="true">✓</span>
          </div>
          <div className="mt-auto pt-5 text-center">
            <p className="font-display text-2xl font-bold text-[#f6eee0]">Load it. Lift it. Log it.</p>
            <p className="text-[12px] text-[#c2b6a3] mt-1">Last time’s numbers are already filled in.</p>
          </div>
        </div>
      ),
    },
    {
      id: 'grow',
      bg: 'linear-gradient(180deg, #0e2233 0%, #10303a 48%, #12100d 100%)',
      accent: '#6fa8e8',
      render: () => {
        const vals = growth?.values || [10, 12, 14, 16, 18, 20];
        const max = Math.max(...vals);
        return (
          <div className="flex-1 flex flex-col px-5 pt-6 pb-2 min-h-0">
            <div className="flex items-end justify-between gap-2">
              <p className="font-display text-[52px] leading-none font-bold tracking-tight text-[#f6eee0] tabular-nums">+{growth?.delta ?? 0}<span className="text-[20px] align-baseline ml-1 text-[#c7d5e6]">{unit}</span></p>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8fb8e8] pb-2">{growthExercise?.name || 'Bench press'}</p>
            </div>
            <div className="flex-1 flex items-end gap-1.5 mt-6 min-h-[120px]" aria-hidden="true">
              {vals.map((v, i) => (
                <span key={i} className="flex-1 rounded-t-md" style={{ height: `${Math.max(12, (v / max) * 100)}%`, background: i < vals.length * 0.4 ? '#5b8fe0' : i < vals.length * 0.7 ? '#9a8fe0' : i < vals.length * 0.9 ? '#e09a5b' : '#d96a5a' }} />
              ))}
            </div>
            <div className="mt-5 text-center">
              <p className="font-display text-2xl font-bold text-[#f6eee0]">Watch your lifts grow</p>
              <p className="text-[12px] text-[#c2b6a3] mt-1">Every lift gets its own graph.</p>
            </div>
          </div>
        );
      },
    },
    {
      id: 'days',
      bg: 'linear-gradient(180deg, #0e2a1c 0%, #123326 46%, #12100d 100%)',
      accent: '#56b17e',
      render: () => (
        <div className="flex-1 flex flex-col px-5 pt-6 pb-2 min-h-0">
          <div className="flex items-end justify-between gap-2">
            <p className="font-display text-[44px] leading-none font-bold tracking-tight text-[#f6eee0]">{new Date().toLocaleDateString('en-GB', { month: 'short' }).toUpperCase()}</p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7fd0a0] pb-2">Year in dots</p>
          </div>
          <div className="mt-4 rounded-2xl bg-[#0f1d16] border border-[#22402f] p-3">
            <YearDots history={history} todayISO={todayISO} size={6.4} gap={2.1} />
          </div>
          <div className="mt-auto pt-4 text-center">
            <p className="font-display text-2xl font-bold text-[#f6eee0]">Every day counts</p>
            <p className="text-[12px] text-[#c2b6a3] mt-1">Each day shows the muscle you trained.</p>
          </div>
        </div>
      ),
    },
    {
      id: 'due',
      bg: 'linear-gradient(180deg, #0c2a2a 0%, #103634 46%, #12100d 100%)',
      accent: '#5fc2b8',
      render: () => (
        <div className="flex-1 flex flex-col px-5 pt-6 pb-2 min-h-0">
          <div className="flex items-end justify-between gap-2">
            <p className="font-display text-[52px] leading-none font-bold tracking-tight text-[#f6eee0] tabular-nums">{setsToday}<span className="text-[18px] align-baseline ml-1.5 text-[#b9d8d4]">sets today</span></p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7fd0c6] pb-2">{todaySession?.title || 'Today'}</p>
          </div>
          <div className="mt-3 rounded-2xl bg-[#0e2221] border border-[#1f403d] p-3">
            <MuscleBodies byMuscle={byMuscle} priorities={{}} />
            <div className="mt-2"><ZoneLegend /></div>
          </div>
          <div className="mt-auto pt-3 text-center">
            <p className="font-display text-2xl font-bold text-[#f6eee0]">Know what’s due</p>
            <p className="text-[12px] text-[#c2b6a3] mt-1">Muscles and lifts, one tap away.</p>
          </div>
        </div>
      ),
    },
    {
      id: 'yours',
      bg: 'linear-gradient(180deg, #3a2410 0%, #24160c 46%, #12100d 100%)',
      accent: '#e6b45c',
      render: () => (
        <div className="flex-1 flex flex-col px-5 pt-6 pb-2 min-h-0">
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-[44px] leading-none font-bold tracking-tight text-[#f6eee0] tabular-nums">{days}<span className="text-[16px] align-baseline ml-1.5 text-[#d8c7ae]">days a week</span></p>
            <div className="flex gap-1.5" role="group" aria-label="Days per week">
              <button type="button" onClick={() => setDays?.(Math.max(2, days - 1))} aria-label="Fewer days per week" className="h-11 w-11 rounded-full border border-[#4a3d31] bg-[#1c1814] text-[#f3ead9] text-xl font-bold">−</button>
              <button type="button" onClick={() => setDays?.(Math.min(7, days + 1))} aria-label="More days per week" className="h-11 w-11 rounded-full border border-[#4a3d31] bg-[#1c1814] text-[#f3ead9] text-xl font-bold">+</button>
            </div>
          </div>
          <div className="flex-1 grid place-items-center min-h-0 py-2">
            <div className="w-[220px]"><WeightPlate label="25 KG" sub="ARISE" dial={{ value: days, max: 7 }} /></div>
          </div>
          <div className="flex items-center justify-center gap-1.5" role="group" aria-label="Weight units">
            {['kg', 'lb'].map((u) => (
              <button key={u} type="button" aria-pressed={unit === u} onClick={() => onUnits?.(u)} className={`min-h-11 min-w-14 rounded-full border px-4 text-sm font-bold ${unit === u ? 'bg-[#f3ead9] text-[#12100d] border-[#f3ead9]' : 'bg-[#1c1814] text-[#c2b6a3] border-[#4a3d31]'}`}>{u}</button>
            ))}
          </div>
          <p className="text-center text-[12px] text-[#c2b6a3] mt-3">Make it yours</p>
          {onLoadDemo && (
            <button type="button" onClick={onLoadDemo} className="mx-auto mt-1 min-h-11 px-3 text-[12px] font-semibold text-[#e6b45c] underline underline-offset-4">Explore with sample data</button>
          )}
        </div>
      ),
    },
  ];

  const cur = screens[step];
  const isLast = step === screens.length - 1;

  return (
    <div data-testid="onboarding-tour" className="flex flex-col min-h-0 flex-1 text-[#f3ead9]" style={{ background: cur.bg }}>
      <div className="flex items-center justify-between px-4 pt-3">
        <div className="flex gap-1.5" aria-hidden="true">
          {screens.map((s, i) => <span key={s.id} className="h-1.5 rounded-full transition-all" style={{ width: i === step ? 18 : 6, background: i <= step ? cur.accent : 'rgba(255,255,255,0.18)' }} />)}
        </div>
        <button type="button" onClick={onSkip} className="min-h-11 px-2 text-[12px] font-semibold text-[#c2b6a3] underline underline-offset-4">Skip tour</button>
      </div>
      {cur.render()}
      <div className="px-5 pb-5 pt-3 space-y-2">
        {step === 0 && onLoadDemo && (
          <button type="button" onClick={onLoadDemo} className="w-full min-h-11 rounded-full text-[13px] font-semibold text-[#e6b45c] underline underline-offset-4">Explore with sample data</button>
        )}
        <button
          type="button"
          autoFocus
          onClick={() => (isLast ? onDone() : setStep((s) => s + 1))}
          className="w-full min-h-12 rounded-full bg-[#f3ead9] text-[#12100d] text-[15px] font-bold"
        >
          {isLast ? 'Start training' : 'Continue'}
        </button>
        <p className="text-center text-[11px] text-[#a39682]">Step {step + 1} of {screens.length} · sample numbers from Arise’s demo log</p>
      </div>
    </div>
  );
}
