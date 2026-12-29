import { Suspense, lazy, useMemo, useState } from 'react';
import { useDialogA11y } from '../lib/a11y.js';
import { useDialogs } from './Dialog.jsx';
import { PROGRAMS, PROGRAM_BY_ID, PROGRAM_TEMPLATES, programHistory as programVersionHistory, availablePrograms, EXERCISE_BY_ID, EXERCISES, plannedVsCompleted, GOALS, LEVELS } from '../lib/data.js';
import { encodeShareCode } from '../lib/shareCodes.js';
import { adaptScheduleForEquipment, programAdherence, userProgramHistory, PAUSE_WEEKS, pauseProgramme, programmePauseState, resumeProgramme } from '../lib/programming.js';
import { trainRecommendation } from '../lib/trainRecommendation.js';
import { whyChoseBullets } from '../lib/trainSurface.js';
import { buildEditorTemplate, moveItem, editorSubstitutionPreview } from '../lib/templateEditor.js';
import { applyEquipmentAdaptation, duplicateCustomTemplate, fallbackProgrammeId, generateProgrammeFromProfile, installSharedTemplate, restoreCustomTemplate, saveCustomTemplate, saveEditsAsTemplate, softDeleteCustomTemplate, startProgramme } from '../services/programmeService.js';
import ProgressionPreview from './ProgressionPreview.jsx';
import RideDaysCard from './RideDaysCard.jsx';
import WeekdayPlanCard from './WeekdayPlanCard.jsx';
import MachineConverter from './MachineConverter.jsx';
const CalendarExportCard = lazy(() => import('./CalendarExportCard.jsx'));
import { programShelf } from '../lib/programShelf.js';

// Evaluator time-to-first-value: the recommendation hero is where a new user
// (and every Train-first visitor) lands with NO programme running. The
// on-device coach mounts right under the pick — "why this programme?" gets a
// real answer from the scorer's own stored reasons instead of a marketing
// glance. Lazy: the coaching graph must never ride the Train chunk.
const CoachPanel = lazy(() => import('./CoachPanel.jsx'));
// My Programme editor: its own chunk, fetched only when "Edit programme" is
// tapped, so neither boot nor the Train chunk grows.
const ProgrammeEditor = lazy(() => import('./ProgrammeEditor.jsx'));
const BlockPlan = lazy(() => import('./BlockPlan.jsx'));
import { asUnit } from '../lib/units.ts';

const EMPTY_DAY = { title: '', exercises: [{ exerciseId: '', sets: 3, reps: '8–12', restSec: 90 }] };

// Week number of the first session still due (or the last week when all are
// done) — the "Week 3 of 6" readout on the current-programme card.
function currentWeek(adherence){
  const rows = adherence?.sessions || [];
  const due = rows.find(row=> !row.completed);
  const week = due ? due.session.week : rows[rows.length - 1]?.session?.week;
  return Number(week) || 1;
}

