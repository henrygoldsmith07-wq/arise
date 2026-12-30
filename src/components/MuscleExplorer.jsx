import { useMemo, useState } from 'react';
import { MUSCLES, GOALS, EQUIPMENT, PROGRAMS } from '../lib/data.js';
import {
  discoveryForMuscle,
  starterDumbbellWeights,
  experienceFromLevel,
  DUMBBELL_EXPERIENCE,
  DUMBBELL_LEVELS,
  DUMBBELL_USES,
  weekPlan,
  weekTally,
  weekStartISO,
} from '../lib/exerciseDiscovery.js';
import { has3d } from '../lib/exercise3d/catalog.js';
import { scienceForMuscle, weeklySetsByMuscle, setsVerdict } from '../lib/exerciseScience.js';
import { generateProgrammeWith } from '../services/programmeService.js';
import FuelCard from './FuelCard.jsx';
import { liveBodyweights } from '../lib/bodyweightLog.js';
import { localDateISO } from '../lib/dateOnly.js';
import { fmtWeight, kgToLb, lbToKg } from '../lib/units.ts';

// "Find by muscle" + "Your week" + "Pick your dumbbells": the ideas behind
// free-trainer (clickable body map, warm-up / exercises / stretch tabs,
// starter dumbbell weights, weekly plan), rebuilt on Arise's own exercise
// library, schedule, programme generator and design tokens. No code, data or
// artwork from that project is used.

const TABS = [
  { id: 'warmup', label: 'Warm-up' },
  { id: 'exercises', label: 'Exercises' },
  { id: 'stretch', label: 'Stretch' },
];

const STATUS_LABEL = { done: 'Done', missed: 'Missed', today: 'Today', planned: 'Planned' };
const STATUS_STYLE = {
  done: 'border-success text-success',
  missed: 'border-line text-ink3',
  today: 'border-ascent text-ascent bg-ascentsoft',
  planned: 'border-line text-ink2',
};

function equipmentLabel(ids){
  return (ids || []).map(id=> EQUIPMENT.find(e=> e.id === id)?.label || id).join(', ');
}

function Region({ muscle, selected, onPick, children }){
  const active = selected === muscle;
  return (
    <g data-muscle={muscle} onClick={()=> onPick(muscle)} stroke="var(--line)" strokeWidth="0.75"
      className={`cursor-pointer transition-colors ${active ? 'fill-[var(--ascent-fill)]' : 'fill-[var(--surface)] hover:fill-[var(--line)]'}`}>
      {children}
    </g>
  );
}

// Original front/back pictogram. Decorative for assistive tech (the chip row
// below is the accessible control); tapping a region picks its muscle.
function BodyFigure({ side, selected, onPick }){
  const back = side === 'back';
  const legTop = back ? 116 : 114;
  const legHeight = back ? 96 : 98;
  return (
    <svg viewBox="-40 2 80 228" className="block w-full h-auto max-h-60 mx-auto" aria-hidden="true" focusable="false">
      <g stroke="var(--line)" strokeWidth="0.75" className="fill-[var(--line)]">
        <circle cx="0" cy="16" r="10" />
        <rect x="-4" y="24" width="8" height="8" rx="2" />
        <circle cx="-31" cy="106" r="4.5" />
        <circle cx="31" cy="106" r="4.5" />
        <rect x="-17" y="212" width="16" height="7" rx="3.5" />
        <rect x="1" y="212" width="16" height="7" rx="3.5" />
      </g>
      <Region muscle="Shoulders" selected={selected} onPick={onPick}>
        <ellipse cx="-21" cy="40" rx="9" ry="6.5" transform="rotate(-22 -21 40)" />
        <ellipse cx="21" cy="40" rx="9" ry="6.5" transform="rotate(22 21 40)" />
      </Region>
      <Region muscle="Arms" selected={selected} onPick={onPick}>
        <rect x="-30" y="46" width="9" height="56" rx="4.5" transform="rotate(6 -25.5 48)" />
        <rect x="21" y="46" width="9" height="56" rx="4.5" transform="rotate(-6 25.5 48)" />
      </Region>
      {back ? (
        <>
          <Region muscle="Back" selected={selected} onPick={onPick}>
            <rect x="-17" y="34" width="34" height="44" rx="8" />
          </Region>
          <Region muscle="Core" selected={selected} onPick={onPick}>
            <rect x="-14" y="80" width="28" height="18" rx="6" />
          </Region>
          <Region muscle="Glutes" selected={selected} onPick={onPick}>
            <ellipse cx="-8" cy="105" rx="8" ry="8" />
            <ellipse cx="8" cy="105" rx="8" ry="8" />
          </Region>
        </>
      ) : (
        <>
          <Region muscle="Chest" selected={selected} onPick={onPick}>
            <rect x="-15" y="34" width="30" height="24" rx="7" />
          </Region>
          <Region muscle="Core" selected={selected} onPick={onPick}>
            <rect x="-14" y="62" width="28" height="36" rx="7" />
          </Region>
          <g stroke="var(--line)" strokeWidth="0.75" className="fill-[var(--line)]">
            <rect x="-15" y="101" width="30" height="12" rx="5" />
          </g>
        </>
      )}
      <Region muscle="Legs" selected={selected} onPick={onPick}>
        <rect x="-15" y={legTop} width="13" height={legHeight} rx="6" />
        <rect x="2" y={legTop} width="13" height={legHeight} rx="6" />
      </Region>
    </svg>
  );
}

