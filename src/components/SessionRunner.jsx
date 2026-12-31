import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import JargonHelp from './JargonHelp.jsx';
import { EXERCISE_BY_ID, takesExternalLoad } from '../lib/data.js';
import { lastExerciseSets } from '../lib/store.js';
import { strengthSeries } from '../lib/analytics.js';
import { POLICY_ORDER } from '../lib/progressionPolicies.js';
import { formatPlateStack } from '../lib/plates.js';
import { substitutionOptions } from '../lib/substitutions.js';
import { recordEvent, trackFieldFocus, fieldCommitted } from '../lib/telemetry.js';
import { markRecommendationOverride } from '../lib/longitudinal.js';
import { buildRunnerRecommendationMeta, recordProspectiveRecommendation, runnerStudy } from '../lib/runnerRecommendations.js';
import { quickJumps, applyQuickJump, skipTo, restPresetFor, nextSetAdvice, stopEarlyAdvice, extraSetAdvice, backoffSetAdvice, nextTimePreview, longerRestAdvice, shorterRestAdvice, effortAdjustedRest, hasUserRestPreset, restForBlock, visiblePrescriptionIndexes, warmupsSkipped, effectiveWarmups } from '../lib/gymMode.js';
import { predictSessionDuration, sessionPace } from '../lib/warmup.js';
import { supersetStep, pairRestSec, supersetPartner } from '../lib/superset.js';
import { needsWorkingWeight, warmupsFromFoundLoad } from '../lib/workingWeight.js';
import WorkingWeightFinder from './WorkingWeightFinder.jsx';
import { announce, useDialogA11y, scrollIntoViewWithReducedMotion } from '../lib/a11y.js';
import { useWorkoutClock, useWorkoutDraftPersistence, useWorkoutWakeLock } from '../hooks/useWorkoutRuntime.js';
import { restStartCue } from '../lib/audioCues.js';
import { speak, cancelSpeech } from '../lib/voiceCoach.js';
import { LoadNumpad, WeightInput } from './GymModePanel.jsx';
import SetRow from './session/SetRow.jsx';
import SessionSummary from './session/SessionSummary.jsx';
import { getDayNote } from '../lib/dayNotes.js';
import { RestDock } from './session/RestDock.jsx';
import ExerciseIllustration from './ExerciseIllustration.jsx';
import RunnerConfirmBar from './RunnerConfirmBar.jsx';
import { runnerHasLoggedWork, useWorkoutExit } from '../hooks/useWorkoutExit.js';
import { useRestTimer } from '../hooks/useRestTimer.js';
import { confidenceLanguage } from '../lib/performance.js';
import { tracePhase, traceStart, traceEnd } from '../lib/perfTrace.js';
import { haptic } from '../lib/haptics.js';
import { painAftercareFor, techniquePromptFor, maxEffortWarning } from '../lib/safety.js';
import { createVoiceInput, parseSetPhrase } from '../lib/voiceInput.js';
import { asUnit, fmtWeight, weightInputToKg } from '../lib/units.ts';

import {
  addUserSetToBlock,
  addBackoffSetToBlock,
  addTypedSetToBlock,
  applyAllRecommendations as applyAllRunnerRecommendations,
  applyRecommendationToBlock,
  buildRunnerSwapTransition,
  buildSessionHistoryPayload,
  knownGyms,
  captureVisiblePrescriptions,
  carryForwardPlan,
  clearTargetParts,
  duplicateUnilateralSetInBlock,
  formatRest,
  hasUnfinishedSet,
  isManualLoadOverride,
  newRunnerSet,
  nextActionableBlockIndex,
  normaliseRunnerBlock,
  parseRunnerNumber,
  coarseJumpChip,
  patchRunnerSet,
  previousPerformanceSummary,
  removeRunnerSet,
  rpeFromRir,
  sessionSaveState,
  transitionChip,
  workingSetGuide,
} from '../lib/sessionRunnerModel.js';

// Teaching opens on a deliberate tap, so the panel + its derived content
// ride their own lazy chunk — boot logging weight is untouched.
const ExerciseHistorySheet = lazy(() => import('./ExerciseHistorySheet.jsx'));
const SetupNote = lazy(() => import('./SetupNote.jsx'));
const TeachingPanel = lazy(() => import('./TeachingPanel.jsx'));

