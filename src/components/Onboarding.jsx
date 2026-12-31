import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useDialogA11y } from '../lib/a11y.js';
import { saveDraft, loadDraft, clearDraft, draftDiffers } from '../lib/onboardingDraft.js';
import { EQUIPMENT, EQUIPMENT_PRESETS, LOCATIONS, defaultKitForLocation, GOALS, LEVELS, EXERCISES, exerciseAvailable } from '../lib/data.js';
import { DEFAULT_PLATE_DENOMINATIONS_KG, coarseStackWarning } from '../lib/plates.js';
import { asUnit, weightInputToKg, weightInputValue } from '../lib/units.ts';
import ExercisePreferencePicker from './ExercisePreferencePicker.jsx';
import { HOLDING_BACK, holdingBackPayoff, sanitiseHoldingBack } from '../lib/onboardingHoldingBack.js';

const OnboardingTour = lazy(()=> import('./OnboardingTour.jsx'));


const SPORTS = [
  { id:'none', label:'No' },
  { id:'cycling', label:'Cycling' },
  { id:'running', label:'Running' },
  { id:'triathlon', label:'Triathlon' },
];

export default function Onboarding({ open, onClose, onComplete, initial, units = 'kg', onUnits = null, onLoadDemo = null }){
  const unit = asUnit(units);
  const toKg = (value)=> Number(weightInputToKg(value, unit));
  const displayList = (values)=> (values || []).map((value)=> weightInputValue(value, unit)).join(', ');
  // First run opens on the one-shot tour (six screens, then the setup form);
  // editing an existing profile goes straight to the form. "Skip tour" jumps
  // to the form too, so every form path stays one tap away.
  const [phase,setPhase]=useState(()=> initial ? 'form' : 'tour');
  const [step,setStep]=useState(0);
  const [saving,setSaving]=useState(false);
  const [goal,setGoal]=useState(initial?.goal || 'general');
  const [holdingBack,setHoldingBack]=useState(sanitiseHoldingBack(initial?.holdingBack));
  const [sport,setSport]=useState(initial?.sport || 'none');
  const [rideDaysPerWeek,setRideDaysPerWeek]=useState(Number(initial?.rideDaysPerWeek) || 0);
  const [equipment,setEquipment]=useState(initial?.equipment || ['bodyweight']);
  const [location,setLocation]=useState(initial?.location || 'home');
  const [level,setLevel]=useState(initial?.level || 'Beginner');
  const [days,setDays]=useState(initial?.daysPerWeek || 3);
  const [minutes,setMinutes]=useState(initial?.availableMinutes || 45);
  const [preferredExerciseIds,setPreferredExerciseIds]=useState(initial?.preferredExerciseIds || []);
  const [dislikedExerciseIds,setDislikedExerciseIds]=useState(initial?.dislikedExerciseIds || []);
  const [barWeightKg,setBarWeightKg]=useState(initial?.plateConfig?.barWeightKg ?? 20);
  const [plateDenominationsKg,setPlateDenominationsKg]=useState(initial?.plateConfig?.platesKg || DEFAULT_PLATE_DENOMINATIONS_KG);
  const [dumbbellsInput,setDumbbellsInput]=useState(Array.isArray(initial?.plateConfig?.dumbbellsKg) ? displayList(initial.plateConfig.dumbbellsKg) : '');
  const [machineIncrementInput,setMachineIncrementInput]=useState(initial?.plateConfig?.machineIncrementKg != null ? weightInputValue(initial.plateConfig.machineIncrementKg, unit) : '');
  const dialogRef = useRef(null);
  const [ready,setReady]=useState(false);
  const [restored,setRestored]=useState(false);

  // Reset to initial values only when the dialog opens — not whenever the
  // parent re-creates onClose, which would silently wipe in-progress edits.
  useEffect(()=>{
    if(!open) return;
    // Restore answers left behind by an accidental close (Esc / outside tap).
    const draft = loadDraft();
    const baseline = {
      goal: initial?.goal || 'general', holdingBack: initial?.holdingBack || null, equipment: initial?.equipment || ['bodyweight'],
      location: initial?.location || 'home', sport: initial?.sport || 'none', rideDaysPerWeek: Number(initial?.rideDaysPerWeek) || 0, level: initial?.level || 'Beginner',
      days: initial?.daysPerWeek || 3, minutes: initial?.availableMinutes || 45,
      preferredExerciseIds: initial?.preferredExerciseIds || [], dislikedExerciseIds: initial?.dislikedExerciseIds || [],
      barWeightKg: Number(initial?.plateConfig?.barWeightKg ?? 20) || 0,
      plateDenominationsKg: initial?.plateConfig?.platesKg || DEFAULT_PLATE_DENOMINATIONS_KG,
      dumbbellsInput: Array.isArray(initial?.plateConfig?.dumbbellsKg) ? displayList(initial.plateConfig.dumbbellsKg) : '',
      machineIncrementInput: initial?.plateConfig?.machineIncrementKg != null ? weightInputValue(initial.plateConfig.machineIncrementKg, unit) : '',
    };
    const hasDraft = draftDiffers(draft, baseline);
    // First run opens on the tour unless a draft is waiting to be picked up.
    setPhase(initial || hasDraft ? 'form' : 'tour');
    setStep(0);
    setGoal(initial?.goal || 'general');
    setHoldingBack(sanitiseHoldingBack(initial?.holdingBack));
    setSport(initial?.sport || 'none');
    setRideDaysPerWeek(Number(initial?.rideDaysPerWeek) || 0);
    setEquipment(initial?.equipment || ['bodyweight']);
    setLocation(initial?.location || 'home');
    setLevel(initial?.level || 'Beginner');
    setDays(initial?.daysPerWeek || 3);
    setMinutes(initial?.availableMinutes || 45);
    setPreferredExerciseIds(initial?.preferredExerciseIds || []);
    setDislikedExerciseIds(initial?.dislikedExerciseIds || []);
    setBarWeightKg(initial?.plateConfig?.barWeightKg ?? 20);
    setPlateDenominationsKg(initial?.plateConfig?.platesKg || DEFAULT_PLATE_DENOMINATIONS_KG);
    setDumbbellsInput(Array.isArray(initial?.plateConfig?.dumbbellsKg) ? displayList(initial.plateConfig.dumbbellsKg) : '');
    setMachineIncrementInput(initial?.plateConfig?.machineIncrementKg != null ? weightInputValue(initial.plateConfig.machineIncrementKg, unit) : '');
    if(hasDraft){
      if(draft.goal) setGoal(draft.goal);
      if(draft.holdingBack) setHoldingBack(sanitiseHoldingBack(draft.holdingBack));
      if(draft.equipment) setEquipment(draft.equipment);
      if(draft.location) setLocation(draft.location);
      if(draft.level) setLevel(draft.level);
      if(draft.sport) setSport(draft.sport);
      if(Number.isFinite(draft.rideDaysPerWeek)) setRideDaysPerWeek(draft.rideDaysPerWeek);
      if(draft.days) setDays(draft.days);
      if(draft.minutes) setMinutes(draft.minutes);
      if(draft.preferredExerciseIds) setPreferredExerciseIds(draft.preferredExerciseIds);
      if(draft.dislikedExerciseIds) setDislikedExerciseIds(draft.dislikedExerciseIds);
      if(draft.barWeightKg != null) setBarWeightKg(draft.barWeightKg);
      if(draft.plateDenominationsKg) setPlateDenominationsKg(draft.plateDenominationsKg);
      if(typeof draft.dumbbellsInput === 'string') setDumbbellsInput(draft.dumbbellsInput);
      if(typeof draft.machineIncrementInput === 'string') setMachineIncrementInput(draft.machineIncrementInput);
      if(Number.isInteger(draft.step)) setStep(Math.max(0, Math.min(draft.step, 9)));
      setRestored(true);
    } else setRestored(false);
    setReady(true);
    return ()=> setReady(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(()=>{
    if(!open) return;
    const onKey = (e)=>{ if(e.key==='Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    // Focus the close button for keyboard users; the lazy tour autofocuses
    // its own primary button when it mounts, and skipping it lands here.
    requestAnimationFrame(()=>{
      const root = dialogRef.current;
      if(!root) return;
      (root.querySelector('button[aria-label="Close"]') || root.querySelector('button'))?.focus();
    });
    return ()=> window.removeEventListener('keydown', onKey);
  }, [open, onClose, phase]);

  // Autosave on every change so closing never loses answers.
  useEffect(()=>{
    if(!open || !ready) return;
    saveDraft({ goal, holdingBack, equipment, location, sport, rideDaysPerWeek, level, days, minutes, preferredExerciseIds, dislikedExerciseIds,
      barWeightKg: Number(barWeightKg) || 0, plateDenominationsKg, dumbbellsInput, machineIncrementInput, step });
  }, [open, ready, goal, holdingBack, equipment, location, sport, rideDaysPerWeek, level, days, minutes, preferredExerciseIds, dislikedExerciseIds, barWeightKg, plateDenominationsKg, dumbbellsInput, machineIncrementInput, step]);

  // Focus capture/trap/restore for the modal, active only while open.
  const { rootRef, trapTab } = useDialogA11y({ active: open });

  if(!open) return null;

  const toggleEq = (id)=>{
    setEquipment(prev=> prev.includes(id) ? prev.filter(x=>x!==id) : [...prev, id]);
  };

  const togglePreference = (id, kind)=>{
    if(kind==='preferred'){
      setPreferredExerciseIds(prev=> prev.includes(id) ? prev.filter(x=>x!==id) : [...prev, id]);
      setDislikedExerciseIds(prev=> prev.filter(x=>x!==id));
    } else {
      setDislikedExerciseIds(prev=> prev.includes(id) ? prev.filter(x=>x!==id) : [...prev, id]);
      setPreferredExerciseIds(prev=> prev.filter(x=>x!==id));
    }
  };

  const togglePlate = (kg)=>{
    setPlateDenominationsKg(prev=> prev.includes(kg) ? prev.filter(value=> value!==kg) : [...prev, kg].sort((a, b)=> a - b));
  };

  const preferenceKit = [...new Set([...(equipment.length ? equipment : ['bodyweight']), 'bodyweight'])];
  const preferenceExercises = EXERCISES.filter(ex=> exerciseAvailable(ex.id, preferenceKit));

  const parseDumbbellList = ()=>{
    return [...new Set(
      String(dumbbellsInput).split(/[,\s]+/).map(v=> toKg(v)).filter(v=> Number.isFinite(v) && v>0)
    )].sort((a,b)=> a-b);
  };

  const complete = async ()=>{
    if(saving) return;
    const parsedDumbbells = parseDumbbellList();
    const wantsMachine = equipment.includes('machine') || equipment.includes('cable');
    let plateConfig = null;
    // Only include the sections that match the user's actual kit so the load
    // dispatcher rounds each equipment type against real, owned increments.
    if(equipment.includes('barbell') || parsedDumbbells.length || wantsMachine){
      plateConfig = {};
      if(equipment.includes('barbell')){
        plateConfig.barWeightKg = Number(barWeightKg) || 0;
        plateConfig.platesKg = plateDenominationsKg;
      }
      if(parsedDumbbells.length) plateConfig.dumbbellsKg = parsedDumbbells;
      if(wantsMachine){
        plateConfig.machineIncrementKg = Math.max(0.25, toKg(machineIncrementInput) || 2.5);
      }
    }
    const payload = {
      goal,
      holdingBack: sanitiseHoldingBack(holdingBack) || null,
      sport,
      ...(sport !== 'none' && rideDaysPerWeek ? { rideDaysPerWeek } : {}),
      equipment: equipment.length ? equipment : ['bodyweight'],
      location,
      level,
      daysPerWeek: days,
      availableMinutes: Math.max(10, Number(minutes) || 45),
      preferredExerciseIds,
      dislikedExerciseIds,
      plateConfig,
    };
    clearDraft();
    // Close only once the parent has finished applying the answers (on the
    // first completion that includes generating and starting the first
    // plan). Closing first left a window where Today showed no programme and
    // any write made in it was clobbered when the late plan landed.
    setSaving(true);
    try{ await onComplete(payload); }
    finally{ setSaving(false); onClose(); }
  };

  const steps = [
    {
      title: 'What’s the goal?',
      body: (
        <div className="grid gap-2">
          {/* Beginner quick start: pre-selects a proven starter configuration.
              The remaining steps still walk through with these defaults, so
              the user sees and can change every choice — nothing is decided
              invisibly on their behalf. */}
          <button
            onClick={()=> {
              setGoal('general'); setLocation('home'); setEquipment(['bodyweight']);
              setLevel('Beginner'); setDays(3); setMinutes(30);
              setStep(1);
            }}
            className="text-left rounded-xl border border-line bg-surface2 p-3 hover:border-ink3"
          >
            <span className="block font-bold">New to training? Start here</span>
            <span className="block text-xs text-ink3 mt-0.5">Pre-fills a gentle starter: bodyweight at home, 3×30 min. Every answer stays editable on the following screens.</span>
          </button>
          {/* Medical/safety disclaimer: shown before any training decision so
              the app's nature is clear from the first screen. Full text lives
              in docs/DISCLAIMERS.md; the Legal section in More links to it. */}
          <p role="note" className="rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink3 leading-snug">
            Arise is a training log and coach — <span className="font-bold text-ink">not a medical device</span>.
            It does not diagnose, treat, or prevent injury or illness. Check with a qualified professional
            before starting a new program, and stop and seek care if exercise causes pain.
          </p>
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3 pt-1">Or choose a goal</p>
          {GOALS.map(g=> (
            <button key={g.id} onClick={()=> setGoal(g.id)} className={`text-left rounded-xl border p-3 ${goal===g.id ? 'bg-ink text-bg border-ink' : 'bg-surface border-line hover:border-ink3'}`}>
              <span className="block font-bold">{g.label}</span><span className={`block text-xs ${goal===g.id ? 'text-bg/80' : 'text-ink3'}`}>{g.hint}</span>
            </button>
          ))}
          {/* Bevel playbook (Henry, 29 Dec): ask what's wrong before selling,
              and give the answer a payoff that points at the feature that
              fixes it. Inline on the goal step so the step count — and every
              e2e flow that walks the wizard — stays the same. */}
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3 pt-1">What’s holding you back?</p>
          <div className="grid gap-1.5" role="group" aria-label="What’s holding you back?">
            {HOLDING_BACK.map((o)=> (
              <button
                key={o.id}
                type="button"
                aria-pressed={holdingBack===o.id}
                onClick={()=> setHoldingBack(holdingBack===o.id ? null : o.id)}
                className={`text-left rounded-xl border px-3 py-2 min-h-11 text-sm font-semibold ${holdingBack===o.id ? 'bg-ink text-bg border-ink' : 'bg-surface border-line hover:border-ink3'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          {holdingBack && (()=> {
            const p = holdingBackPayoff(holdingBack);
            if(!p) return null;
            return (
              <div className="rounded-2xl border border-line bg-surface2 p-4 flex items-center gap-4" data-testid="holding-back-payoff">
                <div className="text-center leading-none shrink-0">
                  <div className="text-4xl font-black tabular-nums tracking-tight">{p.stat}</div>
                  <div className="text-[11px] text-ink3 mt-1 max-w-[6.5rem]">{p.unit}</div>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold">{p.title}</div>
                  <div className="text-xs text-ink3 mt-0.5">{p.body}</div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink3 mt-1">Where you’ll see it · {p.where}</div>
                </div>
              </div>
            );
          })()}
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3 pt-1">Do you also ride, run or race?</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Endurance sport">
            {SPORTS.map(o=> (
              <button key={o.id} type="button" aria-pressed={sport===o.id} onClick={()=> setSport(o.id)} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${sport===o.id ? 'bg-ink text-bg border-ink' : 'bg-surface border-line hover:border-ink3'}`}>{o.label}</button>
            ))}
          </div>
          {sport !== 'none' && (
            <div className="flex flex-col gap-2" data-testid="ride-days-question">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink3 pt-1">How many days a week do you ride or train?</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Ride days per week">
                {[1,2,3,4,5,6,7].map(n=> (
                  <button key={n} type="button" aria-pressed={rideDaysPerWeek===n} onClick={()=> setRideDaysPerWeek(n)} className={`min-h-11 min-w-11 rounded-lg border px-3 text-sm font-semibold ${rideDaysPerWeek===n ? 'bg-ink text-bg border-ink' : 'bg-surface border-line hover:border-ink3'}`}>{n}</button>
                ))}
              </div>
              {rideDaysPerWeek >= 4 && <p className="text-xs text-ink3">4+ ride days: we’ll pick the 2-day heavy-week plan so lifting doesn’t crowd your key rides.</p>}
            </div>
          )}
          {sport !== 'none' && <p className="text-xs text-ink3">We’ll offer an upper-body-first plan that keeps leg work short so training doesn’t leave you heavy for your sessions. Optional, and it stays on your device.</p>}
        </div>
      )
    },
    {
      title: 'Where will you train?',
      body: (
        <div className="grid gap-2">
          {LOCATIONS.map(l=> (
            <button key={l.id} onClick={()=> setLocation(l.id)} className={`text-left rounded-xl border p-3 ${location===l.id ? 'bg-ink text-bg border-ink' : 'bg-surface border-line hover:border-ink3'}`}>
              <span className="block font-bold">{l.label}</span><span className={`block text-xs ${location===l.id ? 'text-bg/80' : 'text-ink3'}`}>{l.hint}</span>
            </button>
          ))}
        </div>
      )
    },
    {
      title: 'What kit do you have?',
      body: (
        <div className="space-y-2">
          {/* A gym-goer who taps Next here with only Bodyweight ticked gets
              a bodyweight plan — say so where the choice is made. */}
          {location === 'gym' && equipment.length === 1 && equipment[0] === 'bodyweight' && (
            <div className="flex items-center gap-2 text-xs text-ink2 bg-surface2 rounded-lg px-3 py-2">
              <span className="flex-1">Training at a gym? Only <strong>Bodyweight</strong> is ticked, so your plan would be bodyweight-only.</span>
              <button type="button" onClick={()=> setEquipment(defaultKitForLocation('gym'))} className="shrink-0 min-h-11 rounded-lg border border-ink bg-ink text-bg px-3 font-bold">Tick everything</button>
            </div>
          )}
          <p className="text-xs text-ink3">Pick everything you can use today. We’ll only recommend exercises you can actually do, and surface substitutions otherwise. You can change this anytime in More.</p>
          <div className="flex flex-wrap gap-1.5">
            {EQUIPMENT_PRESETS.map(preset=> (
              <button key={preset.id} onClick={()=> setEquipment([...preset.equipment])} type="button"
                className="rounded-full border border-line bg-surface2 px-2.5 py-1 text-[11px] font-bold text-ink3 hover:border-ink3 hover:text-ink min-h-11">
                {preset.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {EQUIPMENT.map(eq=> (
              // The whole tile is the hit target: the real checkbox is
              // absolutely positioned over it at opacity 0 (still focusable,
              // still labelled by this <label>), and the visible box is a
              // sibling whose checked/focus state comes from `peer-`.
              // Previously the input was a bare 13x13 box, so a user (and any
              // automation) tapping the checkbox itself had a target an order
              // of magnitude below the app's own 44px standard.
              <label key={eq.id} className={`check-control relative flex items-center gap-2 rounded-xl border p-3 cursor-pointer ${equipment.includes(eq.id) ? 'bg-ink text-bg border-ink' : 'bg-surface border-line'}`}>
                <input type="checkbox" checked={equipment.includes(eq.id)} onChange={()=> toggleEq(eq.id)} />
                <span aria-hidden className="check-mark" />
                <span className="text-sm font-semibold">{eq.label}</span>
              </label>
            ))}
          </div>
          {!equipment.length && <p className="text-xs text-review bg-reviewsoft border border-review/30 rounded-lg px-3 py-2">Pick at least one — bodyweight is always an option.</p>}
          {/* Load rounding lives behind Fine-tune (P2.6): the first-run path
              stays goal → place → kit → level → plan; barbell plates and
              machine increments refine targets but never decide them, and the
              deterministic defaults (20 kg bar, standard plates) are safe. */}
        </div>
      )
    },
    {
      title: 'Level & schedule',
      body: (
        <div className="space-y-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink3">Your level</p>
            <div className="mt-2 flex gap-2">
              {LEVELS.map(l=> (
                <button key={l} onClick={()=> setLevel(l)} className={`flex-1 min-h-11 rounded-lg border text-sm font-bold ${level===l ? 'bg-ink text-bg border-ink' : 'bg-surface border-line'}`}>{l}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink3">Days per week</p>
            <div className="mt-2 flex gap-2">
              {[2,3,4,5].map(n=> (
                <button key={n} onClick={()=> setDays(n)} className={`flex-1 min-h-11 rounded-lg border text-sm font-bold ${days===n ? 'bg-ink text-bg border-ink' : 'bg-surface border-line'}`}>{n}×</button>
              ))}
            </div>
            <p className="text-xs text-ink3 mt-2">Used to rank programs. Your schedule still follows the program you pick in Train.</p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink3">Time per session</p>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {[20,30,45,60].map(n=> (
                <button key={n} onClick={()=> setMinutes(n)} className={`min-h-11 rounded-lg border text-sm font-bold ${minutes===n ? 'bg-ink text-bg border-ink' : 'bg-surface border-line'}`}>{n} min</button>
              ))}
            </div>
            <p className="text-xs text-ink3 mt-2">Shorter caps preserve the highest-value blocks and reduce sets when needed.</p>
          </div>
          <div className="rounded-lg bg-surface2 p-3 text-xs">
            <p className="font-bold">How this affects recommendations</p>
            <ul className="list-disc pl-5 mt-1 text-ink3 space-y-1">
              <li>Exercises needing kit you don’t have are hidden when “Only my kit” is on.</li>
              <li>Programs that need missing kit show a highlighted “Needs…” badge and sit lower in the list.</li>
              <li>Location biases conditioning picks (outdoor → runs/walks, small space → bodyweight circuits).</li>
            </ul>
          </div>
        </div>
      )
    },
    {
      title: 'Fine-tune preferences (optional)',
      body: (
        <div className="space-y-3">
          <p className="text-xs text-ink3">Tell us which movements you like or want to avoid. These choices only influence generated programmes; they never erase logged history.</p>
          {/* First-value (P2.9): set the expectation that saving BUILDS the
              first plan immediately — Today opens on a real workout with its
              provenance line, not an empty state. Only on first run. */}
          {!initial && (
            <p className="text-[11px] text-ink2 bg-surface2 rounded-lg px-3 py-2">
              <span className="font-bold">What happens next:</span> save and Arise builds your first programme from these answers — Today opens on today’s workout with why it was generated.
            </p>
          )}
          {/* Load rounding (moved from the kit step, P2.6): refinement, not a
              first-run decision — shown only for kit that can actually round. */}
          {(equipment.includes('barbell') || equipment.includes('dumbbells') || equipment.includes('machine') || equipment.includes('cable')) && (
            <p className="text-xs font-bold uppercase tracking-wider text-ink3 pt-1">Load rounding</p>
          )}
          {equipment.includes('barbell') && (
            <div className="rounded-lg bg-surface2 p-3 space-y-2">
              <div>
                <p className="text-xs font-bold">Barbell load setup</p>
                <p className="text-[11px] text-ink3">Used to round barbell recommendations to loads you can actually build.</p>
              </div>
              <div className="flex gap-2">
                {[20,15,0].map(weight=> (
                  <button key={weight} onClick={()=> setBarWeightKg(weight)} className={`flex-1 min-h-11 rounded-lg border text-xs font-bold ${barWeightKg===weight ? 'bg-ink text-bg border-ink' : 'bg-surface border-line'}`}>{weight ? `${weightInputValue(weight, unit)} ${unit} bar` : 'No fixed bar'}</button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_PLATE_DENOMINATIONS_KG.map(kg=> (
                  <button key={kg} onClick={()=> togglePlate(kg)} aria-pressed={plateDenominationsKg.includes(kg)} className={`rounded-full border px-2.5 py-1 text-[11px] font-bold min-h-11 ${plateDenominationsKg.includes(kg) ? 'bg-ink text-bg border-ink' : 'bg-surface border-line text-ink3'}`}>{weightInputValue(kg, unit)} {unit}</button>
                ))}
              </div>
            </div>
          )}
          {(equipment.includes('dumbbells') || equipment.includes('machine') || equipment.includes('cable')) && (
            <details className="rounded-lg bg-surface2 p-3">
              <summary className="text-xs font-bold cursor-pointer">Tune load rounding (optional)</summary>
              <p className="text-[11px] text-ink3 mt-1">Only needed if your weights are unusual — targets round to loads you can actually build.</p>
              <div className="space-y-2 mt-2">
          {equipment.includes('dumbbells') && (
            <div className="rounded-lg bg-surface2 p-3 space-y-1.5">
              <label htmlFor="onboarding-dumbbells" className="text-xs font-bold">Your dumbbell weights ({unit})</label>
              <input id="onboarding-dumbbells" value={dumbbellsInput} onChange={e=> setDumbbellsInput(e.target.value)} inputMode="decimal" placeholder={unit === 'lb' ? 'e.g. 10, 20, 30' : 'e.g. 5, 10, 15'}
                className="w-full min-h-11 rounded-lg border border-line bg-surface px-3 text-sm" />
              <p className="text-[11px] text-ink3">Comma-separated pairs. Dumbbell targets get rounded to weights you actually own.</p>
            </div>
          )}
          {(equipment.includes('machine') || equipment.includes('cable')) && (
            <div className="rounded-lg bg-surface2 p-3 space-y-1.5">
              <label htmlFor="onboarding-machine-increment" className="text-xs font-bold">Machine / cable increment ({unit})</label>
              <input id="onboarding-machine-increment" type="number" min="0.25" step="0.5" inputMode="decimal" value={machineIncrementInput} onChange={e=> setMachineIncrementInput(e.target.value)} placeholder={unit === 'lb' ? '5' : '2.5'}
                className="w-full min-h-11 rounded-lg border border-line bg-surface px-3 text-sm" />
              <p className="text-[11px] text-ink3">Enter the smallest stack jump on your machine — targets snap to real pin positions.</p>
              {(()=>{ const w = coarseStackWarning(toKg(machineIncrementInput)); return w ? (
                <p role="status" data-testid="coarse-stack-warning" className="text-[11px] text-review font-semibold">A {weightInputValue(w.incrementKg, unit)} {unit} step is about {w.pct}% of a typical {weightInputValue(w.typicalLoadKg, unit)} {unit} upper-body load, so each progression would be a big jump. Arise will add reps first; add-on micro-plates ({weightInputValue(w.suggestedKg, unit)} {unit} or less) make smoother progress.</p>
              ) : null; })()}
            </div>
          )}
              </div>
            </details>
          )}
          <div className="flex gap-2 text-[11px] text-ink3">
            <span className="rounded-full border border-success/40 bg-success/10 px-2 py-1">Like = prefer when substituting</span>
            <span className="rounded-full border border-review/40 bg-reviewsoft px-2 py-1">Avoid = do not prescribe</span>
          </div>
          <ExercisePreferencePicker
            exercises={preferenceExercises}
            preferredIds={preferredExerciseIds}
            dislikedIds={dislikedExerciseIds}
            onToggle={togglePreference}
          />
          <p className="text-[11px] text-ink3">You can change these choices later by editing onboarding.</p>
        </div>
      )
    },
  ];

  const cur = steps[step];
  const startOver = ()=>{
    clearDraft();
    setStep(0); setGoal(initial?.goal || 'general'); setEquipment(initial?.equipment || ['bodyweight']);
    setLocation(initial?.location || 'home'); setLevel(initial?.level || 'Beginner');
    setDays(initial?.daysPerWeek || 3); setMinutes(initial?.availableMinutes || 45);
    setPreferredExerciseIds(initial?.preferredExerciseIds || []); setDislikedExerciseIds(initial?.dislikedExerciseIds || []);
    setBarWeightKg(initial?.plateConfig?.barWeightKg ?? 20);
    setPlateDenominationsKg(initial?.plateConfig?.platesKg || DEFAULT_PLATE_DENOMINATIONS_KG);
    setDumbbellsInput(Array.isArray(initial?.plateConfig?.dumbbellsKg) ? displayList(initial.plateConfig.dumbbellsKg) : '');
    setMachineIncrementInput(initial?.plateConfig?.machineIncrementKg != null ? weightInputValue(initial.plateConfig.machineIncrementKg, unit) : '');
    setRestored(false);
  };

  return (
    <div ref={rootRef} onKeyDown={trapTab} className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm grid place-items-center p-4" role="dialog" aria-modal="true" aria-label="Onboarding" onClick={(e)=>{ if(e.target===e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className={`w-full max-w-lg rounded-2xl bg-surface border border-line overflow-hidden max-h-[90dvh] flex flex-col ${phase==='tour' ? 'h-[min(90dvh,760px)]' : ''}`}>
      {phase === 'tour' ? (
        <Suspense fallback={<div className="flex-1 grid place-items-center text-xs text-ink3">Loading…</div>}>
          <OnboardingTour
            days={days}
            setDays={setDays}
            unit={unit}
            onUnits={onUnits}
            onDone={()=> setPhase('form')}
            onSkip={()=> setPhase('form')}
            onLoadDemo={onLoadDemo}
          />
        </Suspense>
      ) : (<>
        <div className="px-6 pt-6 pb-3 border-b border-line">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold tracking-tight">{cur.title}</h2>
            <button onClick={onClose} className="w-11 h-11 grid place-items-center rounded-full border border-line bg-surface2" aria-label="Close">✕</button>
          </div>
          <div className="mt-3 flex gap-1.5" aria-hidden>
            {steps.map((_,i)=> <span key={i} className={`h-1.5 flex-1 rounded-full ${i<=step ? 'bg-ink' : 'bg-line'}`} />)}
          </div>
          <p className="text-[11px] text-ink3 mt-2">Step {step+1} of {steps.length}</p>
          {restored && (
            <p className="text-[11px] text-ink3 mt-1" data-testid="onboarding-restored">
              Picked up where you left off.{' '}
              <button onClick={startOver} className="underline font-bold text-ink min-h-11 px-1">Start over</button>
            </p>
          )}
          {step === 0 && onLoadDemo && (
            <p className="text-[11px] text-ink3 mt-1">
              Just looking?{' '}
              <button onClick={onLoadDemo} className="underline font-bold text-ink min-h-11 px-1 inline-flex items-center">Explore with sample data</button> — a
              fully populated demo you can exit any time.
            </p>
          )}
        </div>
        <div className="flex-1 overflow-auto p-6">{cur.body}</div>
        <div className="p-4 border-t border-line bg-surface2 space-y-2">
          {step === steps.length-1 && (
            <button onClick={complete} disabled={saving} className="btn btn-secondary w-full min-h-11 rounded-lg">Skip these — build my programme with sensible defaults</button>
          )}
          <div className="flex gap-2">
            <button disabled={step===0} onClick={()=> setStep(s=> Math.max(0,s-1))} className="btn btn-secondary flex-1 min-h-11 rounded-lg disabled:opacity-40">Back</button>
            {step < steps.length-1 ? (
              <button disabled={step===2 && !equipment.length} onClick={()=> setStep(s=> Math.min(steps.length-1,s+1))} className="btn btn-primary flex-1 min-h-11 rounded-lg disabled:opacity-40">Next</button>
            ) : (
              <button onClick={complete} disabled={saving} aria-busy={saving} className="btn btn-primary flex-1 min-h-11 rounded-lg">Save & continue</button>
            )}
          </div>
        </div>
      </>)}
      </div>
    </div>
  );
}