function ExerciseRow({ exercise, onOpen }){
  return (
    <li>
      <button type="button" onClick={()=> onOpen(exercise)} className="w-full text-left min-h-11 py-2 flex items-center gap-2 border-b border-line last:border-0">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold break-words">{exercise.name}</span>
          <span className="block text-[11px] text-ink3">
            {exercise.level} · {equipmentLabel(exercise.equipment)}{has3d(exercise.id) ? ' · 3D demo' : ''}
          </span>
        </span>
        <span className="shrink-0 text-[11px] font-bold text-ink3" aria-hidden="true">Details ›</span>
      </button>
    </li>
  );
}

function FindByMuscle({ availableEquipment, onOpen, history = [] }){
  const [muscle,setMuscle] = useState('');
  const [tab,setTab] = useState('exercises');
  const [kitOnly,setKitOnly] = useState(Boolean(availableEquipment?.length));
  const kit = kitOnly && availableEquipment?.length ? availableEquipment : null;
  const data = useMemo(()=> (muscle ? discoveryForMuscle(muscle, { equipment: kit }) : null), [muscle, kit]);
  const pick = (next)=> setMuscle(prev=> (prev === next ? '' : next));
  const items = data ? data[tab] : [];
  const todayISO = localDateISO();
  const science = muscle ? scienceForMuscle(muscle) : null;
  const weekSets = useMemo(()=> weeklySetsByMuscle(history, todayISO).get(muscle) || 0, [history, todayISO, muscle]);
  const verdict = science ? setsVerdict(weekSets, muscle) : null;

  return (
    <section className="rounded-xl border border-line bg-surface p-3 space-y-3" aria-label="Find by muscle" data-testid="muscle-explorer">
      <div>
        <h3 className="text-sm font-extrabold tracking-tight">Find by muscle</h3>
        <p className="text-[11px] text-ink3 mt-0.5">Tap a muscle to see its warm-up, exercises and stretches.</p>
      </div>

      <div className="rounded-lg border border-line bg-surface2 p-2">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <BodyFigure side="front" selected={muscle} onPick={pick} />
            <p className="text-center text-[10px] font-semibold text-ink3 mt-0.5">Front</p>
          </div>
          <div className="flex-1 min-w-0">
            <BodyFigure side="back" selected={muscle} onPick={pick} />
            <p className="text-center text-[10px] font-semibold text-ink3 mt-0.5">Back</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Choose a muscle">
        {MUSCLES.map(m=> {
          const active = muscle === m;
          return (
            <button key={m} type="button" onClick={()=> pick(m)} aria-pressed={active}
              className={`min-h-11 rounded-full border px-3 text-xs font-bold transition-colors ${active ? 'bg-ascentsoft border-ascent text-ascent' : 'bg-surface border-line text-ink2 hover:border-ink3'}`}>
              {m}
            </button>
          );
        })}
      </div>

      {availableEquipment?.length > 0 && (
        <label className="check-control flex flex-wrap items-center gap-x-2 text-xs min-h-11">
          <input type="checkbox" checked={kitOnly} onChange={e=> setKitOnly(e.target.checked)} />
          <span className="check-mark" aria-hidden="true"></span>
          <span className="font-semibold">Only my kit</span>
          <span className="text-ink3 min-w-0 break-words">({availableEquipment.join(', ')})</span>
        </label>
      )}

      {muscle && data ? (
        <div className="space-y-2">
          <div className="flex rounded-lg border border-line overflow-hidden" role="tablist" aria-label={`${muscle}: warm-up, exercises and stretches`}>
            {TABS.map(t=> (
              <button key={t.id} type="button" role="tab" id={`muscle-tab-${t.id}`} aria-selected={tab===t.id} aria-controls="muscle-tab-panel" onClick={()=> setTab(t.id)}
                className={`flex-1 min-h-11 px-2 text-xs font-bold transition-colors ${tab===t.id ? 'bg-surface2 text-ink' : 'text-ink3 hover:text-ink'}`}>
                {t.label} <span className="font-mono tabular-nums font-normal text-ink3">{data[t.id].length}</span>
              </button>
            ))}
          </div>
          <div id="muscle-tab-panel" role="tabpanel" aria-labelledby={`muscle-tab-${tab}`}>
            {tab === 'stretch' && data.stretchIsGeneral && (
              <p className="text-[11px] text-ink3 mb-1">No stretch in the library is tagged {muscle} — these cool the whole body down.</p>
            )}
            {tab === 'warmup' && (
              <p className="text-[11px] text-ink3 mb-1">Two to three minutes of easy movement before the working sets.</p>
            )}
            {items.length ? (
              <ul className="max-h-80 overflow-y-auto pr-1">{items.map(ex=> <ExerciseRow key={ex.id} exercise={ex} onOpen={onOpen} />)}</ul>
            ) : (
              <p className="text-xs text-ink3 py-3">Nothing in the library for {muscle} with this kit — untick “Only my kit” to see more.</p>
            )}
          </div>
          {science && (
            <details className="rounded-lg border border-line bg-surface2 px-3 py-2" data-testid="muscle-science">
              <summary className="text-xs font-bold cursor-pointer min-h-11 flex items-center">The science · {muscle}</summary>
              <div className="mt-1.5 space-y-2 text-[11px] text-ink2">
                <p>{science.what}</p>
                <p><span className="font-bold text-ink">Weekly sets:</span> the research range for {muscle.toLowerCase()} is {science.weeklySets[1] ? `${science.weeklySets[0]}–${science.weeklySets[1]} hard sets` : 'measured in minutes, not sets'}.</p>
                {verdict && (
                  <p className={verdict.tone === 'below' ? 'text-review' : verdict.tone === 'in-range' ? 'text-success' : 'text-ink2'} data-testid="muscle-sets-verdict">
                    <span className="font-bold">Your week:</span> {verdict.text}
                  </p>
                )}
                <p>{science.why}</p>
                <ul className="space-y-1">
                  {science.sources.map(src=> (
                    <li key={src.id}>
                      <a href={src.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 text-ink2 hover:text-ink">{src.label}</a>
                    </li>
                  ))}
                </ul>
                <p className="text-ink3">Training guidance from published reviews, not medical advice.</p>
              </div>
            </details>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-ink3">Pick a muscle on the body or a chip above. Details open in the list below with the 3D form demo.</p>
      )}
    </section>
  );
}

function YourWeek({ store, setStore, availableEquipment }){
  const todayISO = localDateISO();
  const schedule = store?.activeSchedule || null;
  const onboarding = store?.onboarding || {};
  const [daysPerWeek,setDaysPerWeek] = useState(()=> {
    const n = Number(onboarding.daysPerWeek) || 3;
    return Math.min(5, Math.max(2, Math.round(n)));
  });
  const [goal,setGoal] = useState(()=> GOALS.some(g=> g.id === onboarding.goal) ? onboarding.goal : 'general');
  const [preview,setPreview] = useState(null);
  const [error,setError] = useState('');
  const weekStart = weekStartISO(todayISO);
  const days = useMemo(()=> (schedule ? weekPlan(schedule, store?.history || [], todayISO) : []), [schedule, store?.history, todayISO]);
  const tally = weekTally(days);
  const programName = schedule ? (schedule.name || PROGRAMS.find(p=> p.id === schedule.programId)?.name || 'Your plan') : '';
  const kit = availableEquipment?.length ? availableEquipment : onboarding.equipment?.length ? onboarding.equipment : ['bodyweight'];

  const overrides = ()=> ({
    goal,
    daysPerWeek,
    equipment: kit,
    level: onboarding.level || 'Beginner',
    startDateISO: weekStart,
  });

  const buildPreview = ()=>{
    try {
      setError('');
      setPreview(generateProgrammeWith(store, overrides()).generated);
    } catch (err) {
      setPreview(null);
      setError(err?.message || 'Could not build a plan from that combination.');
    }
  };

  const startWeek = ()=>{
    if(!store || !setStore) return;
    try {
      setError('');
      const result = generateProgrammeWith(store, overrides());
      setStore(result.store);
      setPreview(null);
    } catch (err) {
      setError(err?.message || 'Could not start that plan.');
    }
  };

  return (
    <section className="rounded-xl border border-line bg-surface p-3 space-y-3" aria-label="Your week" data-testid="week-panel">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-extrabold tracking-tight">Your week</h3>
        {schedule && <span className="text-[11px] text-ink3 text-right">{programName} · {tally.done}/{tally.planned} done</span>}
      </div>

      {schedule ? (
        <ul className="divide-y divide-line -my-1">
          {days.map(day=> (
            <li key={day.dateISO} className={`flex items-center gap-3 py-2 ${day.isToday ? 'bg-ascentsoft -mx-2 px-2 rounded-lg' : ''}`}>
              <span className="w-9 shrink-0 text-center">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-ink3">{day.weekday}</span>
                <span className={`block text-base font-extrabold tabular-nums ${day.isToday ? 'text-ascent' : 'text-ink'}`}>{day.dayOfMonth}</span>
              </span>
              <span className="min-w-0 flex-1">
                {day.session ? (
                  <>
                    <span className="block text-sm font-bold break-words">{day.session.title}</span>
                    <span className="block text-[11px] text-ink3">{day.session.exerciseCount} exercise{day.session.exerciseCount === 1 ? '' : 's'} · {day.session.setCount} sets{day.session.focus.length ? ` · ${day.session.focus.join(' · ')}` : ''}</span>
                  </>
                ) : (
                  <span className="block text-xs text-ink3">Rest day</span>
                )}
              </span>
              {day.status !== 'rest' && (
                <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-full border ${STATUS_STYLE[day.status]}`}>{STATUS_LABEL[day.status]}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-ink2">No plan for this week yet. Choose a goal and how many days you can train; Arise builds a dated week from your kit and level and shows it before anything is saved.</p>
          <div>
            <p className="text-[11px] font-semibold text-ink3">Days per week</p>
            <div className="mt-1 flex gap-1.5" role="group" aria-label="Days per week">
              {[2,3,4,5].map(n=> (
                <button key={n} type="button" onClick={()=> { setDaysPerWeek(n); setPreview(null); setError(''); }} aria-pressed={daysPerWeek===n}
                  className={`min-h-11 min-w-11 rounded-lg border text-sm font-bold transition-colors ${daysPerWeek===n ? 'bg-ascentsoft border-ascent text-ascent' : 'bg-surface border-line text-ink2 hover:border-ink3'}`}>{n}</button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Goal</span>
            <select value={goal} onChange={e=> { setGoal(e.target.value); setPreview(null); setError(''); }} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 text-sm">
              {GOALS.map(g=> <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </label>
          <p className="text-[11px] text-ink3">Kit: {equipmentLabel(kit)} · Level: {onboarding.level || 'Beginner'} (from onboarding).</p>
          {!preview ? (
            <button type="button" onClick={buildPreview} className="btn btn-secondary w-full min-h-11 rounded-lg text-xs font-bold">Preview my week</button>
          ) : (
            <div className="rounded-lg border border-line bg-surface2 p-3 space-y-2">
              <p className="text-xs font-bold">{preview.name || 'Your plan'} · {preview.sessions.length} sessions</p>
              <ul className="space-y-1">
                {preview.sessions.slice(0, 7).map(s=> (
                  <li key={s.id} className="text-[11px] text-ink2 flex gap-2">
                    <span className="font-mono tabular-nums text-ink3 shrink-0">{s.dateISO.slice(5)}</span>
                    <span className="font-semibold text-ink">{s.title}</span>
                    <span className="text-ink3">· {s.blocks.length} exercises</span>
                  </li>
                ))}
              </ul>
              {preview.sessions.length > 7 && <p className="text-[11px] text-ink3">+ {preview.sessions.length - 7} more sessions after this week</p>}
              {preview.generationWarnings?.length > 0 && (
                <p className="text-[11px] text-ink3">{preview.generationWarnings.length} constraint{preview.generationWarnings.length === 1 ? '' : 's'} could not be fully met with your kit — you can swap inside the session.</p>
              )}
              <p className="text-[11px] text-ink3">Preview only — nothing is saved until you start.</p>
              <div className="flex gap-2">
                <button type="button" onClick={startWeek} disabled={!store || !setStore} className="btn btn-primary flex-1 min-h-11 rounded-lg text-xs font-bold">Start this week</button>
                <button type="button" onClick={()=> setPreview(null)} className="btn btn-secondary min-h-11 rounded-lg px-4 text-xs font-bold">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}
      {error && <p role="status" className="text-xs text-danger">{error}</p>}
    </section>
  );
}

function DumbbellStarter({ store }){
  const units = store?.preferences?.units === 'lb' ? 'lb' : 'kg';
  const weighIns = liveBodyweights(store?.bodyweightLog);
  const latestKg = weighIns.length ? weighIns[weighIns.length - 1].kg : null;
  const [bodyInput,setBodyInput] = useState(()=> (latestKg ? String(Math.round((units === 'lb' ? kgToLb(latestKg) : latestKg) * 10) / 10) : ''));
  const [experience,setExperience] = useState(()=> experienceFromLevel(store?.onboarding?.level));
  const [result,setResult] = useState(null);
  const [error,setError] = useState('');
  const rackKg = Array.isArray(store?.onboarding?.plateConfig?.dumbbellsKg) ? store.onboarding.plateConfig.dumbbellsKg : null;

  const suggest = ()=>{
    const entered = Number(String(bodyInput).replace(',', '.'));
    if(!Number.isFinite(entered) || entered <= 0){ setResult(null); setError('Enter your body weight first.'); return; }
    const bodyKg = units === 'lb' ? lbToKg(entered) : entered;
    const next = starterDumbbellWeights({ bodyKg, experience, units, rackKg });
    if(!next){ setResult(null); setError(`Enter a body weight between ${fmtWeight(30, units)} and ${fmtWeight(300, units)}.`); return; }
    setError('');
    setResult(next);
  };

  return (
    <details className="rounded-xl border border-line bg-surface px-3" data-testid="dumbbell-starter">
      <summary className="min-h-11 flex items-center text-sm font-bold cursor-pointer">Pick your dumbbells</summary>
      <div className="pb-3 space-y-3">
        <p className="text-[11px] text-ink3">A starting guess for your first dumbbell session, from body weight and experience.</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Body weight ({units})</span>
            <input value={bodyInput} onChange={e=> { setBodyInput(e.target.value); setResult(null); setError(''); }} inputMode="decimal" type="number" min="1" step="0.1" placeholder={units === 'lb' ? 'e.g. 165' : 'e.g. 75'} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 text-sm" data-testid="dumbbell-body-input" />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink3">Experience</span>
            <select value={experience} onChange={e=> { setExperience(e.target.value); setResult(null); }} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2 text-sm">
              {DUMBBELL_EXPERIENCE.map(row=> <option key={row.id} value={row.id}>{row.label}</option>)}
            </select>
          </label>
        </div>
        <button type="button" onClick={suggest} className="btn btn-secondary w-full min-h-11 rounded-lg text-xs font-bold" data-testid="dumbbell-suggest">Suggest weights</button>
        {error && <p role="status" className="text-xs text-danger">{error}</p>}
        {result && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {DUMBBELL_LEVELS.map(level=> (
                <div key={level} className="rounded-lg border border-line bg-surface2 p-2">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-ink3">{level}</p>
                  <p className="text-base font-extrabold tabular-nums text-ink mt-0.5">{fmtWeight(result[level], units)}</p>
                  <p className="text-[10px] text-ink3 mt-0.5 leading-snug">{DUMBBELL_USES[level]}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-ink3">
              {result.basis === 'rack' ? 'Snapped to the dumbbells saved in onboarding. ' : `Rounded to the nearest ${units === 'lb' ? '5 lb' : 'whole kg'}. `}
              A starting guess only — if you clear the top of the rep range with clean form, go heavier; if form breaks, go lighter.
            </p>
          </div>
        )}
      </div>
    </details>
  );
}

export default function MuscleExplorer({ store = null, setStore = null, availableEquipment = [], onOpen }){
  const open = (exercise)=> { if(typeof onOpen === 'function') onOpen(exercise); };
  return (
    <>
      <FindByMuscle availableEquipment={availableEquipment} onOpen={open} history={store?.history || []} />
      <YourWeek store={store} setStore={setStore} availableEquipment={availableEquipment} />
      <DumbbellStarter store={store} />
      <FuelCard store={store} />
    </>
  );
}
