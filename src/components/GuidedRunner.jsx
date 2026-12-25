import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { EXERCISE_BY_ID, takesExternalLoad, firstLoadHint } from '../lib/data.js';
import {
  NOTE_PROMPTS,
  fmtRest,
  initGuidedBlocks,
  nextGuidedStep,
  guidedRestAfter,
  guidedProgress,
  guidedVolumeKg,
  sessionElapsedMs,
  formatElapsed,
  buildGuidedPayload,
  withGuidedStepPrescription,
  applyGuidedTreatment,
  applyFoundLoadToBlock,
} from '../lib/guidedMode.js';
import { recordEvent, trackFieldFocus, fieldCommitted } from '../lib/telemetry.js';
import { POLICY_ORDER } from '../lib/progressionPolicies.js';
import { buildRunnerRecommendationMeta, recordProspectiveRecommendation, runnerStudy } from '../lib/runnerRecommendations.js';
import { restStartCue } from '../lib/audioCues.js';
import { speak, cancelSpeech, voiceSupported } from '../lib/voiceCoach.js';
import { haptic } from '../lib/haptics.js';
import { announce, useDialogA11y } from '../lib/a11y.js';
import { runnerHasLoggedWork, useWorkoutExit } from '../hooks/useWorkoutExit.js';
import { useRestTimer } from '../hooks/useRestTimer.js';
import RunnerConfirmBar from './RunnerConfirmBar.jsx';
import { restPresetFor } from '../lib/gymMode.js';
import { useWorkoutClock, useWorkoutDraftPersistence, useWorkoutWakeLock } from '../hooks/useWorkoutRuntime.js';
import { predictSessionDuration, sessionPace } from '../lib/warmup.js';
import { RestDock, WeightInput } from './GymModePanel.jsx';
import { asUnit, fmtWeight } from '../lib/units.ts';
import WorkingWeightFinder from './WorkingWeightFinder.jsx';
import { needsWorkingWeight, warmupsFromFoundLoad } from '../lib/workingWeight.js';
import ExerciseIllustration from './ExerciseIllustration.jsx';
const TeachingPanel = lazy(() => import('./TeachingPanel.jsx'));
const SetupNote = lazy(() => import('./SetupNote.jsx'));