export default function SessionRunner({ session, history = [], availableEquipment = [], plateConfig = null, draft = null, measurementConsent = false, preferences = null, appPrefs = null, gymPrefs = null, onSetRestPreset = null, onSetWarmupSkip = null, onSetSetupNote = null, studyEnrollment = null, participantId = null, onDraftChange, onSave, onCancel }){
  const unit = asUnit(appPrefs?.units);
  // Explanation verbosity comes from the training-policy preference; the
  // reference was previously undefined (a latent crash when explanations
  // exist on a recommendation).
  const explanationMode = appPrefs?.explanationMode || 'standard';
  const [historyFor,setHistoryFor]=useState(null);
  const [blocks,setBlocks]=useState(()=> session.blocks.map((b,i)=> normaliseRunnerBlock(b, history, draft?.blocks?.[i], i)));
  // Transient confirmation for the one-tap "apply all" fast-log path.
  const [applyAllNote,setApplyAllNote]=useState(null);
  const [note,setNote]=useState(()=> draft?.note || '');
  const [noteTags,setNoteTags]=useState(()=> draft?.noteTags || []);
  // Gym tag (Hevy-style): defaults to where you last trained.
  const gyms = useMemo(()=> knownGyms(history), [history]);
  const [gym,setGym]=useState(()=> draft?.gym ?? gyms[0] ?? '');
  const [clock,setClock]=useWorkoutClock(true);
  const [swapOpen,setSwapOpen]=useState(null);
  const [addMenuFor,setAddMenuFor]=useState(null);
  // RIR suggestion (never a silent observation): { bi, si, value, exerciseId }
  // set when a set completes with a measured RIR and the next row has none.
  // The suggestion writes NOTHING until the user confirms (Same/stepper) or
  // types in the field — Done alone never confirms it.
  const [rirSuggest,setRirSuggest]=useState(null);
  // Real user work, not plan prefill: both runners prefill reps/load from the
  // schedule, so "work would be lost" must count only what the user actually
  // did (completed/failed sets, typed edits, notes). Seeded from a restored
  // draft so a crash resume never loses the flag, and carried in the draft so
  // reload keeps it.
  const userEditedRef=useRef(Boolean(draft?.userEdited));
  const markUserEdited = ()=>{ userEditedRef.current = true; };
  const [qualityRating,setQualityRating]=useState(()=> draft?.quality || null);
  const [skipQuery,setSkipQuery]=useState('');
  // ── Gym Mode state ──
  // gymMode: focus mode (one block at a time). focusIdx drives it and resets
  // whenever the focused block completes. keypadOpen: which set row's load
  // numpad is open (null = closed) — long-press or the field's ✛ opens it.
  // Persisted choice wins (resume), else the More → Gym mode default.
  const [gymMode,setGymMode]=useState(()=> draft?.gymMode != null ? draft.gymMode === true : appPrefs?.focusDefault === true);
  // Mode-entry timing anchor (value-free: session/mode/timestamp only — no
  // loads, reps, RIR, targets or exercise content). Emitted on mount for the
  // starting mode and on every gym toggle, so per-mode first-set timing
  // measures from when THAT mode started, never from workout start. The
  // ref guard collapses StrictMode's dev double-mount into one anchor; a
  // genuine remount (e.g. resume after reload) is a new interval and emits.
  // Like session:start this needs only master telemetry consent — the
  // DERIVED interval additionally requires sessionTimings durations, so
  // nothing timed leaks when that refinement is off.
  const modeEnterEmittedRef=useRef(false);
  useEffect(()=>{
    if(modeEnterEmittedRef.current) return;
    modeEnterEmittedRef.current = true;
    try{ recordEvent('mode:enter', { sessionId: session.id, mode: gymMode ? 'gym' : 'standard' }); }catch{}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  // Voice dictation (hands-free logging): one shared recognizer; the block it
  // targets lives in a ref so results apply to the set being logged.
  const [dictating,setDictating]=useState(null);
  const dictatingRef=useRef(null);
  const voiceCtlRef=useRef(null);
  const blocksRef=useRef(blocks); blocksRef.current = blocks;
  const voiceSupportedInput = typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const toggleDictation = (bi)=>{
    if(!voiceSupportedInput) return;
    if(!voiceCtlRef.current){
      voiceCtlRef.current = createVoiceInput({
        onResult: (parsed)=>{
          const target = dictatingRef.current;
          const b = target != null ? blocksRef.current[target] : null;
          if(!b) return;
          if(!parsed){ announce('Could not read that. Say the load, then the reps — for example: sixty for eight.'); return; }
          const si = b.sets.findIndex(x=> !x.completed);
          const idx = si === -1 ? b.sets.length - 1 : si;
          const patch = {};
          if(parsed.weightKg != null) patch.weightKg = weightInputToKg(String(parsed.weightKg), unit);
          if(parsed.reps != null) patch.reps = String(parsed.reps);
          if(Object.keys(patch).length) updateSet(target, idx, patch);
          announce(`Set ${idx + 1} ${patch.weightKg != null ? `${fmtWeight(patch.weightKg, unit)} ` : ''}${patch.reps != null ? `${patch.reps} reps` : ''}`.trim());
        },
        onEnd: ()=> { dictatingRef.current = null; setDictating(null); },
        onError: ()=> { dictatingRef.current = null; setDictating(null); },
      });
    }
    if(dictatingRef.current === bi){ voiceCtlRef.current.stop(); dictatingRef.current = null; setDictating(null); return; }
    dictatingRef.current = bi;
    setDictating(bi);
    voiceCtlRef.current.start();
  };
  const [focusIdx,setFocusIdx]=useState(0);
  const [keypadOpen,setKeypadOpen]=useState(null);
  const announcedRestRef=useRef(null);
  const { rootRef, closeRef, trapTab } = useDialogA11y();
  const cancelBtnRef = useRef(null);
  const startedAtRef=useRef(draft?.startedAt || new Date().toISOString());
  const lastSetAtRef=useRef(draft?.lastSetAt || startedAtRef.current);
  const shownRecommendationRef=useRef(new Set());
  const dismissedRecommendationRef=useRef(new Set());
  // Exercises whose SHOWN prescription the user has since overwritten by hand.
  // Seeded from a restored draft so a reload keeps the flag, and used both to
  // stamp `prescriptionOverridden` on the saved block (history attribution) and
  // to suppress grading/personalisation on that exposure.
  const overrideRef=useRef(new Set((draft?.blocks || []).filter(b=> b?.prescriptionOverridden).map(b=> b.exerciseId)));
  // Stable per-set ids, unique within this runner instance and across reloads
  // (restored sets keep their own id; new ones use a fresh timestamp base).
  const setSeqRef=useRef(0);
  const makeSetId=()=> `${session.id}:set:${Date.now().toString(36)}:${(setSeqRef.current++).toString(36)}`;
  // When the substitution sheet was opened (for swap-time measurement). Stamp
  // on open; read + clear on commit. A commit without a stamp is still logged
  // (elapsedMs omitted) so the swap itself is never lost to a race.
  const swapOpenedAtRef=useRef(null);
  // Post-swap resume target: the REPLACEMENT block's index in the committed
  // array. A partial swap splits bi into [performed-original, replacement],
  // so resuming by the old index would focus the finished original block.
  // Resolved from the committed array by the swap's own stamp, never by
  // assuming the replacement landed at bi or bi+1.
  const swapResumeRef=useRef(null);
  // Load-keypad baseline: the keypad edits per keystroke without blur, so the
  // commit is measured at close against the value at open — still value-free.
  const keypadBaselineRef=useRef(null);
  // Load-keypad commit: the keypad edits per keystroke with no blur, so the
  // commit is measured at close against the value stashed at open.
  const openKeypad = (bi, si)=>{
    keypadBaselineRef.current = { bi, si, value: String(blocks[bi]?.sets?.[si]?.weightKg ?? '') };
    setKeypadOpen(`${bi}:${si}`);
  };
  const closeKeypad = ()=>{
    const base = keypadBaselineRef.current;
    keypadBaselineRef.current = null;
    setKeypadOpen(null);
    if(!base) return;
    const nowValue = String(blocks[base.bi]?.sets?.[base.si]?.weightKg ?? '');
    if(nowValue !== base.value){
      try{ recordEvent('load-field-commit', { sessionId:session.id, exerciseId:blocks[base.bi]?.exerciseId, setIndex:base.si, mode: gymMode ? 'gym' : 'standard' }); }catch{}
    }
  };

  // Shared Standard/Guided exit contract: ✕, Cancel and Escape all funnel
  // through one in-app confirmation when real work is logged. Declared before
  // the Escape effect below that drives it. Plan prefill never counts as work.
  const hasLoggedWork = runnerHasLoggedWork(blocks, userEditedRef.current);
  const { discardConfirmOpen, requestExit, keepEditing, confirmDiscard } = useWorkoutExit({
    hasLoggedWork,
    onCancel,
  });
  // Escape dismisses only the topmost layer — a stray Esc must never silently
  // destroy a workout with logged sets (a11y baseline: dialogs confirm before
  // destructive action). Exit and discard are one shared contract across
  // Standard and Guided: requestExit asks exactly once, then onCancel runs the
  // already-confirmed discard.
  useEffect(()=>{
    const onKey = (e)=>{
      if(e.key!=='Escape') return;
      if(swapOpen!==null){ setSwapOpen(null); return; }
      if(discardConfirmOpen){ keepEditing(); return; }
      requestExit();
    };
    window.addEventListener('keydown', onKey);
    return ()=> window.removeEventListener('keydown', onKey);
  }, [requestExit, swapOpen, discardConfirmOpen, keepEditing]);

  // Leaving the runner stops any queued speech.
  useEffect(()=> ()=> { try{ cancelSpeech(); }catch{} }, []);

  useEffect(()=>{ tracePhase('session-runner:open', ()=> {}, 'mount'); },[]);

  useWorkoutWakeLock(appPrefs?.wakeLock === true);

  // Shared rest-timer contract (same behaviour Guided gets, minus the 3-2-1
  // tick cues the standard runner never had; the spoken rest prompt below is
  // the standard runner's own voice-coach contract).
  const { restEndsAt, setRestEndsAt, restLabel, restExerciseId, restLeft, announcement: restAnnouncement, setAnnouncement: setRestAnnouncement, startRest: startRestCore } = useRestTimer({
    clock,
    initial: draft,
    soundOn: appPrefs?.soundCues !== false,
    spoken: preferences?.voiceCoach === true,
    expiryHaptic: 'restComplete',
    appAnnounce: true,
    tickCues: false,
  });

  const draftSnapshot = useMemo(()=> ({
      version: 1,
      session,
      blocks,
      note,
      noteTags,
      gym,
      gymMode,
      restEndsAt,
      restLabel,
      restExerciseId,
      startedAt:startedAtRef.current,
      lastSetAt:lastSetAtRef.current,
      userEdited: userEditedRef.current,
      quality: qualityRating || undefined,
  }), [blocks, note, noteTags, gym, gymMode, restEndsAt, restLabel, restExerciseId, qualityRating, session]);
  useWorkoutDraftPersistence(draftSnapshot, onDraftChange);

  // The comparative study runs once per history — it feeds the evidence
  // gates that decide whether any progression-model capability may apply.
  const study = useMemo(()=> runnerStudy(history), [history]);

  const startRest=(seconds,label,exerciseId=null)=>{
    const sec=Number(seconds)||0;
    startRestCore(seconds,label,exerciseId);
    if(sec<=0) return;
    setClock(Date.now());
    // Announce once, politely — the ticking countdown itself must not flood
    // screen readers (a11y baseline: live regions announce without flooding).
    // With the voice coach on, TTS carries the text and the global announcer
    // mirrors it marked spoken so the screen reader does not repeat it. Writing
    // the in-runner live region too would double-announce; voice off keeps the
    // single plain announcement there.
    if(appPrefs?.voiceCoach === true){
      const restText = `Rest ${formatRest(sec)} for ${label}.`;
      speak(restText, Number(appPrefs?.voiceRate) || 1);
      announce(restText, { key: 'rest-start', spoken: true });
    } else {
      setRestAnnouncement(`Rest started for ${label}: ${formatRest(sec)}.`);
    }
    if(appPrefs?.soundCues !== false) restStartCue();
    haptic('setComplete');
  };

  // ── Preferences. Two sources, two jobs: ──
  // appPrefs (store.preferences) owns session-wide behaviour: progression
  // policy, auto-rest, sound cues, voice coach, wake lock.
  // preferences (the onboarding payload) owns programme taste: liked/disliked
  // movements for substitutions.
  // NOTE: policy previously read `preferences` here — the onboarding object —
  // so the More → Training settings never reached standard sessions.
  const appPolicy = POLICY_ORDER.includes(appPrefs?.progressionPolicy) ? appPrefs.progressionPolicy : 'standard';
  // Gym Mode preference: auto-rest on completion (default on) and audio set
  // cues honour their own switches; gymMode defaults to the persisted opt-in.
  const audioCueOn = appPrefs?.soundCues !== false;

  // Recommendations and previous-performance lookups scan the full history;
  // compute them once per change instead of once per block per keystroke.
  const blockMeta = useMemo(()=> buildRunnerRecommendationMeta({
    blocks,
    history,
    dateISO:session.dateISO,
    plateConfig,
    study,
    studyEnrollment,
    policy:appPolicy,
    previousForExercise:(exerciseId)=> lastExerciseSets(history, exerciseId),
    deloadTargets:gymPrefs?.deloadTargets || null,
  }),[blocks,history,session.dateISO,plateConfig,study,studyEnrollment,appPolicy,gymPrefs?.deloadTargets]);

  // Exercise intelligence (P3.11): the progression trend for each lift in
  // this session — best e1RM per exposure, last four exposures, direction
  // only (no unit conversion needed at this boundary). Computed once per
  // history/blocks change, never per keystroke. Presentation over
  // analytics.strengthSeries; it never feeds a prescription.
  const exerciseTrends = useMemo(()=>{
    const map = new Map();
    for(const b of blocks){
      if(map.has(b.exerciseId)) continue;
      const pts = strengthSeries(history, b.exerciseId);
      if(!pts.length){ map.set(b.exerciseId, null); continue; }
      const byDate = new Map();
      for(const p of pts){
        const cur = byDate.get(p.dateISO) || 0;
        if(p.e1rm > cur) byDate.set(p.dateISO, p.e1rm);
      }
      const bests = [...byDate.entries()]
        .sort((a, c)=> String(a[0]).localeCompare(String(c[0])))
        .map(([, v])=> v)
        .slice(-4);
      if(bests.length < 2){ map.set(b.exerciseId, null); continue; }
      const delta = bests[bests.length - 1] - bests[0];
      const dir = delta > 1 ? '↑' : delta < -1 ? '↓' : '→';
      const word = dir === '↑' ? 'improving' : dir === '↓' ? 'down on earlier exposures' : 'steady';
      map.set(b.exerciseId, `${dir} ${word} across ${bests.length} exposures`);
    }
    return map;
  }, [blocks, history]);

  // Prospective evaluation record: persist the EXACT recommendation the user is
  // shown — the same blockMeta.recs value rendered on screen, carrying its
  // policy, confidence, uncertainty, evidence, study arm and any personal-
  // calibration adjustment — never a recomputed default-policy one. Recorded
  // once per exercise before the workout; consent-gated; stored separately from
  // training history. The ledger therefore always matches what was displayed.
  useEffect(()=>{
    for(const block of blocks){
      if(shownRecommendationRef.current.has(block.exerciseId)) continue;
      const recommendation = blockMeta.recs.get(block.exerciseId) || null;
      if(!recommendation) continue;
      shownRecommendationRef.current.add(block.exerciseId);
      const arm = blockMeta.assigned.get(block.exerciseId);
      recordEvent('recommendation:shown', { sessionId:session.id, exerciseId:block.exerciseId, assignedArm:arm ?? null });
      try{
        recordProspectiveRecommendation({
          block,
          recommendation,
          arm,
          history,
          session,
          participantId,
          measurementConsent,
        });
      }catch{}
    }
  },[blocks, blockMeta, history, session.id, session.dateISO, session.programId, session.programVersion, measurementConsent, participantId]);

  // First-visible capture. A prescription is frozen only when its block's
  // target is actually PRESENTED — every block in the standard runner (all are
  // on screen), or just the focused block in Gym Mode (later blocks are not
  // rendered yet). It is attached to the block and rides through the draft into
  // the saved history. Created at most once per block identity
  // (attachPrescription is a no-op when that prescriptionId is already there),
  // so set edits, rest timers, refresh and crash recovery cannot re-stamp it,
  // and a later engine/policy change cannot silently rewrite what was shown.
  // Only an explicit supersede (a swap) changes it.
  const visibleBlockIndexes = visiblePrescriptionIndexes({ gymMode, focusIdx, blockCount: blocks.length });
  useEffect(()=>{
    const shownAt = new Date().toISOString();
    setBlocks(prev=> captureVisiblePrescriptions({
      blocks:prev,
      visibleIndexes:visibleBlockIndexes,
      session,
      recommendations:blockMeta.recs,
      policy:appPolicy,
      shownAt,
      makeId:makeSetId,
    }));
  },[visibleBlockIndexes.join(','), blockMeta, session, appPolicy]);

  // Safety: aftercare after a painful exposure and technique/ROM cues read
  // from the last logged sets of each exercise. One memo for all blocks.
  // The max-effort check derives the target's proximity to failure from the
  // last logged RPE of that exercise (same prescription ≈ same proximity),
  // and only fires when the user opted in (maxEffortWarnings).
  const safetyMeta = useMemo(()=>{
    const aftercare=new Map(), technique=new Map(), maxEffort=new Map();
    for(const b of blocks){
      if(aftercare.has(b.exerciseId)) continue;
      const ac = painAftercareFor(b.exerciseId, history, { today: session.dateISO });
      const tp = techniquePromptFor(b.exerciseId, history);
      if(ac) aftercare.set(b.exerciseId, ac);
      if(tp) technique.set(b.exerciseId, tp);
      if(appPrefs?.maxEffortWarnings === true){
        const prev = lastExerciseSets(history, b.exerciseId);
        const rpes = (prev?.sets || []).map(s => Number(s.rpe)).filter(n => Number.isFinite(n) && n > 0);
        if(rpes.length){
          const targetRir = 10 - Math.max(...rpes);
          const warn = maxEffortWarning(targetRir, { enabled: true });
          if(warn) maxEffort.set(b.exerciseId, warn);
        }
      }
    }
    return { aftercare, technique, maxEffort };
  },[blocks,history,session.dateISO,appPrefs?.maxEffortWarnings]);

  const volume = useMemo(()=>{
    let total=0;
    for(const b of blocks) for(const s of b.sets){
      if(!s.completed || s.setType === 'warmup') continue;
      total += parseRunnerNumber(s.reps) * Math.max(0, parseRunnerNumber(s.weightKg) - parseRunnerNumber(s.assistedKg));
    }
    return Math.round(total);
  },[blocks]);
  const saveState = useMemo(()=> sessionSaveState(blocks), [blocks]);
  const { totalSets, completedSets, pendingSets, canSave, blocker:saveBlocker } = saveState;
  // Live pace vs the pre-session plan: estimated minutes left and finish time
  // from actual logging speed. Display-only — never telemetered.
  const pace = useMemo(()=>{
    try{
      const plannedMin = predictSessionDuration(blocks.map(b=> ({ exerciseId: b.exerciseId, supersetWith: b.supersetWith, sets: b.sets.length, restSec: b.restSec, warmups: effectiveWarmups(b, gymPrefs) })));
      return sessionPace({ startedAtMs: Date.parse(startedAtRef.current), nowMs: clock, completedSets, totalSets, plannedMin });
    }catch{ return null; }
  },[blocks, clock, completedSets, totalSets, gymPrefs]);
  const paceLabel = pace ? `About ${pace.remainingMin} minutes left, estimated finish ${new Date(pace.etaMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${pace.aheadBehind === 'ahead' ? ', ahead of plan' : pace.aheadBehind === 'behind' ? ', behind plan' : ''}` : null;

  // Gym Mode skip-to: index into the full block list for the first match.
  const skipTarget = useMemo(()=> skipTo(blocks, skipQuery), [blocks, skipQuery]);

  // "Apply all" is offered while at least one block is still un-started and
  // carries a usable engine prescription. Applying fills reps/loads, so the
  // strip retires itself — the confirmation note lives on its own line.
  const applyAllAvailable = useMemo(()=> blocks.some(b=>{
    if(b.sets.some(s=> s.completed || s.failed || s.skipped || String(s.reps).trim() !== '')) return false;
    const r = blockMeta.recs.get(b.exerciseId);
    return Boolean(r && ((r.load != null && r.load > 0) || (r.reps != null && String(r.reps).trim() !== '')));
  }), [blocks, blockMeta]);

  const updateSet = (bi, si, patch, { userEdit = true } = {})=>{
    if(userEdit) markUserEdited();
    // Guard against the rare stale-closure path (gesture completion after a
    // reorder): a set row that no longer exists must not resurrect as an edit
    // of the wrong row.
    if(!blocks[bi]?.sets?.[si]) return;
    const exerciseId = blocks[bi].exerciseId;
    if(userEdit && (patch.reps!==undefined || patch.weightKg!==undefined)){
      if(!dismissedRecommendationRef.current.has(bi)){
        dismissedRecommendationRef.current.add(bi);
        recordEvent('recommendation:dismissed', { sessionId:session.id, exerciseId, reason:'manual set edit' });
      }
      // A manual override is specifically replacing the SHOWN load, not merely
      // logging fewer reps against it (that is an honest attempt that may only
      // later grade as too-aggressive). Only a deviating weight marks the
      // prescription overridden so it is excluded from grading + personalising.
      if(patch.weightKg !== undefined){
        const shown = blockMeta.recs.get(exerciseId);
        if(isManualLoadOverride(patch.weightKg, shown)){
          overrideRef.current.add(exerciseId);
          // Policy versioning: the ledger must know this transition was
          // USER-decided, not engine-decided, so studies can separate the two.
          try{ markRecommendationOverride({ exerciseId, dueDateISO: session.dateISO }); }catch{}
        }
      }
    }
    const flagged = overrideRef.current.has(exerciseId);
    setBlocks(prev=> patchRunnerSet(prev, bi, si, patch, { prescriptionOverridden:flagged }));
  };
  // Value-free field commits: one event per committed edit (blur-and-changed),
  // never keystrokes, never entered values — session/exercise/set ids and
  // mode only.
  const logFieldCommit = (kind, exerciseId, setIndex)=>{
    try{ recordEvent(kind, { sessionId:session.id, exerciseId, setIndex, mode: gymMode ? 'gym' : 'standard' }); }catch{}
  };
  const commitProps = (kind, exerciseId, setIndex)=> ({
    onFocus: trackFieldFocus,
    onBlur: (e)=> { if(fieldCommitted(e)) logFieldCommit(kind, exerciseId, setIndex); },
  });
  // Explicit RIR confirmation: writes the suggested (or stepped) value as a
  // genuine user edit. This is the ONLY path by which a suggestion becomes
  // an observation — typing in the field is the other, via the normal
  // onChange. Steppers adjust AND confirm in one tap (the user acted on the
  // value deliberately); Done never calls this.
  const confirmRirSuggestion = (rirValue)=>{
    if(!rirSuggest) return;
    const { bi, si, exerciseId } = rirSuggest;
    const rpe = rpeFromRir(rirValue);
    if(rpe === '') return;
    updateSet(bi, si, { rpe }, { userEdit: true });
    try{ recordEvent('rir-suggestion-confirmed', { sessionId:session.id, exerciseId, setIndex:si, mode: gymMode ? 'gym' : 'standard' }); }catch{}
    setRirSuggest(null);
  };
  const completeSet = (bi,si)=>{
    const block=blocks[bi];
    const set=block?.sets?.[si];
    if(!set) return;
    const completing=!set.completed;
    updateSet(bi,si,{ completed: completing, doneAtMs: completing ? Date.now() : undefined });
    if(completing){
      const now=Date.now();
      recordEvent('complete-set', {
        sessionId:session.id,
        exerciseId:block.exerciseId,
        setIndex:si,
        // Stable set identity (value-free id, never workout content) so
        // friction metrics can tell a re-completed set from a new one.
        ...(set?.setId ? { setId: set.setId } : {}),
        mode: gymMode ? 'gym' : 'standard',
        elapsedMs:Math.max(0,now-Date.parse(lastSetAtRef.current)),
        sessionElapsedMs:Math.max(0,now-Date.parse(startedAtRef.current)),
      });
      lastSetAtRef.current=new Date(now).toISOString();
      if(audioCueOn){ try{ const ctx=new (window.AudioContext||window.webkitAudioContext)(); const o=ctx.createOscillator(); const g=ctx.createGain(); o.connect(g); g.connect(ctx.destination); o.frequency.value=880; g.gain.setValueAtTime(0.08, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime+0.18); o.start(); o.stop(ctx.currentTime+0.2); setTimeout(()=> ctx.close(), 300); }catch{} }
      // Carry-forward: prefill the next unfinished row with what you just did,
      // so between-set logging stays one tap (Done) per set for load and
      // reps — both flagged as non-user edits, exactly as before.
      // RIR is deliberately NOT carried: a carried RIR is a SUGGESTION, not
      // an observation, and silently persisting it would feed unmeasured
      // effort into progression, grading and coaching. Instead the next row
      // gets a one-tap suggestion bar (Same / − / +); only an explicit
      // confirm or a typed edit writes rpe. Done alone never confirms.
      const { nextIndex:nextIdx, carry, rirSuggestion } = carryForwardPlan(block, si);
      if(nextIdx !== -1 && Object.keys(carry).length) updateSet(bi,nextIdx,carry,{ userEdit: false });
      const suggested = rirSuggestion != null;
      if(suggested){
        setRirSuggest({ bi, si: nextIdx, value: rirSuggestion, exerciseId: block.exerciseId });
        try{ recordEvent('rir-suggestion-shown', { sessionId:session.id, exerciseId:block.exerciseId, setIndex:nextIdx, mode: gymMode ? 'gym' : 'standard' }); }catch{}
      }
      // One-thumb flow: the field you edit between sets is the NEXT set's
      // reps — with one exception. When that row is fully prefilled AND just
      // gained an RIR suggestion, there is nothing to type: auto-focusing
      // would pop the keyboard open only for the user to dismiss it before
      // tapping Same + Done. So the keyboard stays down and both actions are
      // one tap away; if the row still needs typing, focus lands as before.
      const nextSet = blocks[bi]?.sets?.findIndex((s,j)=> j>si && !s.completed);
      if(nextSet !== -1 && nextSet != null){
        const target = blocks[bi].sets[nextSet];
        // `blocks` is pre-carry state here: account for the prefill applied
        // above, or a carried row would still read as needing typing.
        const effReps = (nextSet===nextIdx && String(target.reps).trim()==='') ? set.reps : target.reps;
        const effLoad = (nextSet===nextIdx && String(target.weightKg).trim()==='') ? set.weightKg : target.weightKg;
        const needsTyping = String(effReps ?? '').trim()==='' || String(effLoad ?? '').trim()==='';
        const suggestionPending = suggested && nextSet === nextIdx;
        if(needsTyping || !suggestionPending){
          requestAnimationFrame(()=> {
            const el = rootRef.current?.querySelector(`input[aria-label="Reps set ${nextSet + 1}"]`);
            el?.focus({ preventScroll: false });
            el?.select?.();
          });
        }else if(document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)){
          document.activeElement.blur();
        }
      }
      // Auto-start the rest countdown unless the user turned it off
      // (preferences.autoRest, default on). Manual Start rest stays as override.
      // Supersets: the first half of a round goes straight to the partner (no
      // rest); finishing the round earns ONE rest — the longer of the pair's
      // two rests — then focus returns to the first exercise.
      const afterDone = blocks.map((b,i)=> i!==bi ? b : { ...b, sets: b.sets.map((x,j)=> j===si ? { ...x, completed: true } : x) });
      const step = supersetStep(afterDone, bi);
      if(step.focus != null){
        setFocusIdx(step.focus);
        if(!gymMode) requestAnimationFrame(()=> scrollIntoViewWithReducedMotion(rootRef.current?.querySelector(`#block-${step.focus}`), { behavior:'smooth', block:'start' }));
      }
      const restOf = (b)=> restForBlock(gymPrefs, b);
      const partnerBlock = step.focus != null ? blocks[step.focus] : null;
      const baseRest = step.rest === 'pair' ? pairRestSec(restOf(block), restOf(partnerBlock)) : restOf(block);
      const restName = step.rest === 'pair' ? `${EXERCISE_BY_ID[partnerBlock.exerciseId]?.name || partnerBlock.exerciseId} + ${EXERCISE_BY_ID[block.exerciseId]?.name || block.exerciseId}` : (EXERCISE_BY_ID[block.exerciseId]?.name || block.exerciseId);
      if(step.rest !== 'none' && preferences?.autoRest !== false && appPrefs?.autoRest !== false && hasUnfinishedSet(blocks,bi,si)) startRest(effortAdjustedRest(baseRest, { rir: set.rir, rpe: set.rpe, reps: set.reps, minReps: parseInt(String(block.reps ?? '').split(/[-–]/)[0], 10) || null }, { hasUserPreset: hasUserRestPreset(gymPrefs, block.exerciseId) || Boolean(block.restExact) }), restName, block.exerciseId);
    }else{
      // Undoing a completion is a correction, recorded as its own fact so
      // friction metrics can count undos without guessing from missing rows.
      // Carries the same stable set identity so the undo nets against the
      // completion instead of looking like a different set.
      try{ recordEvent('undo-set', { sessionId:session.id, exerciseId:block.exerciseId, setIndex:si, ...(block.sets?.[si]?.setId ? { setId: block.sets[si].setId } : {}), mode: gymMode ? 'gym' : 'standard' }); }catch{}
    }
  };
  const addSet = (bi)=>{
    markUserEdited();
    try{ recordEvent('add-set', { sessionId:session.id, exerciseId:blocks[bi]?.exerciseId, mode: gymMode ? 'gym' : 'standard' }); }catch{}
    setBlocks(prev=> prev.map((b,i)=> i!==bi ? b : addUserSetToBlock(b, makeSetId)));
  };
  // Push-style add-set menu: regular, drop-set or to failure — all three are
  // set types the runner, the export and the engine already understand.
  const addTypedSet = (bi, setType)=>{
    markUserEdited();
    try{ recordEvent('add-set', { sessionId:session.id, exerciseId:blocks[bi]?.exerciseId, mode: gymMode ? 'gym' : 'standard' }); }catch{}
    setBlocks(prev=> prev.map((b,i)=> i!==bi ? b : addTypedSetToBlock(b, setType, makeSetId)));
    setAddMenuFor(null);
  };
  // One-thumb adjustment for the set being logged: reps move in whole reps,
  // clamped at zero. The stepper carries the tap; the input stays typable.
  const adjustReps = (bi, si, delta)=>{
    const current = parseRunnerNumber(blocks[bi]?.sets?.[si]?.reps);
    updateSet(bi, si, { reps: String(Math.max(0, current + delta)) });
  };
  const addBackoffSet = (bi, loadKg)=>{
    markUserEdited();
    try{ recordEvent('add-set', { sessionId:session.id, exerciseId:blocks[bi]?.exerciseId, mode: gymMode ? 'gym' : 'standard' }); }catch{}
    setBlocks(prev=> prev.map((b,i)=> i!==bi ? b : addBackoffSetToBlock(b, loadKg, makeSetId)));
  };
  const duplicateUnilateral = (bi)=>{
    markUserEdited();
    try{ recordEvent('add-set', { sessionId:session.id, exerciseId:blocks[bi]?.exerciseId, mode: gymMode ? 'gym' : 'standard' }); }catch{}
    setBlocks(prev=> prev.map((b,i)=> i!==bi ? b : duplicateUnilateralSetInBlock(b, makeSetId)));
  };
  const removeSet = (bi,si)=>{
    const set = blocks[bi]?.sets?.[si];
    if(!set) return;
    markUserEdited();
    // A removed row is a correction too — record which kind vanished so the
    // friction stats can count deletions without inspecting content (which the
    // sanitizer would strip anyway).
    try{ recordEvent('remove-set', { sessionId:session.id, exerciseId:blocks[bi].exerciseId, setIndex:si, kind: set.origin==='user-added' ? 'user-added' : 'prescribed', mode: gymMode ? 'gym' : 'standard' }); }catch{}
    setRirSuggest(null); // row indexes shift — never point a suggestion at the wrong row
    setBlocks(prev=> prev.map((b,i)=> i!==bi ? b : removeRunnerSet(b, si)));
  };
  // Gym Mode: mark a set failed (attempted, didn't get the reps). Persisted as
  // `failed: true`, which the store already normalises.
  const markFailed = (bi,si)=>{
    if(!blocks[bi]?.sets?.[si]) return;
    updateSet(bi,si,{ failed: true, completed: false });
    try{ recordEvent('set:failed', { sessionId:session.id, exerciseId:blocks[bi].exerciseId, setIndex:si, ...(blocks[bi]?.sets?.[si]?.setId ? { setId: blocks[bi].sets[si].setId } : {}), mode: gymMode ? 'gym' : 'standard' }); }catch{}
    haptic('failedSet');
  };

  // Focus mode navigation: next block with an unfinished set, wrapping once.
  // Returns false when everything is done — the runner then shows all blocks.
  const focusModeNext = ()=>{
    setFocusIdx(idx=> nextActionableBlockIndex(blocks, idx));
  };
  // Reset to the first actionable block whenever focus mode turns on or the
  // focused block finishes (last set completed/failed).
  useEffect(()=>{
    if(!gymMode) return;
    const b = blocks[focusIdx];
    if(!b || b.sets.every(s=> s.completed || s.failed || s.skipped)) focusModeNext();
  }, [gymMode, focusIdx, blocks]);

  const swapBlock = (bi, option)=>{
    markUserEdited();
    const startedChoosing = swapOpenedAtRef.current;
    swapOpenedAtRef.current = null;
    const fromExerciseId = blocks[bi]?.exerciseId || null;
    // Identity stamp for THIS swap: buildBlock freezes substitutedAt from
    // nowISO, so the replacement is findable in the committed array even
    // after a partial split reshuffles indexes. Millisecond precision is
    // unique per human tap; the match also requires the new exercise id.
    const swapNowISO = new Date().toISOString();
    setBlocks(prev=>{
      const transition = buildRunnerSwapTransition({
        blocks:prev,
        index:bi,
        option,
        session,
        history,
        dateISO:session.dateISO,
        plateConfig,
        study,
        studyEnrollment,
        policy:appPolicy,
        nowISO:swapNowISO,
        makeId:makeSetId,
      });
      swapResumeRef.current = transition.replacementIndex;
      return transition.blocks;
    });
    setSwapOpen(null);
    setRirSuggest(null); // swapped exercise, fresh rows — stale suggestions must not linger
    // Resume inside the REPLACEMENT block (never the old index: a partial
    // split leaves the performed original at bi). Falls back to bi only when
    // no replacement was created (no-op or freeze-only swap). The index is
    // read INSIDE the frame callback: setBlocks updaters run at commit time,
    // so only post-paint is the committed array guaranteed visible.
    requestAnimationFrame(()=>{
      const resumeIdx = swapResumeRef.current;
      swapResumeRef.current = null;
      const focusIdx = Number.isInteger(resumeIdx) ? resumeIdx : bi;
      const container = rootRef.current?.querySelector(`#block-${focusIdx}`);
      scrollIntoViewWithReducedMotion(container, { behavior: 'smooth', block: 'nearest' });
      // React keeps input values on the property, not the attribute — read
      // .value so a prefilled-then-cleared field still counts as empty.
      const inputs = [...(container?.querySelectorAll('input[aria-label^="Reps set"]') || [])];
      const target = inputs.find(i=> String(i.value ?? '').trim()==='') || inputs[0];
      target?.focus({ preventScroll: true });
      target?.select?.();
    });
    // Swap time = sheet-open to commit; commit-without-open still logs the swap
    // itself (elapsedMs omitted) so the substitution is never lost to a race.
    try{
      recordEvent('swap-commit', {
        sessionId: session.id,
        from: fromExerciseId,
        to: option?.id || null,
        mode: gymMode ? 'gym' : 'standard',
        ...(startedChoosing != null ? { elapsedMs: Math.max(0, Date.now() - startedChoosing) } : {}),
      });
    }catch{}
  };

  const applyRecommendation=(bi,recommendation)=>{
    const block=blocks[bi];
    if(!block || !recommendation) return;
    setBlocks(prev=> prev.map((b,i)=> i!==bi ? b : applyRecommendationToBlock(b, recommendation)));
    dismissedRecommendationRef.current.add(bi);
    recordEvent('recommendation:accepted', { sessionId:session.id, exerciseId:block.exerciseId, via:'single' });
  };

  // One-tap "apply all": stamp every un-started block with its engine
  // prescription so the <20s logging path is zero extra taps. Deliberately
  // explicit rather than silent prefill — each acceptance still reaches the
  // recommendation ledger (same event shape as the per-block Use button),
  // so acceptance metrics stay honest. Blocks with sets already completed
  // or manually edited keep their values; blocks with no recommendation
  // (bodyweight baselines, insufficient evidence) are left untouched.
  const applyAllRecommendations=()=>{
    const result = applyAllRunnerRecommendations(blocks, blockMeta.recs);
    if(result.applied.length > 0){
      for(const item of result.applied){
        dismissedRecommendationRef.current.add(item.index);
        recordEvent('apply-all', { sessionId:session.id, exerciseId:item.exerciseId });
      }
      setBlocks(result.blocks);
      const applied = result.applied.length;
      setApplyAllNote(`Applied to ${applied} exercise${applied===1?'':'s'} — targets are a starting point, adjust freely.`);
      window.setTimeout(()=> setApplyAllNote(null), 6000);
    }
  };

  const toggleNoteTag=(id)=>{ markUserEdited(); setNoteTags(prev=> prev.includes(id) ? prev.filter(x=>x!==id) : [...prev,id]); };

  const save = ()=>{
    if(!canSave) return;
    tracePhase('session-runner:save', ()=> {}, 'begin');
    const nowISO = new Date().toISOString();
    const startedAt = startedAtRef.current;
    const payload = buildSessionHistoryPayload({
      session,
      blocks,
      availableEquipment,
      note,
      noteTags,
      gym,
      quality:qualityRating,
      startedAt,
      nowISO,
      gymPrefs,
    });
    traceEnd('session-runner:save', 'payload built');
    onSave(payload);
  };

  return (
    <div ref={rootRef} onKeyDown={trapTab} className="fixed inset-0 z-40 bg-bg flex flex-col pt-[env(safe-area-inset-top)]" role="dialog" aria-modal="true" aria-label={`Session — ${session.title}`}>
      <span className="sr-only" role="status" aria-live="polite">{restAnnouncement || `${completedSets} of ${totalSets} sets completed`}</span>
      {/* App-level announcer output lives in App's <LiveAnnouncer/>; this
          span keeps the in-runner completion notice. Rest minute marks are
          routed through the throttled announcer instead of per-second state. */}
      <div className="relative shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 border-b border-line bg-surface">
        <button ref={closeRef} onClick={requestExit} className="w-11 h-11 shrink-0 grid place-items-center rounded-full border border-line bg-surface2" aria-label="Close session">✕</button>
        <div className="min-w-0 flex-1 basis-36">
          <p className="text-sm font-bold leading-tight break-words">{session.title} • {session.dateISO}</p>
          {session.mode === 'short' && <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Short session</p>}
        </div>
        <div className="ml-auto flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          <button
            onClick={()=> {
              const next = !gymMode;
              setGymMode(next);
              try{ recordEvent('mode:enter', { sessionId: session.id, mode: next ? 'gym' : 'standard' }); }catch{}
            }}
            aria-pressed={gymMode}
            title={gymMode ? 'Gym mode: focus on — one exercise at a time' : 'Gym mode: focus off'}
            className={`min-h-11 min-w-11 grid place-items-center rounded-full border text-base ${gymMode ? 'bg-ink text-bg border-ink' : 'border-line bg-surface2'}`}
          ><svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M6.5 6.5v11M3.5 9.5v5M17.5 6.5v11M20.5 9.5v5M6.5 12h11" /></svg></button>
          <span className="text-xs font-bold px-2 py-1 rounded-full bg-surface2 border border-line tabular-nums whitespace-nowrap">{completedSets}/{totalSets} · {fmtWeight(volume, unit)}</span>
          {pace && (
            <span className="text-xs font-bold px-2 py-1 rounded-full bg-surface2 border border-line tabular-nums whitespace-nowrap" aria-label={paceLabel} title={paceLabel}>≈{pace.remainingMin} min left</span>
          )}
        </div>
        <div aria-hidden className="ascent-track absolute inset-x-0 bottom-0 h-1.5" style={{ borderRadius: 0 }}>
          <div className="ascent-fill bar-anim" style={{ transform: `scaleX(${totalSets ? completedSets/totalSets : 0})` }} />
        </div>
      </div>

      <div className="flex-1 overflow-auto px-4 pt-5 pb-6 space-y-3 max-w-3xl w-full mx-auto">
        {gymMode && (
          <div className="rounded-xl bg-surface2 px-3 py-2 flex items-center gap-2">
            <span className="text-xs"><strong>Focus mode:</strong> one exercise at a time. Swipe a row right to complete it, left to mark it failed, or long-press it to open the load keypad.</span>
          </div>
        )}

        {getDayNote(gymPrefs, session) && (
          <p className="rounded-xl border border-line bg-surface px-3 py-2.5 text-xs flex items-start gap-2" data-testid="runner-day-note">
            <span><strong>Day note:</strong> {getDayNote(gymPrefs, session)}</span>
          </p>
        )}

        {/* One-tap engine targets: the <20s logging path — one tap stamps the
            whole session with the prescription, still counted as explicit
            acceptances in the evidence ledger. Hidden once any set is logged. */}
        {applyAllAvailable && (
          <div className="rounded-xl border border-line bg-surface px-3 py-2 flex items-center gap-2">
            <span className="text-xs flex-1 min-w-0"><strong>Engine targets ready</strong> — one tap fills every un-started exercise with this week's prescription.</span>
            <button onClick={applyAllRecommendations} className="btn btn-primary shrink-0 min-h-11 rounded-lg px-3 text-xs font-bold">Apply all</button>
          </div>
        )}
        {applyAllNote && <p role="status" className="text-[11px] font-semibold text-success px-1 -mt-2">✓ {applyAllNote}</p>}

        {gymMode && (
          <div role="search">
            <input
              type="search"
              value={skipQuery}
              onChange={e=> setSkipQuery(e.target.value)}
              placeholder="Skip to exercise…"
              aria-label="Skip to exercise"
              className="w-full min-h-11 rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm"
            />
            {skipQuery && (
              skipTarget ? (
                <button
                  onClick={()=>{ setSkipQuery(''); setFocusIdx(skipTarget.blockIndex); scrollIntoViewWithReducedMotion(document.getElementById(`block-${skipTarget.blockIndex}`), { behavior:'smooth', block:'start' }); }}
                  className="mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs hover:border-ink3"
                >
                  Jump to <strong>{EXERCISE_BY_ID[blocks[skipTarget.blockIndex]?.exerciseId]?.name || blocks[skipTarget.blockIndex]?.exerciseId}</strong>
                  {skipTarget.blockIndex !== focusIdx ? ' (next unfinished set highlighted)' : ''}
                </button>
              ) : (
                <p className="mt-1.5 text-[11px] text-ink3 px-1">No exercise in this session matches “{skipQuery}”.</p>
              )
            )}
          </div>
        )}

        {blocks.map((b,bi)=>{
          const ex=EXERCISE_BY_ID[b.exerciseId];
          if(gymMode && bi !== focusIdx) return null;
          const prev=blockMeta.prevs.get(b.exerciseId) || null;
          // Loaded lifts (barbell/dumbbell/machine/cable) AND weightable bodyweight
          // moves get a load field + keypad; `ex.supportsWeighted` alone is false
          // for nearly every barbell/machine lift (see takesExternalLoad).
          const supportsWeighted=takesExternalLoad(ex);
          const supportsAssisted=ex?.supportsAssisted;
          const recommendation=blockMeta.recs.get(b.exerciseId) || null;
          const clearTarget = clearTargetParts(recommendation, b, unit);
          const guide = workingSetGuide(b, recommendation);
          const prevSummary = prev ? previousPerformanceSummary(prev, unit) : null;
          const goalText = prevSummary && prevSummary.totalReps > 0 ? `beat ${prevSummary.totalReps} total reps` : 'set your baseline';
          const changeChip = transitionChip(recommendation, prevSummary, unit);
          // Swap sheet honours the user's liked/disliked movements, and never
          // offers a swap back to the original lift — A→B→A loops would erase
          // the substitution audit trail. Top 4 after the origin filter, so a
          // declared alternative that is the swap origin never costs a slot.
          const swapOrigin = b.substitutionFrom || null;
          const options = swapOpen===bi ? substitutionOptions(b.exerciseId,{
            availableEquipment, history, limit:5,
            preferredExerciseIds: preferences?.preferredExerciseIds || [],
            dislikedExerciseIds: preferences?.dislikedExerciseIds || [],
          }).filter(o=> o.id && o.id!==swapOrigin).slice(0,4) : [];
          return (
            <div key={`${b.exerciseId}-${bi}`} id={`block-${bi}`} className={`rounded-xl border bg-surface p-3 space-y-2 ${gymMode && skipQuery && skipTarget?.blockIndex === bi ? 'border-ink ring-2 ring-ink/30' : 'border-line'}`}>
              {/* Phone: actions wrap to their own row so the prescription text
                  keeps the width (it was crushed to one word per line). */}
              <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
                <ExerciseIllustration exerciseId={b.exerciseId} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{ex?.name || b.exerciseId} {b.unilateral ? <span className="text-xs font-semibold text-ink3">(per side — L/R)</span> : null}</p>
                  {(()=>{ const pi = supersetPartner(blocks, bi); if(pi == null) return null;
                    const letter = bi < pi ? 'A' : 'B';
                    const round = Math.min(b.sets.length, b.sets.filter(x=> x.completed || x.failed).length + 1);
                    return <p data-testid="superset-badge" className="mt-0.5 text-[11px] font-bold text-ink2"><span className="px-1.5 py-0.5 rounded-full bg-ink text-bg tabular-nums">{letter}{round}</span> Superset with {EXERCISE_BY_ID[blocks[pi].exerciseId]?.name || blocks[pi].exerciseId} · one rest after the pair</p>; })()}

                  {/* One clear target */}
                  <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                    <span className="text-lg font-black tabular-nums leading-none">{clearTarget.text}</span>
                    {recommendation && <button onClick={()=> applyRecommendation(bi,recommendation)} className="relative min-h-11 min-w-11 px-2 text-[10px] font-bold underline underline-offset-2 shrink-0 before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']">Use</button>}
                    <Suspense fallback={null}><TeachingPanel exerciseId={b.exerciseId} variant="inline" /></Suspense>
                  </div>
                  {/* Target · range · effort — visible on every set row of the
                      block while it is being logged. The effort text restates
                      the engine's own room rule; it prescribes nothing new. */}
                  {(guide.rangeText || guide.recReps) && (
                    <p className="text-[11px] text-ink3 mt-1 tabular-nums">
                      {guide.rangeText && <span>range {guide.rangeText}</span>}
                      {guide.rangeText && guide.recReps ? ' · ' : ''}
                      {guide.recReps && <span>this week {guide.recReps} reps</span>}
                      {guide.rangeText || guide.recReps ? ' · ' : ''}
                      <span>{guide.effortText}</span>
                    </p>
                  )}
                  {(()=>{ const cj = coarseJumpChip(recommendation, kg=> fmtWeight(kg, unit)); return cj ? (
                    <p data-testid="coarse-jump-chip" title={cj.detail} className="mt-1 inline-flex items-center min-h-11 rounded-full bg-surface2 px-3 text-[11px] font-bold text-ink2">↔ {cj.label}</p>
                  ) : null; })()}
                  {/* Plate check lives ON the set row, not in a disclosure: a
                      barbell user must see the exact stack they are about to
                      build without leaving the row. One compact line, only
                      when the engine computed a plate load for this target. */}
                  {recommendation?.plateLoad && (
                    <p className="text-[11px] mt-1 rounded-lg bg-surface2 px-2 py-1 text-ink2 leading-snug tabular-nums">
                      🏋️ {recommendation.plateLoad.exact
                        ? `${fmtWeight(recommendation.plateLoad.loadKg, unit)} exact`
                        : `${fmtWeight(recommendation.plateLoad.targetKg, unit)} → ${fmtWeight(recommendation.plateLoad.loadKg, unit)} (${recommendation.plateLoad.direction})`}
                      {' '}· per side: {formatPlateStack(recommendation.plateLoad.platesPerSide)}
                    </p>
                  )}
                  {safetyMeta.aftercare.get(b.exerciseId) && (
                    <p role="status" className="text-[11px] mt-1 rounded-lg border border-review/40 bg-reviewsoft px-2 py-1.5 text-ink2 leading-snug">
                      ⚠️ {safetyMeta.aftercare.get(b.exerciseId).message}
                    </p>
                  )}
                  {!safetyMeta.aftercare.get(b.exerciseId) && safetyMeta.technique.get(b.exerciseId) && (
                    <p className="text-[11px] mt-1 text-ink3 leading-snug">
                      🎯 {safetyMeta.technique.get(b.exerciseId).message}
                    </p>
                  )}
                  {safetyMeta.maxEffort.get(b.exerciseId) && (
                    <p role="status" className="text-[11px] mt-1 rounded-lg bg-surface2 px-2 py-1.5 text-ink2 leading-snug">
                      💪 {safetyMeta.maxEffort.get(b.exerciseId).title}. {safetyMeta.maxEffort.get(b.exerciseId).action}
                    </p>
                  )}
                  <p className="text-[11px] text-ink3 mt-1">
                    {prevSummary
                      ? <>Previous: {prevSummary.summary} · {prev.dateISO}{exerciseTrends.get(b.exerciseId) ? ` · trend: ${exerciseTrends.get(b.exerciseId)}` : ''} · <span className="font-bold text-ink">Goal:</span> {goalText}</>
                      : <>No history yet — start light and set your baseline.</>}
                  </p>
                  <Suspense fallback={null}><SetupNote exerciseId={b.exerciseId} name={ex?.name || b.exerciseId} gymPrefs={gymPrefs} history={history} onSave={onSetSetupNote} className="mt-1" /></Suspense>
                  {prev && <button type="button" onClick={()=> setHistoryFor(historyFor === bi ? null : bi)} aria-expanded={historyFor === bi} className="min-h-11 text-xs font-bold px-3 rounded-full border border-line bg-surface2 self-start">History</button>}
                  {historyFor === bi && (
                    <Suspense fallback={null}>
                      <ExerciseHistorySheet exerciseId={b.exerciseId} name={ex?.name || b.exerciseId} history={history} unit={unit} onClose={()=> setHistoryFor(null)} inline />
                    </Suspense>
                  )}
                  {needsWorkingWeight({ block: b, history, recommendation, takesLoad: supportsWeighted }) && (
                    <WorkingWeightFinder exerciseId={b.exerciseId} targetReps={b.reps} unit={unit} plateConfig={plateConfig}
                      onUse={(kg)=> {
                        b.sets.forEach((_,si)=> updateSet(bi, si, { weightKg: kg }));
                        const ramp = warmupsFromFoundLoad({ exerciseId: b.exerciseId, loadKg: kg, targetReps: b.reps });
                        setBlocks(prev=> prev.map((x,i)=> i!==bi ? x : { ...x, warmups: ramp }));
                      }} />
                  )}

                  <details className="mt-1.5">
                    <summary className="min-h-11 text-[11px] text-ink3 cursor-pointer select-none">Details & rationale</summary>
                    <div className="mt-1 space-y-0.5 text-[11px] text-ink3">
                      {(changeChip || recommendation?.reason) && (
                        <p>{changeChip && <span className="font-bold text-success">{changeChip}</span>}{recommendation ? <span>{changeChip ? ' — ' : ''}{recommendation.explanation?.[explanationMode] || recommendation.reason}</span> : null}</p>
                      )}
                      {ex?.cues?.[0] && <p>Cue: {ex.cues[0]}</p>}
                      {b.warmups?.length ? (warmupsSkipped(gymPrefs, b.exerciseId)
                        ? <p>Warm-ups skipped for this lift.</p>
                        : <p>Warm-ups: {b.warmups.map(w=> `${w.reps}×${w.weightKg||'bw'}${w.note?` (${w.note})`:''}`).join(' • ')}</p>) : null}
                      {b.warmups?.length && onSetWarmupSkip ? <button type="button" data-testid={`warmup-skip-${b.exerciseId}`} aria-pressed={warmupsSkipped(gymPrefs, b.exerciseId)} onClick={()=> onSetWarmupSkip(b.exerciseId, !warmupsSkipped(gymPrefs, b.exerciseId))} className="min-h-11 text-xs font-bold px-3 rounded-full border border-line bg-surface2">{warmupsSkipped(gymPrefs, b.exerciseId) ? 'Bring warm-ups back' : 'Always skip warm-ups for this lift'}</button> : null}
                    {b.restSec ? <p>Rest {formatRest(b.restSec)} · load hint: {b.loadHint || '—'}</p> : null}
                      {b.why && <p className="italic">Prescribed: {b.why}</p>}
                      {recommendation?.confidence && <p>{confidenceLanguage(recommendation.confidence.band, recommendation.confidence.band === 'high' ? 'repeated performance at this load supports the prescription' : recommendation.confidence.band === 'medium' ? 'your recent sessions show a consistent pattern' : 'few comparable sessions so far — this is a cautious estimate')}</p>}
                      {b.substitutionReason && <p className="italic">Swap rationale: {b.substitutionReason}</p>}
                    </div>
                  </details>
                </div>
                <div className="flex gap-1.5 flex-wrap w-full sm:w-auto sm:shrink-0 sm:justify-end sm:max-w-[190px]">
                  {b.restSec ? <button onClick={()=> startRest(restForBlock(gymPrefs, b), ex?.name || b.exerciseId, b.exerciseId)} className="relative min-h-11 text-xs font-bold px-3 py-1.5 rounded-full border border-line bg-surface2 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']">Start rest</button> : null}
                  {voiceSupportedInput && (
                    <button onClick={()=> toggleDictation(bi)} aria-pressed={dictating===bi} aria-label="Dictate a set" title="Dictate a set — say the load, then the reps"
                      className={`relative min-h-11 min-w-11 grid place-items-center text-xs font-bold px-3 py-1.5 rounded-full border before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] ${dictating===bi ? 'bg-ink text-bg border-ink' : 'border-line bg-surface2'}`}><svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" /></svg></button>
                  )}
                  <button onClick={()=> { if(swapOpen!==bi){ swapOpenedAtRef.current = Date.now(); try{ recordEvent('swap-open', { sessionId:session.id, exerciseId:blocks[bi]?.exerciseId, mode: gymMode ? 'gym' : 'standard' }); }catch{} } setSwapOpen(swapOpen===bi ? null : bi); }} aria-expanded={swapOpen===bi} className="text-xs font-bold px-3 py-1.5 rounded-full border border-line bg-surface2 min-h-11">Swap</button>
                  <div className="relative">
                    <button type="button" onClick={()=> setAddMenuFor(addMenuFor===bi ? null : bi)} aria-expanded={addMenuFor===bi} aria-haspopup="menu" className="text-xs font-bold px-3 py-1.5 rounded-full bg-ink text-bg min-h-11">+ Set</button>
                    {addMenuFor===bi && (
                      <div role="menu" aria-label="Add set" className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-line bg-surface p-1 shadow-lg">
                        <button type="button" role="menuitem" onClick={()=> addTypedSet(bi, '')} className="w-full text-left min-h-11 px-3 rounded-lg text-xs font-bold hover:bg-surface2">Add regular set</button>
                        <button type="button" role="menuitem" onClick={()=> addTypedSet(bi, 'drop')} className="w-full text-left min-h-11 px-3 rounded-lg text-xs font-bold hover:bg-surface2">Add drop-set</button>
                        <button type="button" role="menuitem" onClick={()=> addTypedSet(bi, 'failure')} className="w-full text-left min-h-11 px-3 rounded-lg text-xs font-bold hover:bg-surface2">Add set to failure</button>
                      </div>
                    )}
                  </div>
                  {b.unilateral ? <button onClick={()=> duplicateUnilateral(bi)} className="text-xs font-bold px-3 py-1.5 rounded-full border border-line bg-surface2 min-h-11">+ other side</button> : null}
                </div>
              </div>

              {swapOpen===bi && (
                <div className="rounded-lg bg-surface2 p-2.5 space-y-2" aria-label="Exercise substitutions">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold">Equipment-aware alternatives</p>
                    <button onClick={()=> setSwapOpen(null)} className="text-xs text-ink3 underline">Close</button>
                  </div>
                  <p className="text-[11px] text-ink3">Choose a close movement that matches your kit. Unfinished rows use the alternative’s previous performance when available.</p>
                  {options.length ? options.map(option=> (
                    <button key={option.id} onClick={()=> swapBlock(bi,option)} className="w-full text-left rounded-lg border border-line bg-surface px-3 py-2 flex items-center gap-2 hover:border-ink3">
                      <span className="min-w-0"><span className="block text-xs font-bold break-words">{option.name}</span><span className="block text-[11px] text-ink3 truncate">{option.reason} · {option.equipment.join(', ')}</span></span>
                      <span className="ml-auto text-[10px] font-bold text-ink3 shrink-0">Use</span>
                    </button>
                  )) : <p className="text-xs text-ink3">No matching alternative for the selected kit.</p>}
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-ink3 px-1">
                  <span className="flex items-center gap-1" aria-hidden><span>#</span><span className="col-span-2">Load {unit}</span></span>
                  <span className="sm:hidden normal-case font-semibold flex items-center">RIR = reps left in the tank<JargonHelp term="RIR" /></span>
                </div>
                <div className="hidden sm:grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)_64px_42px_auto_26px] gap-1.5 text-[10px] font-bold uppercase tracking-wider text-ink3 px-1">
                  <span>#</span><span>Load {unit}</span><span>Reps</span><span className="flex items-center normal-case">RIR<JargonHelp term="RIR" /></span><span>{b.unilateral?'L/R':''}</span><span>Done</span><span></span>
                </div>
                {(()=>{ const adv = supportsWeighted ? nextSetAdvice(b, { equipment: ex?.equipment?.[0] || 'machine', config: plateConfig }) : null; return adv ? (
                  <div data-testid="next-set-advice" role="status" className="flex items-center gap-2 flex-wrap rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink2">
                    {adv.direction === 'hold' ? (
                      <span className="min-w-0 flex-1">{adv.reason} Keep {fmtWeight(adv.loadKg, unit)} and add reps instead.</span>
                    ) : (<>
                    <span className="min-w-0 flex-1">{adv.reason} Next set: {adv.direction === 'down' ? 'a bit lighter' : 'a bit heavier'} — {fmtWeight(adv.loadKg, unit)}?</span>
                    <button type="button" onClick={()=> updateSet(bi, adv.setIndex, { weightKg: String(adv.loadKg) })} className="min-h-11 min-w-11 px-3 rounded-full border border-ink text-xs font-bold">Use {fmtWeight(adv.loadKg, unit)}</button>
                    {adv.applyIndexes && adv.applyIndexes.length > 1 && (
                      <button type="button" data-testid="next-set-advice-all" onClick={()=> adv.applyIndexes.forEach(i=> updateSet(bi, i, { weightKg: String(adv.loadKg) }))} className="min-h-11 min-w-11 px-3 rounded-full border border-line text-xs font-bold">Use for all {adv.applyIndexes.length} remaining</button>
                    )}
                    </>)}
                  </div>
                ) : null; })()}
                {(()=>{ const stop = stopEarlyAdvice(b); return stop ? (
                  <div data-testid="stop-early-advice" role="status" className="flex items-center gap-2 flex-wrap rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink2">
                    <span className="min-w-0 flex-1">{stop.reason} Fine to stop this lift here.</span>
                    <button type="button" onClick={()=> [...stop.pendingIndexes].reverse().forEach(i=> removeSet(bi, i))} className="min-h-11 min-w-11 px-3 rounded-full border border-ink text-xs font-bold">Drop {stop.pendingIndexes.length} remaining {stop.pendingIndexes.length===1?'set':'sets'}</button>
                  </div>
                ) : null; })()}
                {(()=>{ const lr = onSetRestPreset ? longerRestAdvice(b, { restSec: restPresetFor(gymPrefs, b.exerciseId, b.restSec) || b.restSec, hasUserPreset: hasUserRestPreset(gymPrefs, b.exerciseId) }) : null; return lr ? (
                  <div data-testid="longer-rest-advice" role="status" className="flex items-center gap-2 flex-wrap rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink2">
                    <span className="min-w-0 flex-1">{lr.reason}</span>
                    <button type="button" onClick={()=> onSetRestPreset(b.exerciseId, lr.seconds)} className="min-h-11 min-w-11 px-3 rounded-full border border-ink text-xs font-bold">Rest {lr.seconds} s for this lift</button>
                  </div>
                ) : null; })()}
                {(()=>{ const sr = onSetRestPreset ? shorterRestAdvice(b, { restSec: restPresetFor(gymPrefs, b.exerciseId, b.restSec) || b.restSec, hasUserPreset: hasUserRestPreset(gymPrefs, b.exerciseId) }) : null; return sr ? (
                  <div data-testid="shorter-rest-advice" role="status" className="flex items-center gap-2 flex-wrap rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink2">
                    <span className="min-w-0 flex-1">{sr.reason}</span>
                    <button type="button" onClick={()=> onSetRestPreset(b.exerciseId, sr.seconds)} className="min-h-11 min-w-11 px-3 rounded-full border border-ink text-xs font-bold">Rest {sr.seconds} s for this lift</button>
                  </div>
                ) : null; })()}
                {(()=>{ const extra = extraSetAdvice(b); return extra ? (
                  <div data-testid="extra-set-advice" role="status" className="flex items-center gap-2 flex-wrap rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink2">
                    <span className="min-w-0 flex-1">{extra.reason}</span>
                    <button type="button" onClick={()=> addSet(bi)} className="min-h-11 min-w-11 px-3 rounded-full border border-ink text-xs font-bold">Add 1 set</button>
                  </div>
                ) : null; })()}
                {(()=>{ const bo = supportsWeighted ? backoffSetAdvice(b, { equipment: ex?.equipment?.[0] || 'machine', config: plateConfig }) : null; return bo ? (
                  <div data-testid="backoff-set-advice" role="status" className="flex items-center gap-2 flex-wrap rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink2">
                    <span className="min-w-0 flex-1">{bo.reason}</span>
                    <button type="button" onClick={()=> addBackoffSet(bi, bo.loadKg)} className="min-h-11 min-w-11 px-3 rounded-full border border-ink text-xs font-bold">Add back-off set</button>
                  </div>
                ) : null; })()}
                {(()=>{ const nt = nextTimePreview(b, { exerciseId: b.exerciseId, history, dateISO: session?.dateISO, plateConfig }); return nt ? (
                  <div data-testid="next-time-preview" role="status" className="rounded-lg bg-surface2 px-3 py-2 text-[11px] text-ink2">
                    <span className="font-bold text-ink">Next time: {nt.label}.</span>{nt.deltaLabel ? <span data-testid="next-time-delta" data-change={nt.change} className="ml-1 inline-block rounded-full border border-line px-2 py-0.5 font-bold text-ink">{nt.deltaLabel}</span> : null} {nt.reason}
                  </div>
                ) : null; })()}
                {b.sets.map((s,si)=> (
                  <SetRow
                    key={si}
                    block={b}
                    blockIndex={bi}
                    set={s}
                    setIndex={si}
                    sessionId={session.id}
                    gymMode={gymMode}
                    unit={unit}
                    supportsWeighted={supportsWeighted}
                    rirSuggest={rirSuggest}
                    confirmRirSuggestion={confirmRirSuggestion}
                    updateSet={updateSet}
                    adjustReps={adjustReps}
                    completeSet={completeSet}
                    markFailed={markFailed}
                    removeSet={removeSet}
                    openKeypad={openKeypad}
                    commitProps={commitProps}
                  />
                ))}
                {(supportsAssisted || b.unilateral) && b.sets.length>0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {supportsAssisted && <label className="text-[11px]">Assisted {unit} off (all sets) <WeightInput value={b.sets[0]?.assistedKg||''} unit={unit} onChange={v=> { setBlocks(prev=> prev.map((blk,idx)=> idx!==bi?blk:{...blk, sets: blk.sets.map(x=> ({...x, assistedKg:v}))})); }} inputMode="decimal" placeholder={unit === 'lb' ? 'e.g. 20' : 'e.g. 10'} className="ml-1 min-h-11 rounded-lg border border-line bg-surface2 px-2 py-1 text-xs w-20" /></label>}
                    <label className="text-[11px]">ROM (all sets) <input value={b.sets[0]?.rom||''} onChange={e=> { const v=e.target.value; setBlocks(prev=> prev.map((blk,idx)=> idx!==bi?blk:{...blk, sets: blk.sets.map(x=> ({...x, rom:v}))})); }} placeholder="full / partial" className="ml-1 min-h-11 rounded-lg border border-line bg-surface2 px-2 py-1 text-xs w-24" /></label>
                  </div>
                )}
                {!b.sets.length && <p className="text-xs text-ink3">No sets — add one.</p>}
              </div>

              {keypadOpen && keypadOpen.startsWith(`${bi}:`) && (
                <LoadNumpad
                  value={b.sets[Number(keypadOpen.split(':')[1])]?.weightKg || ''}
                  onChange={(v)=> updateSet(bi, Number(keypadOpen.split(':')[1]), { weightKg: v })}
                  onClose={closeKeypad}
                  equipment={ex?.equipment?.[0] || 'barbell'}
                  plateConfig={plateConfig}
                  exerciseName={ex?.name || b.exerciseId}
                  unit={unit}
                />
              )}
            </div>
          );
        })}

        {gymMode && (
          <div className="flex gap-2">
            <button onClick={focusModeNext} className="btn btn-secondary flex-1 min-h-12 rounded-lg">Next exercise →</button>
            {!blocks[focusIdx] || blocks[focusIdx].sets.every(s=> s.completed || s.failed || s.skipped) ? null : (
              <button onClick={()=>{ const act = blocks[focusIdx].sets.findIndex(s=> !s.completed && !s.failed && !s.skipped); if(act !== -1) completeSet(focusIdx, act); }} className="btn btn-primary min-h-12 rounded-lg px-4">Complete next set</button>
            )}
          </div>
        )}

        <SessionSummary
          note={note}
          noteTags={noteTags}
          qualityRating={qualityRating}
          gym={gym}
          gyms={gyms}
          onGymChange={(value)=>{ markUserEdited(); setGym(value); }}
          onNoteChange={(value)=>{ markUserEdited(); setNote(value); }}
          onToggleNoteTag={toggleNoteTag}
          onQualityToggle={(id)=>{ markUserEdited(); setQualityRating(q=> q===id ? null : id); }}
        />

      </div>

      {/* Rest countdown and the save action live outside the scroll area: in a
          long session both used to sit below the fold, so finishing a workout
          meant scrolling past every block to find Save. */}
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
              voiceRate={Number(appPrefs?.voiceRate) || 1}
            />
          )}
          {saveBlocker && <p className="text-[11px] leading-snug text-review bg-reviewsoft border border-review/30 rounded-lg px-2.5 py-1.5">{saveBlocker}</p>}
          {/* Exit is one shared contract across Standard and Guided: any
              logged work asks exactly once in the inline bar below (rule 3:
              the runner is already a dialog, so no second modal), and
              confirming runs the already-confirmed discard in App. */}
          {discardConfirmOpen ? (
            <RunnerConfirmBar
              title="Discard this workout?"
              description={`${completedSets}/${totalSets} sets logged. Discarding cannot be undone.`}
              confirmLabel="Discard"
              cancelLabel="Keep editing"
              destructive
              fallbackFocusRef={cancelBtnRef}
              onConfirm={confirmDiscard}
              onCancel={keepEditing}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <button ref={cancelBtnRef} onClick={requestExit} className="btn btn-secondary min-h-11 rounded-lg px-4">Cancel</button>
              <button onClick={save} disabled={!canSave} className="btn btn-primary flex-1 min-h-11 rounded-lg disabled:opacity-40">Save session</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