export default function TrainView({ store, setStore, onStartSession, availableEquipment }){
  const unit = asUnit(store.preferences?.units);
  const [programId,setProgramId]=useState(store.activeSchedule?.programId || PROGRAMS[0].id);
  const [builderOpen,setBuilderOpen]=useState(false);
  const [editorOpen,setEditorOpen]=useState(false);
  const [planOpen,setPlanOpen]=useState(false);
  const dialogs = useDialogs();
  // Modal focus capture/trap/restore for the template builder.
  const builderA11y = useDialogA11y({ active: builderOpen, onClose: ()=> setBuilderOpen(false) });
  const [editingId,setEditingId]=useState(null);
  const [form,setForm]=useState({ name:'', description:'', level:'Beginner', goal:'general', days:[{ ...EMPTY_DAY }] });
  const customTemplates = useMemo(
    ()=> (store.customTemplates || []).filter((t) => !t.deletedAt),
    [store.customTemplates]
  );
  const lastDeleted = (store.customTemplates || []).filter((t) => t.deletedAt)
    .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)))[0] || null;
  const allPrograms = useMemo(()=> [
    ...PROGRAMS,
    ...customTemplates.map(t => ({ ...t.program, id: t.id, isCustom: true })),
  ], [customTemplates]);
  const programMeta = (pid)=> allPrograms.find(p => p.id === pid) || null;
  const availIds = useMemo(()=> new Set(availablePrograms(availableEquipment).map(p=>p.id)), [availableEquipment]);
  const program = programMeta(programId) || PROGRAMS[0];
  const active = store.activeSchedule;
  const pvc = useMemo(()=> active ? plannedVsCompleted(active, store.history||[]) : [], [active, store.history]);
  const adaptation = useMemo(()=> active ? adaptScheduleForEquipment(active, availableEquipment, store.history || []) : null, [active, availableEquipment, store.history]);
  const adherence = useMemo(()=> active ? programAdherence(active, store.history || []) : null, [active, store.history]);
  const userHistory = useMemo(()=> userProgramHistory(store.programHistory || [], active, store.history || []), [store.programHistory, active, store.history]);

  // ── Recommendation-first hero ─────────────────────────────────────────
  // The same deterministic engine the old "Generate from profile" button used
  // (recommendTemplate via trainRecommendation), surfaced as the primary
  // experience. Starting it runs the exact same generateProgramme path.
  const recommendation = useMemo(
    ()=> trainRecommendation({ onboarding: store.onboarding, customTemplates: store.customTemplates || [], history: store.history || [] }),
    [store.onboarding, store.customTemplates, store.history]
  );
  // First-run shelf: ≤5 kit-surviving templates (the hero's pick first, then
  // the next best), each with its swaps visible BEFORE start. The shelf is
  // built by the scheduler's own substitution engine, so a card's swap list is
  // exactly what Start will apply — and an empty kit is never offered a
  // barbell programme.
  const shelf = useMemo(
    ()=> programShelf({ onboarding: store.onboarding, customTemplates: store.customTemplates || [], history: store.history || [], availableEquipment }),
    [store.onboarding, store.customTemplates, store.history, availableEquipment]
  );
  const shelfAlternates = useMemo(()=> {
    if(!shelf) return [];
    const heroId = recommendation?.programId || recommendation?.template?.programId || null;
    const rest = shelf.items.filter(item=> item.programId !== heroId);
    // Hero occupies one shelf slot: alternates cap the offer at 5 total.
    return (recommendation ? rest.slice(0, 4) : rest.slice(0, 5));
  }, [shelf, recommendation]);
  // Secondary management surfaces start collapsed: the screen answers
  // "what should I train?" first, programme management second.
  const [browseOpen, setBrowseOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [pauseMsg, setPauseMsg] = useState('');
  const pauseState = programmePauseState(active);
  const pauseFor = (weeks)=>{
    setStore(prev=> ({ ...prev, activeSchedule: pauseProgramme(prev.activeSchedule, { weeks }).schedule }));
    setPauseMsg(`Programme paused for ${weeks} week${weeks === 1 ? '' : 's'} — nothing counts as missed while you're away.`);
  };
  const resumeNow = ()=>{
    setStore(prev=> ({ ...prev, activeSchedule: resumeProgramme(prev.activeSchedule, prev.history || []).schedule }));
    setPauseMsg('Welcome back — your programme continues from where you left off.');
  };

  // Switching programme replaces activeSchedule, and the My Programme edits
  // live on it. Edits are per-programme by design, so say so before they go.
  const customisedDays = Object.keys(store.activeSchedule?.programmeEdits?.days || {}).length;
  // Returns the store to switch FROM (with the edits saved as a template when
  // the lifter chose to keep them), or null when they backed out.
  const confirmDropEdits = async ()=>{
    if(!customisedDays) return store;
    const keep = await dialogs.confirm({
      title:'Keep your programme edits?',
      description:`You have edited ${customisedDays} day${customisedDays === 1 ? '' : 's'} of your current programme. Save them as a template in My templates so a later block can start from them?`,
      confirmLabel:'Save as my template',
      cancelLabel:'Not now',
    });
    let base = store;
    if(keep){
      try{
        base = saveEditsAsTemplate({ store, name: `${PROGRAM_BY_ID[store.activeSchedule?.programId]?.name || 'My programme'} (my edits)`.slice(0, 60) }).store;
      }catch{ base = store; }
    }
    const ok = await dialogs.confirm({
      title:'Replace your customised programme?',
      description:`Starting a different programme clears the edits on the current one${keep ? ' (your template copy is kept)' : ''}. Your logged sessions and progression history are kept.`,
      confirmLabel:'Replace programme',
      destructive:true,
    });
    if(!ok){ if(base !== store) setStore(base); return null; }
    return base;
  };
  const clearSchedule = async ()=>{
    const base = await confirmDropEdits();
    if(!base) return;
    setStore({...base, activeSchedule:null});
  };

  const startRecommendation = async ()=>{
    const base = await confirmDropEdits();
    if(!base) return;
    const result = generateProgrammeFromProfile(base);
    if(!result.programId){ if(base !== store) setStore(base); return; }
    setProgramId(result.programId);
    setStore(result.store);
  };

  const start = async ()=>{
    const base = await confirmDropEdits();
    if(!base) return;
    const result = startProgramme({ store: base, programId, availableEquipment });
    setStore(result.started ? result.store : base);
  };
  // Shelf start: same path as the browse selection, with the selection state
  // following the tap so Browse opens on the same programme.
  const startShelfItem = async (shelfProgramId)=>{
    const base = await confirmDropEdits();
    if(!base) return;
    setProgramId(shelfProgramId);
    const result = startProgramme({ store: base, programId: shelfProgramId, availableEquipment });
    setStore(result.started ? result.store : base);
  };

  // ── Custom template builder helpers ──────────────────────────────────
  const openBuilder = (tplToEdit = null)=>{
    if(tplToEdit){
      const p = tplToEdit.program;
      setForm({
        name: tplToEdit.name, description: tplToEdit.description || '',
        level: tplToEdit.level || 'Beginner', goal: tplToEdit.goal || 'general',
        days: (p.weeks?.[0]?.workouts || [EMPTY_DAY]).map(w => ({
          title: w.title,
          exercises: (w.blocks || []).map(b => ({ exerciseId: b.exerciseId, sets: b.sets, reps: b.reps, restSec: Number(b.restSec) || 90 })),
        })),
      });
      setEditingId(tplToEdit.id);
    }else{
      setForm({ name:'', description:'', level:'Beginner', goal:'general', days:[{ ...EMPTY_DAY }] });
      setEditingId(null);
    }
    setBuilderOpen(true);
  };
  const setDay = (di, patch)=> setForm(f => ({ ...f, days: f.days.map((d,i)=> i===di ? { ...d, ...patch } : d) }));
  const addDay = ()=> setForm(f => ({ ...f, days: [...f.days, { ...EMPTY_DAY }] }));
  const removeDay = (di)=> setForm(f => ({ ...f, days: f.days.length > 1 ? f.days.filter((_,i)=> i!==di) : f.days }));
  const setExercise = (di, ei, patch)=> setForm(f => ({ ...f, days: f.days.map((d,i)=> i!==di ? d : {
    ...d, exercises: d.exercises.map((e,j)=> j===ei ? { ...e, ...patch } : e),
  })}));
  const addExerciseRow = (di)=> setForm(f => ({ ...f, days: f.days.map((d,i)=> i!==di ? d : { ...d, exercises: [...d.exercises, { exerciseId:'', sets:3, reps:'8–12', restSec:90 }] }) }));
  const removeExerciseRow = (di, ei)=> setForm(f => ({ ...f, days: f.days.map((d,i)=> i!==di ? d : { ...d, exercises: d.exercises.filter((_,j)=> j!==ei) }) }));
  const moveDay = (di, dir)=> setForm(f => ({ ...f, days: moveItem(f.days, di, di + dir) }));
  const moveExercise = (di, ei, dir)=> setForm(f => ({ ...f, days: f.days.map((d,i)=> i!==di ? d : { ...d, exercises: moveItem(d.exercises, ei, ei + dir) }) }));

  const saveBuilder = ()=>{
    try{
      const result = saveCustomTemplate({ store, form, editingId });
      setStore(result.store);
      setBuilderOpen(false);
      setProgramId(result.template.id);
    }catch(err){
      void dialogs.confirm({
        title:'Could not save template',
        description: String(err?.message || err),
        confirmLabel:'OK',
        cancelLabel:'Close',
      });
    }
  };
  // Deletion is soft: the row stays recoverable (undo below), analytics and
  // the UI filter on deletedAt, and a tombstone records the deletion so a
  // future sync can propagate it instead of resurrecting the template.
  const deleteCustom = async (id)=>{
    if(!(store.customTemplates || []).some(t=> t.id === id)) return;
    const ok = await dialogs.confirm({
      title:'Delete this template?',
      description:'Schedules already started from it are not affected. You can undo right after.',
      confirmLabel:'Delete template',
      cancelLabel:'Keep template',
      destructive:true,
    });
    if(!ok) return;
    setStore(softDeleteCustomTemplate(store, id));
    if(programId === id) setProgramId(fallbackProgrammeId());
  };
  // Duplicate: a fresh version-1 copy under a new id (save-as). The original
  // keeps its own history; the copy is owned going forward by the editor.
  const duplicateTemplate = (tpl)=>{
    const result = duplicateCustomTemplate(store, tpl);
    if(!result.copy) return;
    setStore(result.store);
    setProgramId(result.copy.id);
    setShareMsg(`Duplicated “${result.copy.name}” — edit it or start it now.`);
    setTimeout(()=> setShareMsg(null), 5000);
  };
  const undoDelete = (id)=>{
    setStore(restoreCustomTemplate(store, id));
  };

  // Program sharing: a custom template becomes a copy-paste code (URI-safe,
  // checksummed) the recipient installs from Train — no file, no server.
  const [shareMsg,setShareMsg]=useState(null);
  const [importOpen,setImportOpen]=useState(false);
  const [importCode,setImportCode]=useState('');
  const shareTemplate = (t)=>{
    try{
      const code = encodeShareCode(t);
      navigator.clipboard?.writeText(code).then(
        ()=> setShareMsg(`Share code for “${t.name}” copied — paste it to a friend.`),
        ()=> setShareMsg(code.slice(0, 60) + '…')
      );
    }catch(e){ setShareMsg(e.message || 'Could not build a share code for this template.'); }
    setTimeout(()=> setShareMsg(null), 5000);
  };
  const installShared = ()=>{
    try{
      const result = installSharedTemplate(store, importCode);
      setStore(result.store);
      setProgramId(result.template.id);
      setImportCode(''); setImportOpen(false);
      setShareMsg(`Installed “${result.template.name}” — it is selected now.`);
    }catch(e){ setShareMsg(e.message || 'That code could not be read.'); }
    setTimeout(()=> setShareMsg(null), 5000);
  };

  const applyEquipmentChanges = ()=>{
    if(adaptation?.changed) setStore(applyEquipmentAdaptation(store, adaptation));
  };

  const generateFromProfile = async ()=>{
    const base = await confirmDropEdits();
    if(!base) return;
    const result = generateProgrammeFromProfile(base);
    if(!result.programId){ if(base !== store) setStore(base); return; }
    setProgramId(result.programId);
    setStore(result.store);
  };

  return (
    <div className="px-4 py-5 space-y-3">
      {dialogs.node}
      <div>
        <h2 className="text-lg font-extrabold tracking-tight">Train</h2>
      </div>

      {/* Equipment-change notice sits first: it is the one thing on this tab
          that needs a decision before the next session (was buried below the
          templates section, 2026-12-28 UI pass). */}
      {active && adaptation?.changed && (
        <div className="rounded-xl border border-review/30 bg-reviewsoft px-3 py-3 space-y-2">
          <p className="text-xs font-bold text-review">Equipment change detected</p>
          <p className="text-xs text-ink2">{adaptation.reason} Your history stays attached to the original exercises.</p>
          <ul className="text-[11px] text-ink2 space-y-1">
            {[...new Set(adaptation.substitutions.map(swap=> `${EXERCISE_BY_ID[swap.from]?.name || swap.from} → ${EXERCISE_BY_ID[swap.to]?.name || swap.to}`))].slice(0, 4).map(line=> <li key={line}>{line}</li>)}
          </ul>
          <button onClick={applyEquipmentChanges} className="btn btn-primary min-h-11 rounded-lg px-3 text-xs">Apply kit changes to schedule</button>
        </div>
      )}

      {/* ── Active programme first: never encourage replacing it ── */}
      {active && (
        <section className="rounded-2xl border border-line bg-surface p-3 sm:p-4 space-y-3" aria-label="Current programme">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Current programme</p>
              <h3 className="text-xl font-black tracking-tight break-words">{programMeta(active.programId)?.name || active.programId}</h3>
              <p className="text-xs text-ink3">
                Week {adherence?.sessions ? currentWeek(adherence) : '?'} of {programMeta(active.programId)?.mesocycle?.weeks || '?'} · {adherence?.completed || 0}/{active.sessions.length} sessions
              </p>
            </div>
            {customisedDays > 0 && <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-full border border-success/30 text-success" data-testid="programme-customised-badge">Customised</span>}
            <span className="shrink-0 text-xs font-bold text-ink2 tabular-nums">{adherence?.rate != null ? `${Math.round(adherence.rate * 100)}%` : 'active'}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={()=> setEditorOpen(true)} className="btn btn-primary min-h-11 rounded-lg text-sm px-2" aria-haspopup="dialog">
              Edit programme{customisedDays ? ` · ${customisedDays} day${customisedDays === 1 ? '' : 's'} customised` : ''}
            </button>
            <button onClick={()=> setPlanOpen(true)} className="btn btn-secondary min-h-11 rounded-lg text-sm px-2" aria-haspopup="dialog">Block plan</button>
          </div>
          {pauseState.paused ? (
            <div className="rounded-lg border border-line bg-surface2 px-3 py-2 space-y-2" data-testid="programme-paused-train">
              <p className="text-xs font-bold">Paused until {pauseState.pausedUntilISO}</p>
              <p className="text-[11px] text-ink2 leading-snug">No sessions count as missed while you&rsquo;re away. Quick workouts in Today still count.</p>
              <button onClick={resumeNow} className="btn btn-secondary w-full min-h-11 rounded-lg text-xs">Resume now</button>
            </div>
          ) : (
            <details className="rounded-lg border border-line bg-surface2 px-3">
              <summary className="text-xs font-bold cursor-pointer">Take a break</summary>
              <div className="pb-3 space-y-2">
                <p className="text-[11px] text-ink3 leading-snug">Pause the programme for a few weeks — sessions keep their order and nothing counts as missed. Resuming folds anything overdue forward.</p>
                <div className="flex flex-wrap gap-1.5">
                  {PAUSE_WEEKS.map(w=> (
                    <button key={w} onClick={()=> pauseFor(w)} data-testid={`pause-${w}w`} className="btn btn-secondary min-h-11 min-w-11 rounded-lg px-3 text-xs">{w} week{w === 1 ? '' : 's'}</button>
                  ))}
                </div>
              </div>
            </details>
          )}
          {pauseMsg && <p role="status" className="text-[11px] text-ink2 leading-snug">{pauseMsg}</p>}
          {planOpen && (
            <Suspense fallback={<p className="text-xs text-ink3" role="status">Opening…</p>}>
              <BlockPlan store={store} setStore={setStore} onClose={()=> setPlanOpen(false)} />
            </Suspense>
          )}
          {editorOpen && (
            <Suspense fallback={<p className="text-xs text-ink3" role="status">Opening editor…</p>}>
              <ProgrammeEditor store={store} setStore={setStore} availableEquipment={availableEquipment} onClose={()=> setEditorOpen(false)} />
            </Suspense>
          )}
          <details className="rounded-lg border border-line bg-surface2 px-3">
            <summary className="text-xs font-bold cursor-pointer">View programme</summary>
            <div className="pb-3">
            <p className="text-[11px] text-ink3 mt-1.5">Start: {active.startDateISO} • {active.sessions.length} sessions • {adherence?.missed || 0} missed</p>
            <ul className="mt-2 space-y-1.5 max-h-60 overflow-auto pr-1">
              {pvc.map(({ session, completed, delta, actual })=> (
                <li key={session.id} className="flex items-center gap-2 text-sm rounded-lg px-3 py-2 bg-surface">
                  <span className="text-xs font-mono tabular-nums text-ink3 w-24 shrink-0">{session.dateISO}</span>
                  <span className="min-w-0 font-medium break-words">{session.title}</span>
                  <span className={`ml-auto text-[11px] font-bold px-2 py-1 rounded-full border ${completed ? 'bg-success text-bg border-success' : 'bg-surface border-line text-ink3'}`}>{completed?'done':'planned'}</span>
                  {completed && delta && <span className="text-[11px] text-ink3">{delta.sets>=0?'+':''}{delta.sets} sets{delta.volumeKg!=null ? ` • ${delta.volumeKg>=0?'+':''}${delta.volumeKg}kg vs plan` : ''}</span>}
                  {!completed && <button onClick={()=> onStartSession(session)} className="text-xs font-bold text-ink underline min-h-11 px-3 inline-flex items-center">Start</button>}
                </li>
              ))}
            </ul>
            </div>
          </details>
          <RideDaysCard store={store} setStore={setStore} />
          <WeekdayPlanCard store={store} setStore={setStore} />
          <Suspense fallback={null}><CalendarExportCard store={store} setStore={setStore} /></Suspense>
          <ProgressionPreview
            program={programMeta(active.programId)}
            history={store.history || []}
            plateConfig={store.onboarding?.plateConfig || null}
            unit={unit}
          />
          <button onClick={clearSchedule} className="btn btn-secondary w-full min-h-11 rounded-lg text-xs">Clear schedule</button>
        </section>
      )}

      <MachineConverter store={store} setStore={setStore} unit={unit} />

      {/* ── The recommendation: the primary experience ── */}
      {recommendation && !active && (
        <section className="rounded-2xl border border-line bg-surface p-3 sm:p-4 space-y-3" aria-label="Recommended for you">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Recommended for you</p>
          <div>
            <h3 className="text-2xl font-black tracking-tight">{recommendation.name}</h3>
            <p className="text-xs font-semibold text-ink2 tabular-nums">
              {recommendation.estimatedMinutes != null ? `≈${recommendation.estimatedMinutes} min` : ''}{recommendation.cappedByPreference ? ` (fits your ${recommendation.preferredLengthLabel} preference)` : ''}{recommendation.estimatedMinutes != null ? ' · ' : ''}{recommendation.daysPerWeek ? `${recommendation.daysPerWeek} days/week` : 'Flexible days'}
            </p>
            <p className="text-xs text-ink3">Built around your equipment and goal</p>
          </div>
          {(recommendation.substitutionCount > 0 || recommendation.warningCount > 0) && (
            <p className="text-[11px] text-ink3">
              {recommendation.substitutionCount > 0 ? `${recommendation.substitutionCount} swap${recommendation.substitutionCount === 1 ? '' : 's'} for your kit` : ''}
              {recommendation.substitutionCount > 0 && recommendation.warningCount > 0 ? ' · ' : ''}
              {recommendation.warningCount > 0 ? `${recommendation.warningCount} constraint${recommendation.warningCount === 1 ? '' : 's'} to review` : ''}
              {' '}— previewed from the real schedule.
            </p>
          )}
          <div>
            <p className="text-xs font-bold">Why Arise chose it</p>
            <ul className="mt-1 space-y-1">
              {whyChoseBullets(recommendation, store.history?.length || 0).map((bullet, i)=> <li key={`why-${i}`} className="text-[11px] text-ink3">• {bullet}</li>)}
            </ul>
          </div>
          <div className="space-y-1.5">
            <button onClick={startRecommendation} className="btn btn-primary w-full min-h-14 rounded-lg text-base font-extrabold uppercase tracking-wide">Start programme</button>
            <Suspense fallback={null}>
              <CoachPanel
                store={store}
                programmeWhy={recommendation?.reasons?.length
                  ? { programId: recommendation.programId, name: recommendation.name || null, reasons: recommendation.reasons }
                  : null}
              />
            </Suspense>
            <details className="rounded-lg border border-line bg-surface2 px-3">
              <summary className="text-xs font-bold cursor-pointer">Why this programme?</summary>
              <div className="pb-3">
              <p className="text-[11px] font-bold text-ink mt-2">Used to choose this programme</p>
              <ul className="mt-1 space-y-1">
                {recommendation.selectionInputs.map(f=> (
                  <li key={f.id} className="text-[11px] text-ink3 flex gap-2">
                    <span className="font-bold text-ink shrink-0">{f.label}:</span>
                    <span className="min-w-0">{f.value}</span>
                  </li>
                ))}
              </ul>
              <ul className="mt-1.5 space-y-1">
                {recommendation.reasons.map((reason, i)=> <li key={`reason-${i}`} className="text-[11px] text-ink3">• {reason}</li>)}
              </ul>
              {recommendation.adaptationInputs.length > 0 && (
                <>
                  <p className="text-[11px] font-bold text-ink mt-3 border-t border-line/60 pt-2">Used when building your sessions — not when choosing</p>
                  <ul className="mt-1 space-y-1">
                    {recommendation.adaptationInputs.map(f=> (
                      <li key={f.id} className="text-[11px] text-ink3 flex gap-2">
                        <span className="font-bold text-ink shrink-0">{f.label}:</span>
                        <span className="min-w-0">{f.value}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              </div>
            </details>
          </div>
        </section>
      )}

      {/* ── The rest of the shelf: ≤5 offers total, swaps visible first ── */}
      {!active && shelfAlternates.length > 0 && (
        <section className="space-y-2" aria-label="More programmes that fit">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Other good fits</p>
          {shelfAlternates.map(item=> (
            <div key={item.templateId} className="rounded-xl border border-line bg-surface p-3 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold">
                    {item.name}
                    {item.isCustom && <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-surface2 border border-line text-ink3 align-middle">your template</span>}
                  </p>
                  <p className="text-[11px] text-ink3 tabular-nums">
                    {item.level} • {item.daysPerWeek ? `${item.daysPerWeek}×/week` : 'flexible days'}{item.estimatedMinutes != null ? ` • ≈${item.estimatedMinutes} min` : ''}{item.weeks ? ` • ${item.weeks}-week cycle` : ''}
                  </p>
                </div>
                <button onClick={()=> startShelfItem(item.programId)} className="btn btn-primary shrink-0 min-h-11 rounded-lg px-3 text-xs font-bold">Start</button>
              </div>
              {item.reasons[0] && <p className="text-[11px] text-ink3">{item.reasons[0]}</p>}
              {/* Swaps are visible BEFORE start — the same list scheduling will
                  apply, from the same engine. Nothing is decided invisibly. */}
              {item.swapCount > 0 && (
                <details className="rounded-lg bg-surface2 px-3 py-2">
                  <summary className="text-[11px] font-bold cursor-pointer">{item.swapCount} swap{item.swapCount === 1 ? '' : 's'} for your kit — see them before you start</summary>
                  <ul className="mt-1.5 space-y-1">
                    {item.swaps.slice(0, 6).map((swap, i)=> (
                      <li key={`${swap.from}-${i}`} className="text-[11px] text-ink2">
                        {EXERCISE_BY_ID[swap.from]?.name || swap.from} → {EXERCISE_BY_ID[swap.to]?.name || swap.to}
                        {swap.reason ? <span className="text-ink3"> — {swap.reason}</span> : null}
                      </li>
                    ))}
                    {item.swapCount > 6 && <li className="text-[11px] text-ink3">…{item.swapCount - 6} more at schedule time</li>}
                  </ul>
                </details>
              )}
            </div>
          ))}
        </section>
      )}

      {/* ── Secondary management, collapsed by default ── */}
      <nav aria-label="Programme management" className="space-y-2">
        {!browseOpen ? (
          <button onClick={()=> setBrowseOpen(true)} aria-expanded={browseOpen} className="btn btn-secondary w-full min-h-11 rounded-lg text-sm">Browse programmes</button>
        ) : (
          <div className="rounded-xl border border-line bg-surface p-3 space-y-3">
            <div className="flex items-center gap-2">
              <p className="text-xs font-bold">Browse programmes</p>
              <button onClick={()=> setBrowseOpen(false)} aria-label="Collapse browse programmes" className="ml-auto w-11 h-11 grid place-items-center rounded-lg border border-line text-ink3" aria-expanded="true">▴</button>
            </div>
            <div className="grid gap-2">
              {allPrograms.map(p=>{
                const ok = p.isCustom ? true : availIds.has(p.id);
                const isActive = active?.programId===p.id;
                return (
                  <button key={p.id} onClick={()=> { setProgramId(p.id); setTemplatesOpen(false); }}
                    className={`text-left rounded-xl border p-3 transition-colors ${programId===p.id ? 'bg-surface2 border-ink ring-1 ring-ink' : 'bg-surface border-line hover:border-ink3'} ${!ok ? 'opacity-90' : ''}`}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold px-2 py-1 rounded-full border bg-surface border-line text-ink3">{p.level} • {p.daysPerWeek}×/week</span>
                      {programId===p.id && <span className="text-xs font-bold px-2 py-1 rounded-full bg-ink text-bg">✓ Selected</span>}
                      {isActive && <span className="text-xs font-bold px-2 py-1 rounded-full bg-success text-bg">Active</span>}
                      {!ok && <span className="text-[11px] font-semibold text-review bg-reviewsoft border border-review/30 rounded-full px-2 py-1">Needs: {p.equipment.join(', ')}</span>}
                      {p.mesocycle && <span className="text-[11px] text-ink3">• {p.mesocycle.weeks}w • {p.mesocycle.progression}</span>}
                    </span>
                    <span className="block mt-2 font-bold text-ink">{p.name} <span className="text-xs font-semibold">v{p.version||1}</span></span>
                    <span className="block text-xs text-ink3">{p.tagline}</span>
                  </button>
                );
              })}
            </div>
            {!availIds.has(programId) && (
              <p className="text-xs bg-reviewsoft border border-review/30 text-ink2 rounded-lg px-3 py-2">This program needs kit you didn’t select in onboarding. You can still start it — exercises show substitutions — but recommendations in Today will bias toward what you actually have. Update kit in More → Onboarding.</p>
            )}
            <div className="flex gap-2">
              {store.onboarding && <button onClick={generateFromProfile} className="btn btn-secondary flex-1 min-h-11 rounded-lg">Generate from profile</button>}
              <button onClick={start} className="btn btn-primary flex-1 min-h-11 rounded-lg">{active?.programId===programId ? 'Restart schedule from today' : 'Schedule this program'}</button>
            </div>
            {program && program.mesocycle && (
              <p className="text-xs text-ink3">Mesocycle: {program.mesocycle.weeks} weeks • progression {program.mesocycle.progression} {program.mesocycle.deloadWeek?`• deload week ${program.mesocycle.deloadWeek}`:''}</p>
            )}
            {program && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold">Preview — {program.name} <span className="text-xs text-ink3">v{program.version||1}</span></h3>
                <details className="text-xs rounded-lg bg-surface2 px-3 py-2">
                  <summary className="font-semibold cursor-pointer">Version history</summary>
                  <ul className="mt-2 space-y-1">
                    {programVersionHistory(program.id).map(h=> <li key={h.version}><span className="font-bold">v{h.version}</span> {h.date} — {h.changes}</li>)}
                  </ul>
                </details>
                {program.weeks.map(wk=> (
                  <div key={wk.week} className="rounded-xl border border-line bg-surface overflow-hidden">
                    <div className="px-4 py-2 bg-surface2 border-b border-line flex items-center justify-between">
                      <span className="text-xs font-bold">Week {wk.week}</span>
                      <span className="text-[11px] text-ink3">{wk.workouts.length} sessions</span>
                    </div>
                    <div className="divide-y divide-line">
                      {wk.workouts.map(w=> (
                        <div key={w.day} className="px-4 py-3">
                          <p className="text-sm font-bold">Day {w.day} — {w.title}</p>
                          <ul className="mt-2 space-y-1.5">
                            {w.blocks.map((b,i)=>{
                              const ex = EXERCISE_BY_ID[b.exerciseId];
                              return <li key={i} className="flex gap-2 text-sm"><span className="text-ink3 tabular-nums w-14 shrink-0">{b.sets}× {b.reps}</span><span className="font-medium">{ex?.name || b.exerciseId}</span><span className="ml-auto text-xs text-ink3 hidden sm:inline">{b.restSec ? `${b.restSec}s rest` : ''} {b.loadHint?`• ${b.loadHint}`:''}</span></li>;
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!templatesOpen ? (
          <button onClick={()=> setTemplatesOpen(true)} aria-expanded={templatesOpen} className="btn btn-secondary w-full min-h-11 rounded-lg text-sm">Build my own &amp; my templates</button>
        ) : (
          <div className="rounded-lg bg-surface2 px-3 py-2 space-y-2">
            <div className="flex items-center gap-2">
              <p className="text-xs font-bold">My templates</p>
              <button onClick={()=> openBuilder()} className="ml-auto text-[11px] font-bold px-2.5 py-1.5 rounded-full bg-ink text-bg min-h-11">+ New template</button>
              <button onClick={()=> setTemplatesOpen(false)} aria-label="Collapse my templates" className="w-11 h-11 grid place-items-center rounded-lg border border-line text-ink3">▴</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PROGRAM_TEMPLATES.map(t=> (
                <button key={t.id} onClick={()=> setProgramId(t.programId)} className={`text-xs font-semibold px-2.5 py-1.5 min-h-11 rounded-full border ${programId===t.programId?'bg-ink text-bg border-ink':'bg-surface border-line'}`}>{t.name}</button>
              ))}
              {customTemplates.map(t => (
                <span key={t.id} className="inline-flex items-center gap-1">
                  <button onClick={()=> setProgramId(t.id)} className={`text-xs font-semibold px-2.5 py-1.5 min-h-11 rounded-full border ${programId===t.id?'bg-ink text-bg border-ink':'bg-surface border-line'}`}>{t.name} ★</button>
                  <button onClick={()=> openBuilder(t)} aria-label={`Edit ${t.name}`} className="text-[10px] text-ink3 underline min-h-11 px-3 inline-flex items-center">edit</button>
                  <button onClick={()=> duplicateTemplate(t)} aria-label={`Duplicate ${t.name}`} className="text-[10px] text-ink3 underline min-h-11 px-3 inline-flex items-center">copy</button>
                  <button onClick={()=> shareTemplate(t)} aria-label={`Share ${t.name}`} className="text-[10px] text-ink3 underline min-h-11 px-3 inline-flex items-center">share</button>
                  <button onClick={()=> deleteCustom(t.id)} aria-label={`Delete ${t.name}`} className="text-[10px] text-danger underline min-h-11 px-3 inline-flex items-center">del</button>
                </span>
              ))}
            </div>
            <p className="text-[11px] text-ink3">{PROGRAM_TEMPLATES.find(t=> t.programId===programId)?.description || customTemplates.find(t=> t.id===programId)?.description || ''}</p>
            {shareMsg && <p role="status" className="text-[11px] text-ink2 mt-1">{shareMsg}</p>}
            <div>
              {!importOpen ? (
                <button onClick={()=> setImportOpen(true)} className="text-[11px] text-ink3 underline min-h-11">Import programme — have a share code?</button>
              ) : (
                <div className="flex gap-1.5 items-center">
                  <input value={importCode} onChange={e=> setImportCode(e.target.value)} placeholder="ARISE1.…"
                    aria-label="Program share code" className="flex-1 min-w-0 min-h-11 rounded-lg border border-line bg-surface px-2.5 text-xs font-mono" />
                  <button onClick={installShared} disabled={!importCode.trim()} className="btn btn-primary min-h-11 rounded-lg px-3 text-xs disabled:opacity-40">Install</button>
                  <button onClick={()=> { setImportOpen(false); setImportCode(''); }} className="text-[11px] text-ink3 underline min-h-11 px-3 inline-flex items-center">Cancel</button>
                </div>
              )}
            </div>
            {lastDeleted && (
              <p className="text-[11px] text-ink3">
                Deleted “{lastDeleted.program?.name || lastDeleted.id}” — <button onClick={()=> undoDelete(lastDeleted.id)} className="underline font-semibold">Undo</button>
              </p>
            )}
            <p className="text-[11px] text-ink3">Templates live on this device, ride along in backups, and scheduling keeps kit-honest swaps.</p>
          </div>
        )}
      </nav>

      {active?.generationReasons?.length > 0 && (
        <details className="rounded-lg bg-surface2 px-3 py-3">
          <summary className="cursor-pointer text-xs font-bold">Why this programme was generated</summary>
          <ul className="mt-2 list-disc pl-5 text-[11px] text-ink3 space-y-1">
            {active.generationReasons.map((reason, index)=> <li key={`reason-${index}`}>{reason}</li>)}
          </ul>
          {!!active.substitutions?.length && (
            <div className="mt-3">
              <p className="text-[11px] font-bold">Recorded substitutions</p>
              <ul className="mt-1 space-y-1 text-[11px] text-ink3">
                {active.substitutions.slice(0, 6).map((swap, index)=> (
                  <li key={`${swap.sessionId}-${swap.from}-${index}`}>{EXERCISE_BY_ID[swap.from]?.name || swap.from} → {EXERCISE_BY_ID[swap.to]?.name || swap.to}</li>
                ))}
              </ul>
              {active.substitutions.length > 6 && <p className="mt-1 text-[11px] text-ink3">…and {active.substitutions.length - 6} more in the schedule record.</p>}
            </div>
          )}
          {!!active.generationWarnings?.length && (
            <div className="mt-3 rounded-lg border border-review/30 bg-reviewsoft px-2.5 py-2 text-[11px] text-ink2">
              <p className="font-bold text-review">Needs review</p>
              <ul className="mt-1 list-disc pl-4 space-y-1">{active.generationWarnings.map((warning, index)=> <li key={`${warning.sessionId}-${index}`}>{warning.reason}</li>)}</ul>
            </div>
          )}
        </details>
      )}

      {builderOpen && (
        <div ref={builderA11y.rootRef} onKeyDown={builderA11y.trapTab} className="fixed inset-0 z-40 bg-black/40 p-4 overflow-auto" role="dialog" aria-modal="true" aria-label="Template builder">
          <div className="max-w-xl mx-auto my-6 rounded-2xl bg-surface border border-line p-3 space-y-3">
            <div className="flex items-center gap-2">
              <p className="text-base font-bold">{editingId ? 'Edit template' : 'New template'}</p>
              <button ref={builderA11y.closeRef} onClick={()=> setBuilderOpen(false)} aria-label="Close builder" className="ml-auto w-11 h-11 grid place-items-center rounded-full border border-line">✕</button>
            </div>
            <label className="block">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink3">Name</span>
              <input value={form.name} onChange={e=> setForm(f=> ({...f, name:e.target.value}))} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm" placeholder="My push-pull split" />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink3">Description (optional)</span>
              <input value={form.description} onChange={e=> setForm(f=> ({...f, description:e.target.value}))} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm" placeholder="What is this plan for?" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] font-semibold text-ink3">Level</span>
                <select value={form.level} onChange={e=> setForm(f=> ({...f, level:e.target.value}))} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm">
                  {LEVELS.map(l=> <option key={l}>{l}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-ink3">Goal</span>
                <select value={form.goal} onChange={e=> setForm(f=> ({...f, goal:e.target.value}))} className="mt-1 w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm">
                  {GOALS.map(g=> <option key={g.id} value={g.id}>{g.label}</option>)}
                </select>
              </label>
            </div>
            {form.days.map((day, di)=> (
              <div key={di} className="rounded-xl bg-surface2 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <input value={day.title} onChange={e=> setDay(di, { title: e.target.value })} placeholder={`Day ${di+1} title`} aria-label={`Day ${di+1} title`} className="flex-1 min-w-0 min-h-11 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-bold" />
                  <button onClick={()=> moveDay(di, -1)} disabled={di===0} aria-label={`Move day ${di+1} up`} className="w-11 h-11 grid place-items-center rounded-full border border-line text-ink3 disabled:opacity-30">↑</button>
                  <button onClick={()=> moveDay(di, 1)} disabled={di===form.days.length-1} aria-label={`Move day ${di+1} down`} className="w-11 h-11 grid place-items-center rounded-full border border-line text-ink3 disabled:opacity-30">↓</button>
                  {form.days.length > 1 && <button onClick={()=> removeDay(di)} aria-label={`Remove day ${di+1}`} className="w-11 h-11 grid place-items-center rounded-full border border-line text-ink3">×</button>}
                </div>
                {day.exercises.map((exRow, ei)=> (
                  <div key={ei} className="rounded-lg border border-line bg-surface p-2 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <select value={exRow.exerciseId} onChange={e=> setExercise(di, ei, { exerciseId: e.target.value })} aria-label={`Day ${di+1} exercise ${ei+1}`} className="flex-1 min-w-0 min-h-11 rounded-lg border border-line bg-surface2 px-2 py-2 text-xs">
                        <option value="">Pick an exercise…</option>
                        {EXERCISES.map(ex=> <option key={ex.id} value={ex.id}>{ex.name}</option>)}
                      </select>
                      <button onClick={()=> moveExercise(di, ei, -1)} disabled={ei===0} aria-label={`Move exercise ${ei+1} of day ${di+1} up`} className="w-11 h-11 shrink-0 grid place-items-center rounded-full border border-line text-ink3 disabled:opacity-30">↑</button>
                      <button onClick={()=> moveExercise(di, ei, 1)} disabled={ei===day.exercises.length-1} aria-label={`Move exercise ${ei+1} of day ${di+1} down`} className="w-11 h-11 shrink-0 grid place-items-center rounded-full border border-line text-ink3 disabled:opacity-30">↓</button>
                      <button onClick={()=> removeExerciseRow(di, ei)} aria-label={`Remove exercise ${ei+1} of day ${di+1}`} className="w-11 h-11 shrink-0 grid place-items-center rounded-full border border-line text-ink3">×</button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="text-[10px] text-ink3">Sets
                        <input type="number" min="1" max="10" inputMode="numeric" value={exRow.sets} onChange={e=> setExercise(di, ei, { sets: e.target.value })} aria-label={`Day ${di+1} exercise ${ei+1} sets`} className="mt-0.5 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2 py-2 text-xs tabular-nums" />
                      </label>
                      <label className="text-[10px] text-ink3">Reps
                        <input value={exRow.reps} onChange={e=> setExercise(di, ei, { reps: e.target.value })} aria-label={`Day ${di+1} exercise ${ei+1} reps`} placeholder="8–12" className="mt-0.5 w-full min-w-0 min-h-11 rounded-lg border border-line bg-surface2 px-2 py-2 text-xs" />
                      </label>
                      <label className="text-[10px] text-ink3">Rest sec
                        <input type="number" min="0" max="600" step="15" inputMode="numeric" value={exRow.restSec ?? 90} onChange={e=> setExercise(di, ei, { restSec: e.target.value })} aria-label={`Day ${di+1} exercise ${ei+1} rest seconds`} className="mt-0.5 w-full min-h-11 rounded-lg border border-line bg-surface2 px-2 py-2 text-xs tabular-nums" />
                      </label>
                    </div>
                  </div>
                ))}
                <button onClick={()=> addExerciseRow(di)} className="text-[11px] font-bold underline underline-offset-2 min-h-11 px-1 inline-flex items-center">+ exercise</button>
              </div>
            ))}
            {(() => {
              // Honest kit preview: what the plan asks for vs what this
              // device's kit supports, and the exact swap the scheduler
              // would make (same engine — preview and reality can't drift).
              if(!availableEquipment?.length) return null;
              const preview = editorSubstitutionPreview(buildEditorTemplate(form, editingId ? customTemplates.find(t => t.id === editingId) : null), availableEquipment, store.history);
              if(preview.coverage >= 1 && !preview.swaps.length) return (
                <p className="text-[11px] text-success font-semibold">✓ Every exercise fits your kit — no swaps at schedule time.</p>
              );
              return (
                <div className="rounded-lg bg-surface2 px-3 py-2 space-y-1" aria-label="Equipment substitution preview">
                  <p className="text-[11px] font-bold">Without some kit, this becomes:</p>
                  {preview.swaps.slice(0, 6).map((s, i)=> (
                    <p key={`${s.from}-${i}`} className="text-[11px] text-ink2">{s.fromName} → {s.to ? `${s.to.name}${s.to.equipment?.length ? ` (${s.to.equipment.join(', ')})` : ''}` : 'no honest match yet'}</p>
                  ))}
                  {preview.swaps.length > 6 && <p className="text-[11px] text-ink3">…{preview.swaps.length - 6} more</p>}
                </div>
              );
            })()}
            <div className="flex gap-2">
              <button onClick={addDay} disabled={form.days.length >= 6} className="btn btn-secondary flex-1 min-h-11 rounded-lg disabled:opacity-40">+ Add day</button>
              <button onClick={saveBuilder} className="btn btn-primary flex-1 min-h-11 rounded-lg">{editingId ? `Save as v${(customTemplates.find(t=> t.id===editingId)?.version || 1) + 1}` : 'Create template'}</button>
            </div>
            <p className="text-[11px] text-ink3">One-week blueprint — scheduling repeats it weekly with a 4-week mesocycle and honest kit swaps. Saving changes bumps the template version; started schedules keep their own copy. Templates live on this device and ride along in backups.</p>
          </div>
        </div>
      )}

      {!!userHistory.length && (
        <details className="rounded-xl border border-line bg-surface p-3">
          <summary className="text-sm font-bold cursor-pointer">Programme history</summary>
          <p className="text-xs text-ink3 mt-2">Starts and completions are kept separately from the built-in programme version changelog.</p>
          <ul className="space-y-1.5 mt-2">
            {userHistory.slice(0, 8).map((entry, index)=> (
              <li key={`${entry.programId}-${entry.startDateISO}-${index}`} className="flex items-center gap-2 text-xs rounded-lg px-3 py-2 bg-surface2">
                <span className="font-bold">{PROGRAM_BY_ID[entry.programId]?.name || entry.programId}</span>
                <span className="text-ink3">v{entry.version} • {entry.startDateISO}</span>
                <span className={`ml-auto font-bold ${entry.active ? 'text-success' : 'text-ink3'}`}>{entry.active ? 'active' : entry.status} • {entry.completedSessions} logged</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