// GuidedRunner — the guided workout mode: one set at a time, full-screen.
// Reuses the same draft persistence contract as SessionRunner (onDraftChange
// with { session, blocks, ... }), so crash recovery and cross-tab protection
// in App.jsx work identically for both modes.
export default function GuidedRunner({ session, history = [], availableEquipment = [], draft = null, measurementConsent = false, soundCues = true, onToggleSoundCues = null, voiceCoach = false, onToggleVoiceCoach = null, voiceRate = 1, wakeLock = false, gymPrefs = null, onSetRestPreset = null, onSetSetupNote = null, studyEnrollment = null, participantId = null, plateConfig = null, appPrefs = null, onDraftChange, onSave, onCancel }){
  const unit = asUnit(appPrefs?.units);
  const startedAtRef=useRef(draft?.startedAt || new Date().toISOString());
  // Time of the last logged guided step (complete or skip), for per-step
  // elapsed times — the same "time since last logged action" contract as the
  // standard runner's set:complete elapsedMs.
  const lastStepAtRef=useRef(draft?.startedAt || startedAtRef.current);
  const setSeqRef=useRef(0);
  const makeSetId=()=> `${session.id}:set:${Date.now().toString(36)}:${(setSeqRef.current++).toString(36)}`;
  const [blocks,setBlocks]=useState(()=> initGuidedBlocks(session, history, draft?.blocks));
  const [note,setNote]=useState(()=> draft?.note || '');
  const [noteTags,setNoteTags]=useState(()=> draft?.noteTags || []);

  const [clock,setClock]=useWorkoutClock(true);
  const [celebrate,setCelebrate]=useState(false);
  const [soundOn,setSoundOn]=useState(soundCues);
  const [voiceOn,setVoiceOn]=useState(voiceCoach);
  const [saveUnfinishedOpen,setSaveUnfinishedOpen]=useState(false);
  // Real user work, not plan prefill (guided sets arrive prefilled from the
  // schedule/history): only completed/skipped steps, typed edits and notes
  // make an exit lossy. Seeded from a restored draft so a crash resume never
  // loses the flag.
  const userEditedRef=useRef(Boolean(draft?.userEdited));
  const markUserEdited = ()=>{ userEditedRef.current = true; };
  const spokenStepRef=useRef(null);
  const { rootRef, closeRef, trapTab } = useDialogA11y();
  const cancelBtnRef = useRef(null);
  const saveBtnRef = useRef(null);
  // Randomised field study: the SAME frozen arm assignment the standard
  // runner enforces (shared studyArmFor + treatmentRecommendation), so
  // treatment follows the exercise and participant, never the workout mode.
  // Exercises never randomised resolve to null: normal product behaviour,
  // excluded from the study — never a silent default to Arise.
  const appPolicy = POLICY_ORDER.includes(appPrefs?.progressionPolicy) ? appPrefs.progressionPolicy : 'standard';
  const study = useMemo(()=> runnerStudy(history), [history]);
  // Shown/exercised once per exercise across remounts: the set survives a
  // dev double-effect and is re-seeded from the draft, so a crash-recovery
  // resume never records a second prospective row for the same exercise.
  const shownRecommendationRef = useRef(new Set(Array.isArray(draft?.recordedExercises) ? draft.recordedExercises : []));
  // Mode-entry timing anchor for guided mode (value-free, same contract as
  // the standard runner's mount/toggle anchors). Guided sessions never
  // switch modes, so one entry covers the whole session; a genuine remount
  // (resume after reload) starts a new interval.
  const modeEnterEmittedRef=useRef(false);
  useEffect(()=>{
    if(modeEnterEmittedRef.current) return;
    modeEnterEmittedRef.current = true;
    try{ recordEvent('mode:enter', { sessionId: session.id, mode: 'guided' }); }catch{}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  // Exit is one shared contract with the Standard runner: ✕, Cancel and
  // Escape all funnel through a single inline confirmation whenever any step
  // is logged — never a native dialog, never a nested modal, never a silent
  // destroy. Declared before the Escape effect below that drives it.
  const { discardConfirmOpen, requestExit, keepEditing, confirmDiscard } = useWorkoutExit({
    hasLoggedWork: runnerHasLoggedWork(blocks, userEditedRef.current),
    onCancel,
  });
  // Leaving the runner dismisses any pending save-unfinished bar first, so
  // the discard bar is the only confirmation on screen.
  const exitRunner = useCallback(()=>{
    setSaveUnfinishedOpen(false);
    requestExit();
  }, [requestExit]);
  useEffect(()=>{
    const onKey = (e)=>{
      if(e.key!=='Escape') return;
      if(discardConfirmOpen){ keepEditing(); return; }
      if(saveUnfinishedOpen){ setSaveUnfinishedOpen(false); return; }
      exitRunner();
    };
    window.addEventListener('keydown', onKey);
    return ()=> window.removeEventListener('keydown', onKey);
  }, [exitRunner, discardConfirmOpen, keepEditing, saveUnfinishedOpen]);


  useWorkoutWakeLock(wakeLock);

  // Shared rest-timer contract (same behaviour as the standard runner, with
  // guided-specific expiry haptic and its own live-region announcement).
  const { restEndsAt, setRestEndsAt, restLabel, restExerciseId, restLeft, announcement, setAnnouncement, startRest } = useRestTimer({
    clock,
    initial: draft,
    soundOn,
    spoken: voiceOn,
    expiryHaptic: 'guidedFinish',
    appAnnounce: false,
  });

  // Sound-cue toggle: flips the persisted preference when a callback is wired.
  const toggleSound = ()=>{
    const next = !soundOn;
    setSoundOn(next);
    onToggleSoundCues?.(next);
    try { recordEvent('guided:sound-cues', { enabled: next }); } catch {}
  };

  // Voice coach: speaks the exercise name, set number and rep target when a
  // new step starts. Toggling it on announces the current step immediately.
  // The same text is mirrored to the app's polite live region (marked spoken
  // so the SR doesn't double-read what TTS just said) when voice is OFF it is
  // a plain announcement — screen-reader users get step changes either way.
  const speakCurrentStep = (stepArg, blocksArg, on)=>{
    const block = stepArg ? blocksArg[stepArg.blockIndex] : null;
    if(!block) return;
    const set = block.sets[stepArg.setIndex];
    const name = EXERCISE_BY_ID[block.exerciseId]?.name || block.exerciseId;
    const reps = String(set?.reps || block.reps || '').trim();
    const load = String(set?.weightKg || '').trim();
    const parts = [`${name}.`, `Set ${stepArg.setIndex + 1} of ${block.sets.length}.`];
    if(reps) parts.push(`${reps} reps`);
    if(load) parts.push(`at ${fmtWeight(load, unit)}`);
    if(on){
      speak(parts.join(' '), voiceRate);
      announce(parts.join(' '), { key: 'guided-step', spoken: true });
    } else {
      announce(parts.join(' '), { key: 'guided-step' });
    }
  };

  const toggleVoice = ()=>{
    const next = !voiceOn;
    setVoiceOn(next);
    onToggleVoiceCoach?.(next);
    try { recordEvent('guided:voice-coach', { enabled: next }); } catch {}
    if(next) speakCurrentStep(step, blocks, true); else cancelSpeech();
  };

  // Leaving the runner (save/cancel/unmount) must stop any queued speech.
  useEffect(()=> ()=> cancelSpeech(), []);

  const draftSnapshot = useMemo(()=> ({
      version: 1,
      runner: 'guided',
      session,
      blocks,
      note,
      noteTags,
      restEndsAt,
      restLabel,
      restExerciseId,
      startedAt: startedAtRef.current,
      userEdited: userEditedRef.current,
      // Which exercises' prospective evidence was already recorded — a resume
      // after crash/reload re-seeds shownRecommendationRef from this.
      recordedExercises: [...shownRecommendationRef.current],
  }), [blocks, note, noteTags, restEndsAt, restLabel, restExerciseId, session]);
  const { persistNow: persistDraftNow } = useWorkoutDraftPersistence(draftSnapshot, onDraftChange);

  const step = useMemo(()=> nextGuidedStep(blocks), [blocks]);
  const progress = useMemo(()=> guidedProgress(blocks), [blocks]);
  const volume = useMemo(()=> guidedVolumeKg(blocks), [blocks]);

  // Announce each new step exactly once (keyed by block/set, not object
  // identity — blocks re-created on every edit would re-speak).
  const stepKey = step ? `${step.blockIndex}:${step.setIndex}` : null;
  useEffect(()=>{
    if(!stepKey){ spokenStepRef.current = null; setAnnouncement(''); return; }
    if(spokenStepRef.current === stepKey) return;
    spokenStepRef.current = stepKey;
    // The in-dialog live region now carries only rest-completion notices. A
    // fresh step supersedes any stale "Rest complete" text; step changes are
    // announced globally by speakCurrentStep below (never by both paths).
    setAnnouncement('');
    speakCurrentStep(step, blocks, voiceOn);
  }, [stepKey, voiceOn]);
  // Per-exercise arm + treatment, computed once per change exactly like the
  // standard runner's blockMeta — the shown prescription, the frozen snapshot
  // and the recorded evidence all read from this single source.
  const guidedMeta = useMemo(()=> buildRunnerRecommendationMeta({
    blocks,
    history,
    dateISO:session.dateISO,
    plateConfig,
    study,
    studyEnrollment,
    policy:appPolicy,
  }),[blocks, history, session.dateISO, plateConfig, study, studyEnrollment, appPolicy]);

  // The guided runner shows one step at a time, so freeze a block's
  // prescription (and record its prospective evidence) the moment it becomes
  // the active step — not at session start, matching the deferred-capture
  // contract. Idempotent and array-stable, so a rerender that changes nothing
  // does not loop, and set/skip edits never re-stamp it.
  const activeBlockIndex = step ? step.blockIndex : null;
  useEffect(()=>{
    if(activeBlockIndex == null) return;
    const block = blocks[activeBlockIndex];
    if(!block) return;
    const arm = guidedMeta.arms.get(block.exerciseId) ?? null;
    const rec = guidedMeta.recs.get(block.exerciseId) || null;
    setBlocks(prev=> applyGuidedTreatment(
      withGuidedStepPrescription(session, prev, activeBlockIndex, new Date().toISOString(), makeSetId, rec, appPolicy),
      activeBlockIndex, arm, rec,
    ));
    if(rec && !shownRecommendationRef.current.has(block.exerciseId)){
      shownRecommendationRef.current.add(block.exerciseId);
      try{ recordEvent('recommendation:shown', { sessionId: session.id, exerciseId: block.exerciseId, assignedArm: arm ?? null, mode: 'guided' }); }catch{}
      try{
        recordProspectiveRecommendation({
          block,
          recommendation: rec,
          arm,
          history,
          session,
          participantId,
          measurementConsent,
        });
      }catch{}
      // Carry the "already shown" markers into the draft so a resume after
      // reload or crash never records the same exercise twice.
      persistDraftNow({ recordedExercises:[...shownRecommendationRef.current] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[activeBlockIndex, session]);

  const elapsed = sessionElapsedMs(startedAtRef.current, clock);
  // The active step's arm/treatment, for honest on-screen disclosure when the
  // randomised assignment changes the target.
  const activeExerciseId = activeBlockIndex != null ? blocks[activeBlockIndex]?.exerciseId : null;
  const activeArm = activeExerciseId ? (guidedMeta.arms.get(activeExerciseId) ?? null) : null;
  const activeRec = activeExerciseId ? (guidedMeta.recs.get(activeExerciseId) || null) : null;
  // Live pace vs the pre-session plan — display-only, never telemetered.
  const pace = useMemo(()=>{
    try{
      const plannedMin = predictSessionDuration(blocks.map(b=> ({ exerciseId: b.exerciseId, supersetWith: b.supersetWith, sets: b.sets.length, restSec: b.restSec, warmups: b.warmups })));
      return sessionPace({ startedAtMs: Date.parse(startedAtRef.current), nowMs: clock, completedSets: progress.completed + progress.skipped + progress.failed, totalSets: progress.total, plannedMin });
    }catch{ return null; }
  },[blocks, clock, progress]);
  const paceLabel = pace ? `About ${pace.remainingMin} minutes left, estimated finish ${new Date(pace.etaMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${pace.aheadBehind === 'ahead' ? ', ahead of plan' : pace.aheadBehind === 'behind' ? ', behind plan' : ''}` : null;

  const currentBlock = step ? blocks[step.blockIndex] : null;
  const currentSet = currentBlock && step ? currentBlock.sets[step.setIndex] : null;
  const currentExercise = currentBlock ? EXERCISE_BY_ID[currentBlock.exerciseId] : null;

  const updateSet = (bi, si, patch, { userEdit = true } = {})=>{
    if(userEdit) markUserEdited();
    setBlocks(prev=> prev.map((b,i)=> i!==bi? b : { ...b, sets: b.sets.map((s,j)=> j!==si? s : { ...s, ...patch }) }));
  };

  // Rest start cue + haptic accompany the shared timer start.
  const startRestWithCues=(seconds,label,exerciseId=null)=>{
    startRest(seconds,label,exerciseId);
    setClock(Date.now());
    if(soundOn) restStartCue();
    haptic('setComplete');
  };

  // Complete the current step, auto-chain the rest timer, then announce.
  const completeStep=(skipped=false)=>{
    if(!step) return;
    const block=blocks[step.blockIndex];
    const set=block.sets[step.setIndex];
    if(skipped){
      updateSet(step.blockIndex, step.setIndex, { skipped: true, completed: false });
      try { recordEvent('set:skip', { sessionId: session.id, exerciseId: block.exerciseId, setIndex: step.setIndex, mode: 'guided' }); } catch {}
      lastStepAtRef.current = new Date().toISOString();
    } else {
      updateSet(step.blockIndex, step.setIndex, { completed: true });
      // Carry-forward within one exercise: the next step's empty load/reps
      // arrive prefilled from the set just logged, so steady-state guided
      // steps cost one tap (Done). Same-exercise only, empty-fields only —
      // the same safe prefill contract as the standard runner. No RIR field
      // exists in guided mode, so nothing effort-related is ever carried.
      // (Computed against post-completion state: the closure's blocks still
      // show the current step unfinished, which would resolve to itself.)
      const afterBlocks = blocks.map((b,bi)=> bi!==step.blockIndex ? b : { ...b, sets: b.sets.map((s,si)=> si!==step.setIndex ? s : { ...s, completed: true }) });
      const nxt = nextGuidedStep(afterBlocks);
      if(nxt && blocks[nxt.blockIndex]?.exerciseId === block.exerciseId){
        const ns = blocks[nxt.blockIndex].sets[nxt.setIndex];
        const carry = {};
        if(ns && String(ns.reps ?? '').trim()==='' && String(set.reps ?? '').trim()!=='') carry.reps = set.reps;
        if(ns && String(ns.weightKg ?? '').trim()==='' && String(set.weightKg ?? '').trim()!=='') carry.weightKg = set.weightKg;
        if(Object.keys(carry).length) updateSet(nxt.blockIndex, nxt.setIndex, carry, { userEdit:false });
      }
      const now=Date.now();
      try {
        recordEvent('complete-set', {
          sessionId: session.id,
          exerciseId: block.exerciseId,
          setIndex: step.setIndex,
          // Stable set identity (value-free id) so a re-completed step nets
          // against its completion instead of counting as a second set.
          ...(set?.setId ? { setId: set.setId } : {}),
          mode: 'guided',
          elapsedMs: Math.max(0, now - Date.parse(lastStepAtRef.current)),
          sessionElapsedMs: Math.max(0, now - Date.parse(startedAtRef.current)),
        });
      } catch {}
      lastStepAtRef.current = new Date(now).toISOString();
    }
    if(!skipped && block.restSec){
      // Supersets: no rest between A and B; one rest (the longer of the two)
      // after the round. Straight sets keep their own preset.
      const afterBlocks = blocks.map((b,bi)=> bi!==step.blockIndex ? b : { ...b, sets: b.sets.map((s,si)=> si!==step.setIndex ? s : { ...s, completed: true }) });
      const rest = guidedRestAfter(afterBlocks, step.blockIndex, (b)=> restPresetFor(gymPrefs, b.exerciseId, b.restSec) || b.restSec);
      if(rest && rest.seconds > 0){
        const partner = rest.pair ? afterBlocks.find((b,i)=> i!==step.blockIndex && (b.supersetWith === block.exerciseId || block.supersetWith === b.exerciseId)) : null;
        const label = partner ? `${EXERCISE_BY_ID[partner.exerciseId]?.name || partner.exerciseId} + ${EXERCISE_BY_ID[block.exerciseId]?.name || block.exerciseId}` : (EXERCISE_BY_ID[block.exerciseId]?.name || block.exerciseId);
        startRestWithCues(rest.seconds, label, block.exerciseId);
      }
    }
    haptic(skipped ? 'failedSet' : 'restComplete');
  };

  const toggleNoteTag=(id)=>{ markUserEdited(); setNoteTags(prev=> prev.includes(id) ? prev.filter(x=>x!==id) : [...prev,id]); };

  const finish = ()=>{
    if(progress.pending > 0){ setSaveUnfinishedOpen(true); return; }
    commitFinish();
  };

  const commitFinish = ()=>{
    // buildGuidedPayload prefixes the tag labels itself; pass the raw note.
    const payload = buildGuidedPayload({
      session,
      blocks,
      note,
      noteTags,
      startedAtISO: startedAtRef.current,
      availableEquipment,
      gymPrefs,
    });
    // buildGuidedPayload already carries the snapshot frozen at init (the
    // schedule row the guided runner walked). Save copies it unchanged — it
    // never rebuilds a prescription here.
    onSave(payload);
  };

  const canFinish = progress.completed > 0 || progress.skipped > 0 || progress.failed > 0;

  // All steps resolved → celebration screen before finishing.
  useEffect(()=>{
    if(progress.total > 0 && progress.pending === 0 && !celebrate) setCelebrate(true);
  }, [progress.total, progress.pending, celebrate]);

  return (
    <div ref={rootRef} onKeyDown={trapTab} className="fixed inset-0 z-40 bg-bg flex flex-col pt-[env(safe-area-inset-top)]" role="dialog" aria-modal="true" aria-label={`Guided session — ${session.title}`}>
      <span className="sr-only" role="status" aria-live="polite">
        {/* Carries ONLY the rest-completion notice ("Rest complete — next
            set."). Step changes are announced once through the global
            announcer in speakCurrentStep — repeating them here double-spoke
            every step and then went stale. The running countdown is likewise
            never interpolated here (a per-second value would queue every tick);
            rest progress is conveyed by the minute-mark announcer instead. */}
        {announcement}
      </span>

      {/* Header: session identity + live elapsed timer + overall progress bar */}
      <div className="relative shrink-0 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 border-b border-line bg-surface">
        <button ref={closeRef} onClick={exitRunner} className="w-11 h-11 grid place-items-center rounded-full border border-line bg-surface2" aria-label="Close guided session">✕</button>
        <div className="min-w-0 w-full order-3 sm:w-auto sm:flex-1 sm:order-none">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Guided session</p>
          <p className="font-bold break-words">{session.title} • {session.dateISO}</p>
        </div>
        <div className="ml-auto flex items-center gap-2 shrink-0">
          <button onClick={toggleSound} aria-pressed={soundOn} aria-label={soundOn ? 'Sound cues on' : 'Sound cues off'} title={soundOn ? 'Sound cues on' : 'Sound cues off'} className={`min-h-11 min-w-11 px-1.5 grid place-items-center rounded-full border text-sm leading-none ${soundOn ? 'border-ink bg-ink text-bg' : 'border-line bg-surface2 text-ink3'}`}><svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M4 9.5v5h3.5L13 19V5L7.5 9.5H4z"/>{soundOn ? <path d="M16 9.2c1.3 1.6 1.3 4 0 5.6M18.4 7c2.2 2.9 2.2 7.1 0 10"/> : <path d="M16 9.5l5 5M21 9.5l-5 5"/>}</svg></button>
          {voiceSupported() && (
            <button onClick={toggleVoice} aria-pressed={voiceOn} aria-label={voiceOn ? 'Voice coach on' : 'Voice coach off'} title={voiceOn ? 'Voice coach on' : 'Voice coach off'} className={`min-h-11 min-w-11 px-1.5 grid place-items-center rounded-full border text-sm leading-none ${voiceOn ? 'border-ink bg-ink text-bg' : 'border-line bg-surface2 text-ink3'}`}><svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M4 5.5h16v11H9.5L4 20.5z"/>{voiceOn ? <path d="M8.5 9.8h7M8.5 12.6h4.5"/> : <path d="M16.5 9.7l-8 5.6M8.5 9.7l8 5.6"/>}</svg></button>
          )}
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface2 border border-line tabular-nums" aria-label={`Elapsed time ${formatElapsed(elapsed)}`}>{formatElapsed(elapsed)}</span>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface2 border border-line tabular-nums">{progress.completed + progress.skipped + progress.failed}/{progress.total} sets • {fmtWeight(volume, unit)} volume</span>
          {pace && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface2 border border-line tabular-nums" aria-label={paceLabel} title={paceLabel}>≈{pace.remainingMin} min</span>
          )}
        </div>
        <div aria-hidden className="ascent-track absolute inset-x-0 bottom-0 h-1.5" style={{ borderRadius: 0 }}>
          <div className="ascent-fill bar-anim" style={{ transform: `scaleX(${progress.pct/100})` }} />
        </div>
      </div>

      <div className="flex-1 overflow-auto px-4 pt-5 pb-6 max-w-3xl w-full mx-auto">
        {celebrate || !step ? (
          <section className="rounded-2xl border border-success/30 bg-successsoft p-6 space-y-3 text-center" aria-label="Workout complete">
            <p className="text-5xl" aria-hidden>🎉</p>
            <p className="text-xl font-black">Workout complete</p>
            <p className="text-sm text-ink2 tabular-nums">
              {progress.completed}/{progress.total} sets • {fmtWeight(volume, unit)} volume • {formatElapsed(elapsed)}
            </p>
            <section className="rounded-xl border border-line bg-surface p-3 space-y-2 text-left">
              <p className="text-xs font-semibold">Session notes</p>
              <div className="flex flex-wrap gap-1.5">
                {NOTE_PROMPTS.map(prompt=> (
                  <button key={prompt.id} onClick={()=> toggleNoteTag(prompt.id)} aria-pressed={noteTags.includes(prompt.id)} className={`min-h-11 text-xs font-semibold px-2.5 py-1.5 rounded-full border ${noteTags.includes(prompt.id)?'bg-ink text-bg border-ink':'bg-surface2 border-line'}`}>{prompt.label}</button>
                ))}
              </div>
              <textarea value={note} onChange={e=>{ markUserEdited(); setNote(e.target.value); }} rows={2} aria-label="Session notes" placeholder="How did it go? Sleep, pain, technique, ROM, load…" className="w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm" />
            </section>
          </section>
        ) : (
          <>
            {/* Step progress dots */}
            <div className="flex flex-wrap gap-2 justify-center pb-4" aria-hidden>
              {blocks.flatMap((b,bi)=> b.sets.map((s,si)=> (
                <span key={`${bi}-${si}`} className={`w-3.5 h-3.5 rounded-full transition-colors ${s.completed ? 'bg-success' : (s.skipped || s.failed) ? 'bg-review' : (step.blockIndex===bi && step.setIndex===si) ? 'bg-ink ring-2 ring-ink/30' : 'bg-surface2 border border-line'}`} />
              )))}
            </div>

            {/* THE current step — one exercise, one set, big and unmissable */}
            <section className="rounded-2xl border border-line bg-surface p-4 space-y-3" aria-label="Current step">
              <div className="flex items-start justify-between gap-3">
                <ExerciseIllustration exerciseId={currentBlock.exerciseId} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Step {progress.completed + progress.skipped + progress.failed + 1} of {progress.total} · Set {step.setIndex + 1} of {currentBlock.sets.length}</p>
                  <p className="text-xl font-black tracking-tight">{currentExercise?.name || currentBlock.exerciseId}{currentBlock.unilateral ? <span className="text-xs font-semibold text-ink3"> (per side — {currentSet?.side || 'L'} first)</span> : null}</p>
                  <div className="mt-1"><Suspense fallback={null}><TeachingPanel exerciseId={currentBlock.exerciseId} variant="inline" /></Suspense></div>
                  <p className="text-sm text-ink2 mt-1 tabular-nums">
                    <span className="font-black text-ink">{currentSet?.weightKg?.trim() ? fmtWeight(currentSet.weightKg, unit) : (takesExternalLoad(currentExercise) ? 'log load' : 'bodyweight')}</span>
                    {' × '}
                    <span className="font-black text-ink">{currentSet?.reps?.trim() || '—'}</span> reps
                    {currentBlock.loadHint ? <span className="text-ink3"> · {currentBlock.loadHint}</span> : null}
                  </p>
                  {(h=> h && <p className="text-[11px] text-ink2 mt-1">{h}</p>)(firstLoadHint({ takesLoad: takesExternalLoad(currentExercise), weightKg: currentSet?.weightKg }))}
                  {needsWorkingWeight({ block: currentBlock, history, recommendation: activeRec, takesLoad: takesExternalLoad(currentExercise) }) && (
                    <div className="mt-2" data-testid="guided-weight-finder">
                      <WorkingWeightFinder exerciseId={currentBlock.exerciseId} targetReps={currentBlock.reps} unit={unit} plateConfig={plateConfig}
                        onUse={(kg)=> {
                          markUserEdited();
                          const ramp = warmupsFromFoundLoad({ exerciseId: currentBlock.exerciseId, loadKg: kg, targetReps: currentBlock.reps });
                          setBlocks(prev=> applyFoundLoadToBlock(prev, step.blockIndex, kg, ramp));
                        }} />
                    </div>
                  )}
                  <Suspense fallback={null}><SetupNote exerciseId={currentBlock.exerciseId} name={currentExercise?.name || currentBlock.exerciseId} gymPrefs={gymPrefs} history={history} onSave={onSetSetupNote} className="mt-1" /></Suspense>
                  {currentExercise?.cues?.[0] && <p className="text-[11px] text-ink3 mt-1">Cue: {currentExercise.cues[0]}</p>}
                  {activeArm && activeRec && (
                    <p className="text-[11px] text-ink3 mt-1">
                      Study policy — {activeArm === 'double-progression' ? 'double progression' : 'Arise'}: {activeRec.reps ?? '—'} reps{activeRec.load ? ` at ${fmtWeight(activeRec.load, unit)}` : ''}{activeRec.assistKg != null ? ` (assisted ${fmtWeight(activeRec.assistKg, unit)})` : ''}.
                    </p>
                  )}
                  {currentBlock.why && <p className="text-[11px] text-ink3 italic mt-0.5">Prescribed: {currentBlock.why}</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px]">Load {unit}
                  <WeightInput type="text" inputMode="decimal" value={currentSet?.weightKg || ''} unit={unit} onChange={v=> updateSet(step.blockIndex, step.setIndex, { weightKg: v })} onFocus={trackFieldFocus} onBlur={(e)=> { if(fieldCommitted(e)){ try{ recordEvent('load-field-commit', { sessionId: session.id, exerciseId: currentBlock.exerciseId, setIndex: step.setIndex, mode: 'guided' }); }catch{} } }} placeholder={takesExternalLoad(currentExercise) ? unit : 'bw'} aria-label={`Load in ${unit === 'lb' ? 'pounds' : 'kilograms'} — Load ${unit}`} className="mt-1 w-full rounded-lg border border-line bg-surface2 px-2 py-3 text-2xl font-black tabular-nums text-center" />
                </label>
                <label className="text-[11px]">Reps
                  <input type="number" min="0" step="1" inputMode="numeric" value={currentSet?.reps || ''} onChange={e=> updateSet(step.blockIndex, step.setIndex, { reps: e.target.value })} onFocus={trackFieldFocus} onBlur={(e)=> { if(fieldCommitted(e)){ try{ recordEvent('reps-field-commit', { sessionId: session.id, exerciseId: currentBlock.exerciseId, setIndex: step.setIndex, mode: 'guided' }); }catch{} } }} placeholder="9" aria-label="Reps" className="mt-1 w-full rounded-lg border border-line bg-surface2 px-2 py-3 text-2xl font-black tabular-nums text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                </label>
              </div>
              {currentBlock.unilateral && (
                <div className="flex gap-1.5" role="group" aria-label="Side">
                  {['L','R'].map(side=> (
                    <button key={side} onClick={()=> updateSet(step.blockIndex, step.setIndex, { side })} aria-pressed={(currentSet?.side||'L')===side} className={`min-h-11 min-w-11 px-4 rounded-full border text-xs font-bold ${(currentSet?.side||'L')===side ? 'bg-ink text-bg border-ink' : 'bg-surface2 border-line'}`}>{side}</button>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <button onClick={()=> completeStep(false)} className="btn btn-primary flex-1 min-h-14 rounded-lg text-base">Done — next</button>
                <button onClick={()=> completeStep(true)} className="btn btn-secondary min-h-14 rounded-lg px-4">Skip</button>
              </div>
            </section>

            {/* Upcoming steps preview */}
            <details className="mt-4 rounded-xl border border-line bg-surface px-3 py-2">
              <summary className="text-xs font-bold cursor-pointer">Up next ({progress.pending - 1} after this)</summary>
              <ul className="mt-2 space-y-1">
                {blocks.flatMap((b,bi)=> b.sets.map((s,si)=> ({ b, bi, s, si })))
                  .filter(item=> !item.s.completed && !item.s.skipped && !item.s.failed && !(item.bi===step.blockIndex && item.si===step.setIndex))
                  .slice(0, 6)
                  .map(item=> (
                    <li key={`${item.bi}-${item.si}`} className="text-[11px] text-ink3 flex gap-2">
                      <span className="tabular-nums w-12 shrink-0">{item.b.sets.length ? `${item.si+1}×` : ''}</span>
                      <span className="min-w-0 break-words">{EXERCISE_BY_ID[item.b.exerciseId]?.name || item.b.exerciseId} · {item.s.reps || '—'} reps{item.s.weightKg ? ` @ ${fmtWeight(item.s.weightKg, unit)}` : ''}</span>
                    </li>
                  ))}
              </ul>
            </details>
          </>
        )}
      </div>

      {/* Rest countdown + finish action live outside the scroll area */}
      <div className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] space-y-2">
        <div className="max-w-3xl w-full mx-auto space-y-2">
          {restLeft!==null && (
            <RestDock
              endsAt={restEndsAt}
              clock={clock}
              label={restLabel}
              onChange={setRestEndsAt}
              exerciseId={restExerciseId}
              exerciseName={restExerciseId ? EXERCISE_BY_ID[restExerciseId]?.name || restExerciseId : ''}
              presetSeconds={restPresetFor(gymPrefs, restExerciseId, null)}
              gymPrefs={gymPrefs}
              onSetRestPreset={onSetRestPreset}
              voiceRate={voiceRate}
            />
          )}
          {/* Rule 3: the runner is already a dialog, so both confirmations
              render inline in the footer — never a second modal. */}
          {discardConfirmOpen ? (
            <RunnerConfirmBar
              title="Discard this workout?"
              description={`${progress.completed + progress.skipped + progress.failed}/${progress.total} sets logged. Discarding cannot be undone.`}
              confirmLabel="Discard"
              cancelLabel="Keep editing"
              destructive
              fallbackFocusRef={cancelBtnRef}
              onConfirm={confirmDiscard}
              onCancel={keepEditing}
            />
          ) : saveUnfinishedOpen ? (
            <RunnerConfirmBar
              title="Save with unfinished sets?"
              description={`${progress.pending} set${progress.pending===1?'':'s'} not done yet. Unfinished sets are logged as skipped.`}
              confirmLabel="Save anyway"
              cancelLabel="Keep going"
              fallbackFocusRef={saveBtnRef}
              onConfirm={()=>{ setSaveUnfinishedOpen(false); commitFinish(); }}
              onCancel={()=> setSaveUnfinishedOpen(false)}
            />
          ) : (
            <div className="flex gap-2">
              <button ref={cancelBtnRef} onClick={exitRunner} className="btn btn-secondary min-h-11 rounded-lg px-4">Cancel</button>
              <button ref={saveBtnRef} onClick={finish} disabled={!canFinish} className="btn btn-primary flex-1 min-h-11 rounded-lg disabled:opacity-40">Save session</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
