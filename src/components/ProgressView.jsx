import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import JargonHelp from './JargonHelp.jsx';
import { useDialogs } from './Dialog.jsx';
import { sessionsByDay, monthGrid, shiftMonth } from '../lib/trainingCalendar.js';
import { buildQuickSession } from '../lib/quickWorkout.js';
import { deriveXp } from '../lib/xp.js';
const CoachPanel = lazy(() => import('./CoachPanel.jsx'));
const HistoryEditSheet = lazy(() => import('./HistoryEditSheet.jsx'));
const BodyweightCard = lazy(() => import('./BodyweightCard.jsx'));
const LiftGoalsCard = lazy(() => import('./LiftGoalsCard.jsx'));
const WeeklyVolumeCard = lazy(() => import('./WeeklyVolumeCard.jsx'));
const RecordsWall = lazy(() => import('./RecordsWall.jsx'));

// The check-in channel's user-facing line: plain “what the trend says”
// wording, honest about direction AND about absence. Not a component — so
// the exact phrasing is assertable without a DOM.
function readinessTrendLine(read){
  if(read?.available){
    return `Recovery (check-ins): ${read.direction === 'improving' ? 'improving' : read.direction === 'declining' ? 'declining' : 'steady'} — ${read.recentAvg} recently vs ${read.prevAvg} before, over ${read.entries} check-ins in ${read.windowDays} days.`;
  }
  if(read?.entries){
    return `Recovery (check-ins): averaging ${read.recentAvg} over the last ${read.entries} — not enough yet to call a direction.`;
  }
  return null;
}
import WhatChangedPanel from './WhatChangedPanel.jsx';
import { strengthTrends, workCapacity, consistencyReport, confidenceLanguage } from '../lib/performance.js';
import { totalVolumeKg } from '../lib/store.js';
import { fmtWeight } from '../lib/units.ts';
import { EXERCISE_BY_ID } from '../lib/data.js';
import { rideLiftOverlay } from '../lib/rideAwareSchedule.js';
import { weeklyVolume, frequencyByMuscleSync, volumeLandmarks, volumeDistribution, strengthSeries, extractNoteRecommendations, plannedVsCompletedStats, volumeBalanceAdvice, restTakenByExercise } from '../lib/analytics.js';
import { linearRegressionIntervals } from '../lib/statistics.js';
import { strengthTrendWithConfidence, isUnilateralExercise, sideImbalance } from '../lib/progression.js';
import { exerciseHistorySummary, plateauDetection, programAdherence, recommendationCalibration, validateDeloadLogic } from '../lib/programming.js';
import { badSessionAttribution, plateauAttribution } from '../lib/sessionQuality.js';
import { workoutQualityReport } from '../lib/workoutQualityReport.js';
import { investigatePlateau } from '../lib/plateauInvestigation.js';
import { stallDeloadSuggestion, acceptDeloadTarget, clearDeloadTarget, activeDeloadTarget } from '../lib/stallDeload.js';
import { patchGymPreferences } from '../services/settingsService.js';
import { evaluateExperiment, experimentDaysRemaining, EXPERIMENT_PRESETS } from '../lib/trainingExperiments.js';
import { suggestNextExperiment, startExperiment, concludeExperimentById, cancelExperimentById, deleteExperiment } from '../services/experimentService.js';
import TrainingProfileCard from './TrainingProfileCard.jsx';
import { longitudinalSummaryAsync } from '../lib/analyticsWorker.js';
import { isSimpleView, isExpertView } from '../lib/experienceMode.js';
import { milestoneState, trainingAgeDisplay, consistencyInsights, healthyStreak, monthlyDigest, nextBestAction, progressAssessment, whatChangedSummary, coachingCalibration, coachingEvidence, shadowAgreement } from '../lib/product.js';
import { readinessTrend } from '../lib/readinessLog.js';
import { todayISO, sessionForToday, nextSession } from '../lib/schedule.js';
import { missedWorkoutRecovery } from '../lib/programming.js';

export default function ProgressView({ store, setStore = null, onStart = null, onRepeat = null }){
  // Gamified motivation (XP from observable behaviours) and honest
  // performance metrics are strictly separate: XP is habits, performance is
  // evidence. Nothing here claims fitness from logging volume.
  const today = todayISO();
  const xp = useMemo(()=> deriveXp({ history: store.history, schedule: store.activeSchedule, milestones: milestoneState(store.history || []) }), [store.history, store.activeSchedule]);
  const [editingHistory, setEditingHistory] = useState(false);
  const perf = useMemo(()=>{
    const history = store.history || [];
    const recentExercises = [...new Set(history.slice(-6).flatMap(s=> (s.blocks||[]).map(b=> b.exerciseId)))];
    return {
      strength: strengthTrends({ history, exerciseIds: recentExercises }),
      capacity: workCapacity({ history }),
      consistency: consistencyReport({ history, schedule: store.activeSchedule, today }),
    };
  }, [store.history, store.activeSchedule, today]);
  const history = store.history || [];
  // Display-unit preference (kg|lb). Storage/engine stay kg — see units.js.
  const unitsPref = store.preferences?.units === 'lb' ? 'lb' : 'kg';
  const vol = totalVolumeKg(history);
  // Experience gate: display-only — simple hides advanced analytics, expert
  // reveals them; the data underneath is identical and always exportable.
  const simple = isSimpleView(store.preferences);
  const expert = isExpertView(store.preferences);
  const milestones = useMemo(()=> milestoneState(history), [history]);
  const age = useMemo(()=> trainingAgeDisplay(history, { today }), [history, today]);
  const consistency = useMemo(()=> consistencyInsights(history, { today }), [history, today]);
  const hs = useMemo(()=> healthyStreak(history, { today }), [history, today]);
  const digest = useMemo(()=> monthlyDigest(history, { today, byId: EXERCISE_BY_ID }), [history, today]);
  const todaySess = useMemo(()=> sessionForToday(store.activeSchedule), [store.activeSchedule]);
  const nextSess = useMemo(()=> nextSession(store.activeSchedule), [store.activeSchedule]);
  const recoveryState = useMemo(()=> missedWorkoutRecovery(store.activeSchedule, history, { today }), [store.activeSchedule, history, today]);
  const nba = useMemo(()=> nextBestAction({ store, today, todaySession: todaySess, nextSess, recovery: recoveryState }), [store, today, todaySess, nextSess, recoveryState]);
  const changes = useMemo(()=> whatChangedSummary({ schedule: store.activeSchedule, history }), [store.activeSchedule, history]);
  const wv = useMemo(()=> weeklyVolume(history), [history]);
  const restTaken = useMemo(()=> restTakenByExercise(history).slice(0, 4), [history]);
  const rideOverlay = useMemo(()=> rideLiftOverlay(history, store.activeSchedule?.keyRideDays, { weeks: 4, todayISO: today }), [history, store.activeSchedule?.keyRideDays, today]);
  // Evidence-gated “Am I improving?” assessment. Volume is only supporting
  // context inside the assessment; the verdict needs repeated-exercise
  // performance plus prescription follow-through.
  const assessment = useMemo(()=> progressAssessment({ history, schedule: store.activeSchedule, today }), [history, store.activeSchedule, today]);
  // The check-in channel's user-visible surface: the first half of the
  // assessment card's completion — the user's OWN recovery readings, given a
  // bounded window and a direction (readinessLog.readinessTrend). Read-only
  // context here; never a verdict and never a prescription.
  const readinessRead = useMemo(()=> readinessTrend(store.readinessLog || [], { todayISO: today }), [store.readinessLog, today]);
  const standardSignals = useMemo(()=> (assessment?.signals || []).slice(0, 4), [assessment]);
  const remainingSignals = (assessment?.signals || []).length - standardSignals.length;
  const freq = useMemo(()=> frequencyByMuscleSync(history, EXERCISE_BY_ID), [history]);
  const landmarks = useMemo(()=> volumeLandmarks(history, EXERCISE_BY_ID), [history]);
  const dist = useMemo(()=> volumeDistribution(history, EXERCISE_BY_ID), [history]);
  // Volume balance: relative share per goal-priority muscle, judged against an
  // even share rather than absolute landmarks, so the verdict stays honest when
  // two people train very different totals.
  const goal = store.onboarding?.goal || 'general';
  const balance = useMemo(()=> volumeBalanceAdvice(history, EXERCISE_BY_ID, { goal, weeks: 4 }), [history, goal]);
  // Left/right reps across all logged unilateral work, pooled. Only meaningful
  // when the user actually tags sides, so it renders only with data.
  const imbalance = useMemo(()=>{
    const rows = [];
    for(const h of history || []){
      for(const b of h.blocks || []){
        if(!isUnilateralExercise(b.exerciseId)) continue;
        for(const s of b.sets || []) rows.push(s);
      }
    }
    if(!rows.length) return null;
    const pooled = sideImbalance(rows);
    if(!pooled || pooled.imbalancePct < 10) return null;
    // Per-lift detail for the worst row, so the user knows which movement.
    const perLift = new Map();
    for(const h of history || []){
      for(const b of h.blocks || []){
        if(!isUnilateralExercise(b.exerciseId)) continue;
        const v = sideImbalance(b.sets || []);
        if(v && v.weaker) perLift.set(EXERCISE_BY_ID[b.exerciseId]?.name || b.exerciseId, v);
      }
    }
    return { ...pooled, lifts: [...perLift.entries()] };
  }, [history]);
  const noteRecs = useMemo(()=> extractNoteRecommendations(history), [history]);
  const adherence = useMemo(()=> plannedVsCompletedStats(store.activeSchedule, history), [store.activeSchedule, history]);
  const programmeAdherence = useMemo(()=> programAdherence(store.activeSchedule, history), [store.activeSchedule, history]);
  const exerciseOptions = useMemo(()=> {
    const ids = new Set();
    for(const session of history) for(const block of session.blocks || []) ids.add(block.exerciseId);
    return [...ids].sort((a, b)=> (EXERCISE_BY_ID[a]?.name || a).localeCompare(EXERCISE_BY_ID[b]?.name || b));
  }, [history]);
  const [selectedExerciseId, setSelectedExerciseId] = useState('');
  const exerciseId = exerciseOptions.includes(selectedExerciseId) ? selectedExerciseId : exerciseOptions[0];
  const exerciseSummary = useMemo(()=> exerciseId ? exerciseHistorySummary(history, exerciseId) : null, [history, exerciseId]);
  // Regression trend with a 95% confidence band for the fitted mean response.
  // This is deliberately not labelled a prediction interval: the wider
  // prediction interval describes a future observation and is not what we draw.
  const trendBand = useMemo(()=> {
    if(!exerciseId) return null;
    const series = strengthSeries(history, exerciseId);
    const regression = linearRegressionIntervals(series.map(p=> p.e1rm));
    const pts = regression.points.map((point, index)=> ({ ...point, dateISO: series[index]?.dateISO || '' }));
    if(pts.length < 2) return null;
    const ys = pts.map(p=> p.observed);
    const n = regression.n;
    const W = 320, H = 84, pad = 4;
    const intervalValues = regression.intervalAvailable
      ? pts.flatMap(p=> [p.confidenceLow, p.confidenceHigh]).filter(Number.isFinite)
      : [];
    const min = Math.min(...ys, ...intervalValues) - 1, max = Math.max(...ys, ...intervalValues) + 1;
    const xAt = i=> pad + (i / Math.max(1, n - 1)) * (W - 2 * pad);
    const yAt = v=> pad + (1 - (v - min) / Math.max(0.001, max - min)) * (H - 2 * pad);
    const observedLine = pts.map((p,i)=> `${i ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(p.observed).toFixed(1)}`).join(' ');
    const fittedLine = pts.map((p,i)=> `${i ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(p.fitted).toFixed(1)}`).join(' ');
    const observedPoints = pts.map((p,i)=> ({ cx:xAt(i), cy:yAt(p.observed) }));
    const band = regression.intervalAvailable
      ? [
          ...pts.map((p,i)=> `${i ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(p.confidenceHigh).toFixed(1)}`),
          ...[...pts].reverse().map((p,reverseIndex)=> {
            const i = n - 1 - reverseIndex;
            return `L${xAt(i).toFixed(1)},${yAt(p.confidenceLow).toFixed(1)}`;
          }),
          'Z',
        ].join(' ')
      : null;
    const r1 = Math.round(ys[0] * 10) / 10, rN = Math.round(ys[n - 1] * 10) / 10;
    const direction = rN - r1 > 0.5 ? 'upward' : rN - r1 < -0.5 ? 'downward' : 'roughly flat';
    return {
      observedLine, fittedLine, observedPoints, band, n,
      intervalAvailable: regression.intervalAvailable,
      // Text alternative for the chart: a one-line read plus a real data
      // table (rendered sr-only) so screen readers get the numbers the SVG
      // shows sighted users.
      summary: regression.intervalAvailable
        ? `e1RM moved ${direction} from ${fmtWeight(r1, unitsPref)} to ${fmtWeight(rN, unitsPref)} over ${n} sessions. Shading is a 95% confidence interval for the fitted linear trend, not a next-session prediction interval.`
        : `e1RM moved ${direction} from ${fmtWeight(r1, unitsPref)} to ${fmtWeight(rN, unitsPref)} over ${n} sessions. Too few observations for a regression uncertainty interval.` ,
      rows: pts.map((p,i)=> ({ session: i + 1, date: p.dateISO || '', e1rm: Math.round(p.observed * 10) / 10 })),
    };
  }, [history, exerciseId, unitsPref]);
  const stallDeload = useMemo(()=> exerciseId ? stallDeloadSuggestion(history, exerciseId, { equipment: EXERCISE_BY_ID[exerciseId]?.equipment?.[0] || 'machine' }) : null, [history, exerciseId]);
  const plateau = useMemo(()=> exerciseId ? plateauDetection(history, exerciseId, { readinessLog: store.readinessLog || [] }) : null, [history, exerciseId, store.readinessLog]);
  const deloadValidation = useMemo(()=> validateDeloadLogic({ history, readinessLog: store.readinessLog || [] }), [history, store.readinessLog]);
  const calibration = useMemo(()=> recommendationCalibration(history), [history]);
  const badAttribution = useMemo(()=> badSessionAttribution(history, { readinessLog: store.readinessLog || [] }), [history, store.readinessLog]);
  // Longitudinal evaluation runs synchronously, but only after a macrotask
  // yield: analyticsWorker.js documents that the dedicated worker was removed
  // (it bundled a second copy of the evaluation graph). Yielding first lets
  // Progress paint, then the summary fills in. The wrapper resolves to the
  // same shape; until it lands we render '—'.
  const [longitudinal, setLongitudinal] = useState(null);
  const prefsKey = store.preferences?.telemetryEnabled === true ? 'on' : 'off';
  useEffect(()=> {
    let live = true;
    longitudinalSummaryAsync({ preferences: store.preferences }).then((result)=> { if(live) setLongitudinal(result); });
    return ()=> { live = false; };
  }, [prefsKey]);
  const evaluation = longitudinal?.evaluation || null;
  const coaching = coachingCalibration(longitudinal?.calibration || null);
  const evidence = coachingEvidence(longitudinal?.evaluation?.primaryComparison || null);
  const shadow = shadowAgreement(longitudinal?.fieldComparison || null);
  const fmtPct = v=> v == null ? '—' : `${Math.round(v * 100)}%`;
  const formatSegment = segment=> {
    if(!segment || !segment.resolved) return '—';
    if(!segment.conclusive) return `${segment.resolved} pairs (need ${evaluation.minimumSegmentSamples}+ for conclusions)`;
    return `${Math.round((segment.progressionSuccessRate ?? 0) * 100)}% progression success • ${Math.round((segment.adherenceRate ?? 0) * 100)}% adherence • n=${segment.resolved}`;
  };
  const plateauRows = useMemo(()=>{
    const ids=[...new Set(history.flatMap(h=> (h.blocks||[]).map(b=> b.exerciseId)))];
    return ids.map(exerciseId=> ({ exerciseId, result: plateauAttribution(history, exerciseId, { readinessLog: store.readinessLog || [] }) }))
      .filter(row=> row.result.kind !== 'insufficient')
      .sort((a,b)=> (a.result.kind==='genuine'?0:1) - (b.result.kind==='genuine'?0:1))
      .slice(0,5);
  }, [history, store.readinessLog]);

  // ── Question-first interpretation (P2.9): which lifts are actually
  //    improving — the same evidence-gated trends Performance shows below,
  //    surfaced as an answer instead of a chart. ──
  const stallKindLabel = kind=> kind === 'genuine' ? 'likely stalled' : kind === 'mixed' ? 'mixed signals' : 'fatigue-driven';
  // The five cross-exercise checks for the top genuine stall — the same engine
  // Exercise history uses, surfaced where the stall is named ("We checked…")
  // and collapsed until asked for (spec #13). Runs only when a real stall exists.
  const topStallCheck = useMemo(()=> {
    const top = plateauRows.find(row=> row.result.kind === 'genuine');
    if(!top) return null;
    return investigatePlateau(history, top.exerciseId, { readinessLog: store.readinessLog || [] });
  }, [plateauRows, history, store.readinessLog]);

  // ── Post-workout debrief: what went well / what limited you / next session,
  // computed on demand from the last session (the save-time report lives in the
  // toast; this card makes it persistent and inspectable).
  const lastQuality = useMemo(()=> {
    const last = history[history.length - 1];
    if(!last) return null;
    return workoutQualityReport(last, {
      readinessLog: store.readinessLog || [],
      schedule: store.activeSchedule || null,
    });
  }, [history, store.readinessLog, store.activeSchedule]);

  // ── Post-workout debrief confidence (P3.12): framed from the report's own
  //    two independent signals — target met vs beat your last comparable
  //    session. Both agreeing is strong; one is some; neither is one session
  //    proving little. No new math, no invented certainty.
  const debriefConfidence = useMemo(()=> {
    if(!lastQuality) return null;
    const hit = lastQuality.target?.hit === true;
    const beat = lastQuality.beatsPrevious === true;
    if(hit && beat) return { label: 'High confidence:', detail: 'the target was met AND you beat your last comparable session — two independent signals agree.' };
    if(hit || beat) return { label: 'Medium confidence:', detail: hit ? 'the target was met; your last comparable session was similar.' : 'you beat your last comparable session, though some targets were missed.' };
    return { label: 'Low confidence:', detail: 'one session proves little on its own — Arise watches the next exposure before calling a trend.' };
  }, [lastQuality]);

  // ── Plateau investigation: when the selected exercise's plateau is real,
  // run the five cross-exercise checks and attach the recommendation.
  const investigation = useMemo(()=> {
    if(!plateau?.detected || !exerciseId) return null;
    return investigatePlateau(history, exerciseId, { readinessLog: store.readinessLog || [] });
  }, [plateau?.detected, exerciseId, history, store.readinessLog]);

  // ── Training experiments: live status per experiment, for the Progress card.
  const experimentEvaluations = useMemo(()=> (store.experiments || [])
    .filter(e=> e?.id && !e.deletedAt)
    .sort((a,b)=> String(b.createdAtISO||'').localeCompare(String(a.createdAtISO||'')))
    .slice(0, 3)
    .map(e=> ({ experiment: e, evaluation: evaluateExperiment(e, history) })),
  [store.experiments, history]);

  // ── Experiment lifecycle: start/conclude/cancel through the service layer.
  // The service is pure — it returns the next store and this view commits it.
  // Without a save path the section stays read-only.
  const dialogs = useDialogs();
  const canManageExperiments = typeof setStore === 'function';
  const [experimentFormOpen, setExperimentFormOpen] = useState(false);
  const [experimentMsg, setExperimentMsg] = useState(null);
  const experimentSuggestion = useMemo(()=> suggestNextExperiment({ store }), [store]);

  const submitExperiment = (spec)=>{
    try{
      const result = startExperiment(store, spec);
      setStore(result.store);
      setExperimentFormOpen(false);
      setExperimentMsg(`Started “${result.experiment.name}”. Log sessions as usual — the evaluation updates as history grows.`);
    }catch(err){
      setExperimentMsg(String(err?.message || err));
    }
  };
  const doConclude = async (id)=>{
    const ok = await dialogs.confirm({
      title: 'Conclude this experiment now?',
      description: 'Arise will call the result from your logged history, and it cannot go back to active.',
      confirmLabel: 'Conclude now',
      destructive: true,
    });
    if(!ok) return;
    const result = concludeExperimentById(store, id);
    setStore(result.store);
    if(result.concluded) setExperimentMsg(`Concluded: ${result.result}. ${(result.conclusion || '').slice(0, 140)}`);
  };
  const doCancel = async (id)=>{
    const ok = await dialogs.confirm({
      title: 'Cancel this experiment?',
      description: 'Cancel without a conclusion — your logged history is not affected.',
      confirmLabel: 'Cancel experiment',
      destructive: true,
    });
    if(!ok) return;
    const result = cancelExperimentById(store, id);
    setStore(result.store);
  };
  const doDeleteExperiment = async (id)=>{
    const ok = await dialogs.confirm({
      title: 'Remove this concluded experiment?',
      description: 'It is recoverable via backup, or undo-free sync. The row is tombstoned.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if(!ok) return;
    const result = deleteExperiment(store, id);
    setStore(result.store);
  };

  return (
    <div className="px-4 py-5 space-y-3">
      {dialogs.node}
      {/* ── Empty state teaches and leads somewhere — never an empty dashboard ── */}
      {!history.length && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Getting started">
          <p className="text-lg font-black tracking-tight">Complete your first workout to start measuring progress.</p>
          <p className="text-xs text-ink3">Arise measures what you actually do: strength trends need a few comparable sessions, consistency compares against your own programme, and every claim comes with its evidence. Nothing here scores you against anyone else.</p>
          {onStart && <button onClick={onStart} className="btn btn-primary min-h-11 rounded-lg px-4">Start workout</button>}
        </section>
      )}
      <div>
        <h2 className="text-lg font-extrabold tracking-tight">Progress</h2>
        <p className="text-xs text-ink3">
          {age.months != null
            ? <>Training age <strong className="text-ink">{age.months} months</strong> ({age.phase}) — training since {age.started}. </>
            : 'Your training age starts at the first logged session. '}
          Derived from logged history, not from what you <em>planned</em> to do.
        </p>
      </div>

      {/* ── Am I improving? Evidence-gated verdict, not volume alone ── */}
      {assessment && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Am I improving">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Am I improving?</p>
          <p className="text-sm font-bold">{assessment.title}</p>
          <p className="text-xs text-ink3">{assessment.primaryReason}</p>
          {!simple && assessment.phaseContext && (
            <p className="text-xs text-ink3">{assessment.phaseContext}</p>
          )}
          {!simple && !!standardSignals.length && (
            <ul className="space-y-1">
              {standardSignals.map((signal) => (
                <li key={signal.id} className="text-xs text-ink3">• <span className="font-bold text-ink">{signal.label}</span>{signal.kind === 'volume' ? ' — context only' : ''}<span className="block text-[11px]">{signal.detail}</span></li>
              ))}
            </ul>
          )}
          {!simple && remainingSignals > 0 && !expert && (
            <p className="text-[11px] text-ink3">+{remainingSignals} more signal{remainingSignals === 1 ? '' : 's'} in Expert view.</p>
          )}
          {!simple && (
            <p className="text-[11px] text-ink3">Data coverage: {assessment.coverage} · {assessment.basis}</p>
          )}
          {!simple && readinessTrendLine(readinessRead) && (
            <p className="text-[11px] text-ink3">{readinessTrendLine(readinessRead)}</p>
          )}
          {expert && (
            <details className="rounded-lg bg-surface2 px-3 py-2">
              <summary className="text-xs font-bold cursor-pointer">Evidence and calculations</summary>
              <ul className="mt-2 space-y-1">
                {(assessment.signals || []).map((signal) => (
                  <li key={`expert-${signal.id}`} className="text-[11px] text-ink3">• <span className="font-bold text-ink">{signal.label}</span> — {signal.detail}</li>
                ))}
                <li className="text-[11px] text-ink3">• Sample: {assessment.sample.sessions} sessions · {assessment.sample.exposures} exposures · {assessment.sample.exercises} repeated exercises · {assessment.sample.targetChecks} prescription checks</li>
                <li className="text-[11px] text-ink3">• Programme phase: {assessment.phase ? `${assessment.phase.kind}${assessment.phase.week != null ? `, week ${assessment.phase.week}` : ''}` : 'no active schedule'}</li>
              </ul>
            </details>
          )}
        </section>
      )}

      {/* Lift goals with an honest projected date (lazy). */}
      {history.length > 0 && <Suspense fallback={null}><WeeklyVolumeCard store={store} setStore={setStore} /></Suspense>}
      {setStore && history.length > 0 && <Suspense fallback={null}><LiftGoalsCard store={store} setStore={setStore} /></Suspense>}

      {/* Optional body-weight log + strength for your size (lazy). */}
      {setStore && <Suspense fallback={null}><BodyweightCard store={store} setStore={setStore} /></Suspense>}

      {/* ── On-device coach (lazy): the full local coach engine, one tap deep
          right where the assessment lives. Same session-scoped, on-device
          contract as the Today entry point. ── */}
      {/* programmeWhy is the same stored provenance coachingState derives:
          the first-plan reasons, only while that programme is still active. */}
      <Suspense fallback={null}><CoachPanel store={store} programmeWhy={(store.onboarding?.firstPlan && (!store.activeSchedule || store.onboarding.firstPlan.programId === store.activeSchedule.programId)) ? store.onboarding.firstPlan : null} /></Suspense>
      {setStore && history.length > 0 && (
        <>
          <button type="button" onClick={()=> setEditingHistory(true)} className="min-h-11 w-full rounded-full border border-line text-xs font-bold">Edit logged workouts</button>
          {editingHistory && <Suspense fallback={null}><HistoryEditSheet store={store} setStore={setStore} onClose={()=> setEditingHistory(false)} /></Suspense>}
        </>
      )}

      {/* ── The five questions (P2.9): interpretation before any chart ──
          What improved / What stalled / Why might it be happening — answered
          from the same trends, attribution and plateau engines that Performance
          and Exercise history use below. This block interprets; detail charts
          stay underneath. ── */}
      {history.length > 0 && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-3" aria-label="What stalled">
          {/* "What improved" lived here too; the same lifts and numbers are
              the Strength trend lines under "Am I improving?" above. */}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">What stalled?</p>
            {plateauRows.length ? (
              <ul className="mt-1.5 space-y-1.5">
                {plateauRows.map(row=> (
                  <li key={row.exerciseId} className="flex items-baseline gap-2 text-xs">
                    <span className="min-w-0 font-bold text-ink break-words">{EXERCISE_BY_ID[row.exerciseId]?.name || row.exerciseId}</span>
                    <span className={`ml-auto shrink-0 text-[10px] font-bold uppercase tracking-wide ${row.result.kind === 'genuine' ? 'text-review' : 'text-ink3'}`}>{stallKindLabel(row.result.kind)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink3 mt-1">Nothing has stalled — recent performance on your tracked lifts is stable, or too new to call.</p>
            )}
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Why might it be happening?</p>
            <div className="mt-1.5 space-y-2">
              {/* Recent-session attribution: fatigue vs an isolated bad day —
                  the read the old Training-feedback section carried, kept. */}
              {expert ? (
                <div className="rounded-lg bg-surface2 px-3 py-2.5">
                  <p className="text-xs font-bold">Recent session attribution <span className="font-normal text-ink3">— {confidenceLanguage(badAttribution.confidence, badAttribution.confidence === 'high' ? 'repeated signals support this read' : badAttribution.confidence === 'medium' ? 'a consistent pattern points this way' : 'one session alone can’t say much')}</span></p>
                  <p className="text-xs mt-1">{badAttribution.reason}</p>
                  {!!badAttribution.evidence?.length && <p className="text-[11px] text-ink3 mt-1">Evidence: {badAttribution.evidence.join(' · ')}</p>}
                  <p className="text-[11px] text-ink3 mt-1">Next: {badAttribution.action}</p>
                </div>
              ) : (
                <p className="text-xs text-ink3">{badAttribution.reason} <span className="text-ink3">({confidenceLanguage(badAttribution.confidence, 'based on how many sessions it can compare')})</span></p>
              )}
              {plateauRows.slice(0, 2).map((row, index)=> {
                const ex = EXERCISE_BY_ID[row.exerciseId];
                const isTop = index === 0 && row.result.kind === 'genuine';
                return (
                  <div key={row.exerciseId} className="rounded-lg bg-surface2 px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <p className="min-w-0 text-xs font-bold break-words">{ex?.name || row.exerciseId}</p>
                      <span className={`ml-auto text-[10px] font-bold uppercase tracking-wide ${row.result.kind === 'genuine' ? 'text-review' : 'text-ink3'}`}>{stallKindLabel(row.result.kind)}</span>
                    </div>
                    <p className="text-[11px] mt-1">{row.result.reason}</p>
                    <p className="text-[11px] text-ink3 mt-1">Next: {row.result.action}</p>
                    {isTop && topStallCheck && (
                      <details className="mt-1.5">
                        <summary className="text-[11px] font-semibold cursor-pointer">We checked</summary>
                        <ul className="mt-1 space-y-0.5">
                          {topStallCheck.checks.map(check=> (
                            <li key={check.id} className="text-[11px] leading-snug">
                              <span className={`font-bold ${check.verdict === 'cause' ? 'text-review' : check.verdict === 'clear' ? 'text-success' : 'text-ink2'}`}>{check.label}</span>{' — '}
                              <span className="text-ink3">{check.finding}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ── What changed: one shared, inspectable audit trail ── */}
      {changes.length > 0 && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="What changed">
          <WhatChangedPanel schedule={store.activeSchedule} history={history} />
          <p className="text-[11px] text-ink3">Every change is a deterministic rule applied to your logged sessions — the reasons are verbatim from the decision that made it.</p>
        </section>
      )}

      {/* ── What happened: the post-workout debrief sits inside the loop —
          observed outcome here, so Next best action below reads as the next
          decision rather than generic advice (P1.4/P1.5). ── */}
      {history.length && lastQuality ? (
        <section className="rounded-xl border border-line bg-surface p-3" data-testid="last-quality-report">
          <div className="flex items-baseline gap-2">
            <h3 className="text-sm font-bold">Last session summary</h3>
            <span className={`ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full border ${lastQuality.beatsPrevious ? 'border-success text-success' : 'border-line text-ink3'}`}>{lastQuality.band}</span>
          </div>
          <div className="mt-2 rounded-lg bg-surface2 px-3 py-3">
            <p className="text-xs text-ink3">{lastQuality.target ? `${lastQuality.target.hit ? '✓' : '△'} ${lastQuality.target.detail} · ` : ''}{lastQuality.lowReadiness ? 'low-readiness day — judged gently' : ''}{lastQuality.sustainableEffort ? ' · effort kept sustainable' : ''}</p>
            {debriefConfidence && (
              <p className="text-[11px] text-ink2 mt-1"><span className="font-semibold">{debriefConfidence.label}</span> {debriefConfidence.detail}</p>
            )}
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-success">What went well</p>
                <ul className="mt-1 space-y-0.5">{lastQuality.whatWentWell.map((line, i)=> <li key={i} className="text-[11px] text-ink2 leading-snug">{line}</li>)}</ul>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-review">What limited you</p>
                <ul className="mt-1 space-y-0.5">{lastQuality.whatLimitedYou.map((line, i)=> <li key={i} className="text-[11px] text-ink2 leading-snug">{line}</li>)}</ul>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ink3">Next session</p>
                <ul className="mt-1 space-y-0.5">{lastQuality.whatToChangeNext.map((line, i)=> <li key={i} className="text-[11px] text-ink2 leading-snug">{line}</li>)}</ul>
              </div>
            </div>
            {lastQuality.scoreBreakdown?.length > 0 && (
              <details className="mt-2" data-testid="quality-breakdown">
                <summary className="text-[11px] text-ink2 cursor-pointer min-h-[44px] flex items-center">Why this score?</summary>
                <ul className="space-y-0.5">{lastQuality.scoreBreakdown.map((b, i)=> <li key={i} className="text-[11px] text-ink2 flex justify-between gap-2"><span>{b.label}</span><span className="tabular-nums">{i === 0 ? b.points : (b.points > 0 ? '+' : '') + b.points}</span></li>)}</ul>
              </details>
            )}
            <p className="mt-2 text-right text-sm font-black tabular-nums" data-testid="quality-score">{lastQuality.quality}/100</p>
          </div>
        </section>
      ) : null}

      {/* ── Next best action: one piece of guidance, never a nag ── */}
      <section className="rounded-xl border border-line bg-surface p-3 flex items-center gap-3" aria-label="Suggested next step">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Next best action</p>
          <p className="text-sm font-bold break-words">{nba.title}</p>
          <p className="text-xs text-ink3">{nba.detail}</p>
        </div>
      </section>

      {/* ── Milestones: session-count ladder — the number that never lies ── */}
      <section className="rounded-xl border border-line bg-surface p-3 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Milestones</h3>
          <span className="text-xs font-bold tabular-nums px-2 py-1 rounded-full bg-surface2 border border-line">{milestones.count} sessions</span>
        </div>
        {milestones.next ? (
          <>
            <div className="h-1.5 rounded-full bg-surface2 overflow-hidden"><div className="h-full w-full origin-left bg-ink bar-anim" style={{ transform: `scaleX(${milestones.pctToNext/100})` }} /></div>
            <p className="text-xs text-ink3">{milestones.toNext} more to “{milestones.next.emoji} {milestones.next.label}”</p>
          </>
        ) : <p className="text-xs text-ink3">Every milestone on the ladder — remarkable consistency.</p>}
        {!!milestones.reached.length && (
          <ul className="flex flex-wrap gap-1.5 pt-1">
            {milestones.reached.slice(-4).map((m) => (
              <li key={m.id} className="text-[11px] font-semibold rounded-full border border-success/40 bg-success/10 px-2 py-1">{m.emoji} {m.label}</li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Consistency: weeks-with-training, never a guilt score; programme
          adherence on the same card rather than its own. ── */}
      <section className="rounded-xl border border-line bg-surface p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Consistency</h3>
          {store.activeSchedule && <span className="text-xs font-black tabular-nums" title="Programme adherence">{programmeAdherence.toDateRate == null ? '—' : `${Math.round(programmeAdherence.toDateRate * 100)}% adherence`}</span>}
        </div>
        {consistency.rate == null ? (
          <p className="text-xs text-ink3">Log your first session and this fills in — weeks with any training, counted kindly.</p>
        ) : (
          <p className="text-xs text-ink3">
            Trained in <strong className="text-ink">{consistency.weeksActive} of the last {consistency.weeksElapsed}</strong> week{consistency.weeksElapsed === 1 ? '' : 's'}
            {hs.lapsed ? ' — and any week is a fine week to begin again.' : '.'}
            {perf.consistency.returnedAfterMiss ? ' You came back within a week of a miss — that matters more than never missing.' : ''}
          </p>
        )}
        {store.activeSchedule && <p className="text-[11px] text-ink3">Programme: {programmeAdherence.completed} completed • {programmeAdherence.missed} missed • {programmeAdherence.upcoming} upcoming. Future sessions do not lower the rate yet.</p>}
        {store.activeSchedule && programmeAdherence.missed > 0 && <p className="text-xs text-ink2 bg-reviewsoft rounded-lg px-3 py-2">Missed sessions are recoverable in order. Open Today to re-plan the schedule rather than doubling the next workout.</p>}
        {history.length > 0 && <TrainingCalendar history={history} unitsPref={unitsPref} onRepeat={onRepeat} today={today} />}
      </section>

      {/* ── Monthly digest: last month, facts only ── */}
      {digest && digest.sessions > 0 && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-1">
          <h3 className="text-sm font-bold">{digest.month} digest</h3>
          <p className="text-xs text-ink3">
            {digest.sessions} session{digest.sessions === 1 ? '' : 's'} · {digest.sets} sets · {fmtWeight(digest.volume, unitsPref)} volume
            {digest.minutes ? ` · ~${Math.round(digest.minutes / 60 * 10) / 10} h under the bar` : ''}
            {digest.topMuscle ? ` · most-trained: ${digest.topMuscle}` : ''}.
          </p>
          <p className="text-[11px] text-ink3">A month at a glance — no rankings, no streak pressure. Next month is unwritten.</p>
        </section>
      )}

      {/* ── Arise Level: the habit layer, grouped with the rest of the XP UI.
          P2.9 keeps Progress opening on interpretation, not a level badge. ── */}
      <div className="rounded-xl border border-line bg-surface p-3 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
        <div className="w-11 h-11 rounded-lg bg-ink text-bg grid place-items-center font-display text-xl font-bold shrink-0">{xp.level}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold break-words">Arise Level {xp.level} — {xp.title}</p>
          <p className="text-xs text-ink3">{xp.xpIntoLevel}/{xp.xpForNext} XP to level {xp.level + 1} • {history.length} sessions {adherence.total ? `• ${adherence.done}/${adherence.total} planned done` : ''}</p>
          <div className="ascent-track mt-2 h-2.5 max-w-48" role="progressbar" aria-label={`Progress to level ${xp.level + 1}`} aria-valuemin={0} aria-valuemax={xp.xpForNext} aria-valuenow={xp.xpIntoLevel}><div className="ascent-fill bar-anim" style={{transform:`scaleX(${xp.progressPct/100})`}} /></div>
          <p className="text-[11px] text-ink3 mt-1">{xp.framing}</p>
        </div>
        <div className="col-span-2 flex gap-4 text-xs border-t border-line pt-2">
          <div>
            <p className="font-bold tabular-nums">{fmtWeight(vol, unitsPref)}</p>
            <p className="text-ink3">volume</p>
          </div>
          <div className="pl-4 border-l border-line">
            <p className="font-bold">{hs.framing}</p>
            <p className="text-ink3">training run{hs.lapsed ? ' — fresh start' : ''}</p>
          </div>
        </div>
      </div>

      {/* ── Recent XP: why each point was earned ── */}
      {!!xp.recent.length && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Recent XP">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Recent XP</p>
          <ul className="space-y-1">
            {xp.recent.map((award, i)=> (
              <li key={i} className="text-xs flex items-baseline gap-2">
                <span className="font-bold tabular-nums shrink-0">+{award.xp}</span>
                <span className="min-w-0"><span className="font-semibold text-ink">{award.label}</span> — <span className="text-ink3">{award.why}</span></span>
                <span className="ml-auto text-[11px] text-ink3 shrink-0">{award.dateISO}</span>
              </li>
            ))}
          </ul>
          {xp.nextMilestone && <p className="text-[11px] text-ink3">Next milestone: {xp.nextMilestone.emoji} {xp.nextMilestone.label}.</p>}
        </section>
      )}

      {/* ── Performance: evidence-based, with human-readable confidence ── */}
      <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Performance">
        <h3 className="text-sm font-bold">Performance</h3>
        {/* PRs live on Records and improving lifts under "Am I improving?";
            this card only adds what those don't: lifts slipping, and capacity. */}
        {perf.strength.filter(t=> t.status === 'declining').map(t=> (
          <div key={t.exerciseId} className="rounded-lg bg-surface2 px-3 py-2">
            <p className="text-xs font-bold">{EXERCISE_BY_ID[t.exerciseId]?.name || t.exerciseId} <span className="ml-1 text-[11px] font-bold text-review">↓ slipping</span></p>
            <p className="text-[11px] text-ink3 mt-0.5">{t.explanation} {confidenceLanguage(t.confidence)}</p>
          </div>
        ))}
        <div className="rounded-lg bg-surface2 px-3 py-2">
          <p className="text-xs font-bold">Work capacity</p>
          <p className="text-[11px] text-ink3 mt-0.5">{perf.capacity.explanation}</p>
        </div>
        {/* Bars live in the Weekly volume card above; this is only the verdict. */}
        <p className="text-xs text-ink3"><span className="font-bold text-ink">Volume trend: </span>{!wv.length ? 'Log a couple sessions — then trends appear.' : wv[wv.length-1]?.vol> (wv[wv.length-2]?.vol||0)*1.2 ? `Volume up ${Math.round((wv[wv.length-1].vol/(wv[wv.length-2]?.vol||1)-1)*100)}% vs last week — hold steady or deload if RPE was high.` : wv[wv.length-1]?.vol < (wv[wv.length-2]?.vol||0)*0.8 ? 'Volume dipped — good if planned deload, otherwise add a session.' : 'Trends look steady — keep progressing where RIR ≥2.'} <JargonHelp term="RPE" /><JargonHelp term="RIR" /></p>
      </section>

      {restTaken.length > 0 && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Rest you took" data-testid="rest-taken">
          <h3 className="text-sm font-bold">Rest you actually took</h3>
          <ul className="space-y-1.5">
            {restTaken.map(r => (
              <li key={r.exerciseId} className="flex items-center gap-2 text-xs">
                <span className="font-bold">{EXERCISE_BY_ID[r.exerciseId]?.name || r.exerciseId}</span>
                <span className="ml-auto tabular-nums text-ink2">{r.medianSec} s of {r.prescribedSec} s{r.tooShort ? ' — cutting rest short' : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {rideOverlay.some(r => r.liftDays > 0) && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Rides and lifting" data-testid="ride-overlay">
          <h3 className="text-sm font-bold">Rides vs lifting</h3>
          <p className="text-xs text-ink2">Leg sets done on a key ride day or the day before are what tend to blunt rides.</p>
          <ul className="space-y-1.5">
            {rideOverlay.map(r => (
              <li key={r.weekStart} className="flex items-center gap-2 text-xs">
                <span className="w-16 font-bold">Wk {r.weekStart.slice(5)}</span>
                <span className="tabular-nums text-ink2">{r.liftDays} lift day{r.liftDays === 1 ? '' : 's'} · {r.rideDays} ride day{r.rideDays === 1 ? '' : 's'}</span>
                <span className={`ml-auto rounded-full border px-2 py-0.5 text-[10px] font-bold ${r.clashLegSets > 0 ? 'border-review bg-reviewsoft text-ink' : 'border-line bg-surface2 text-ink2'}`}>{r.clashLegSets > 0 ? `${r.clashLegSets} leg set${r.clashLegSets === 1 ? '' : 's'} near a ride` : 'Legs clear'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Advanced analytics, gated exactly like "Volume landmarks" above:
          standard users get the headline signals, expert users get the
          per-muscle and per-side detail. This is also the existing product IA
          for computed-but-advanced insight, so the two new cards follow it
          rather than inventing a third convention. */}
      {expert && balance.n >= 2 && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2">
          <h3 className="text-sm font-bold">Volume balance</h3>
          <p className="text-xs text-ink2">{balance.advice}</p>
          <ul className="mt-1 space-y-1.5">
            {balance.entries.filter(e=> e.verdict !== 'balanced').slice(0, 4).map(e=> (
              <li key={e.muscle} className="flex items-center gap-2 text-xs">
                <span className="font-bold w-20">{e.muscle}</span>
                <span className="tabular-nums text-ink2">{e.avgWeeklySets} sets/wk</span>
                <span className="ml-auto text-ink3">{e.share}% vs {e.expectedPct}% expected</span>
                <span className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-bold ${e.verdict === 'under' ? 'border-review bg-reviewsoft text-ink' : 'border-line bg-surface2 text-ink2'}`}>{e.verdict === 'under' ? 'Low' : 'High'}</span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-ink3">Relative to your <strong>{balance.goal}</strong> goal over {balance.weeks} weeks. Context, not a prescription — the engine still decides your loads.</p>
        </section>
      )}

      {imbalance && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2">
          <h3 className="text-sm font-bold">Left/right balance</h3>
          <p className="text-xs text-ink2">
            {imbalance.weaker === 'L' ? 'Left' : 'Right'} side is about {imbalance.imbalancePct}% behind across your unilateral work
            ({imbalance.left} vs {imbalance.right} reps logged). Start each set with the weaker side and let it set the rep target.
          </p>
          {imbalance.lifts.length > 1 && (
            <ul className="mt-1 space-y-1">
              {imbalance.lifts.slice(0, 4).map(([name, v])=> (
                <li key={name} className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1 font-semibold break-words">{name}</span>
                  <span className="shrink-0 tabular-nums text-ink2">{v.left} L / {v.right} R</span>
                  <span className="ml-auto shrink-0 text-ink3">{v.imbalancePct}% — weak {v.weaker}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-ink3">Counts tagged L/R sets only — tag sides in the runner to make this real.</p>
        </section>
      )}

      {/* The former "Training feedback" section now lives above as the
          What improved / What stalled / Why questions (P2.9) — same
          attribution and plateau output, one home, no duplicate. */}

      {expert && !!Object.keys(landmarks).length && (
        <section className="rounded-xl border border-line bg-surface p-3">
          <h3 className="text-sm font-bold">Volume landmarks (sets/week)</h3>
          <p className="text-xs text-ink3">Cautious, rough context — individual needs vary. Not a prescription.</p>
          <ul className="mt-2 space-y-1.5">
            {Object.entries(landmarks).map(([muscle, v])=> (
              <li key={muscle} className="flex items-center gap-2 text-xs">
                <span className="font-bold w-20">{muscle}</span>
                <span className="tabular-nums">{v.avgWeeklySets} sets • {v.band}</span>
                <span className="ml-auto text-ink3">{v.weeks} wks</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dist.totalSets>0 && (
        <section className="rounded-xl border border-line bg-surface p-3">
          <h3 className="text-sm font-bold">Volume distribution</h3>
          <ul className="mt-2 space-y-1">
            {dist.byMuscle.map(d=> (
              <li key={d.muscle} className="flex items-center gap-2 text-xs">
                <span className="w-20 font-semibold">{d.muscle}</span>
                <div className="flex-1 h-2 rounded-full bg-surface2 overflow-hidden"><div className="h-full bg-ink" style={{width:`${d.pct}%`}} /></div>
                <span className="tabular-nums w-12 text-right">{d.pct}%</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {history.length > 0 && <Suspense fallback={null}><RecordsWall store={store} /></Suspense>}

      <section className="rounded-xl border border-line bg-surface p-3 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Exercise history</h3>
          {!!exerciseOptions.length && (
            <select value={exerciseId || ''} onChange={e=> setSelectedExerciseId(e.target.value)} className="max-w-[58%] min-h-11 rounded-lg border border-line bg-surface2 px-2 py-2 text-xs font-semibold">
              {exerciseOptions.map(id=> <option key={id} value={id}>{EXERCISE_BY_ID[id]?.name || id}</option>)}
            </select>
          )}
        </div>
        {!exerciseSummary ? (
          <p className="text-xs text-ink3">Log an exercise to see its session-by-session history, plateau status and next-step rule.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink3">
              <span><strong className="text-ink">{exerciseSummary.sessions}</strong> exposures</span>
              <span><strong className="text-ink">{exerciseSummary.best?.e1rm ? fmtWeight(exerciseSummary.best.e1rm, unitsPref) : '—'}</strong> best e1RM<JargonHelp term="e1RM"/></span>
              <span className={plateau?.detected ? 'font-bold text-review' : ''}>{plateau?.detected ? 'Plateau detected' : plateau?.status === 'fatigue' ? 'Fatigue signal' : 'No plateau'}</span>
            </div>
            <p className="text-xs text-ink3">{plateau?.reason || 'Keep logging consistent sets before judging a plateau.'}</p>
            {stallDeload?.stalled && (
              <div className="rounded-lg border border-review/40 bg-reviewsoft px-3 py-2 text-xs" data-testid="stall-deload" role="status">
                <strong>Stalled {stallDeload.sessions} sessions.</strong> Deload: {stallDeload.reps} reps at {fmtWeight(stallDeload.loadKg, unitsPref)} (−10% from {fmtWeight(stallDeload.fromKg, unitsPref)}), then rebuild, or swap it.
                {typeof setStore === 'function' && (()=>{ const on = activeDeloadTarget(store.gymPrefs?.deloadTargets, exerciseId, history); return <button type="button" className="mt-2 block min-h-[44px] rounded-lg border border-line px-3 font-semibold" data-testid={on ? 'stall-deload-undo' : 'stall-deload-accept'} onClick={()=> setStore(patchGymPreferences(store, on ? clearDeloadTarget(store.gymPrefs, exerciseId) : acceptDeloadTarget(store.gymPrefs, exerciseId, stallDeload, new Date().toISOString())))}>{on ? 'Next target set — undo' : 'Use as my next target'}</button>; })()}
              </div>
            )}
            {trendBand && (
              <figure className="rounded-lg border border-line bg-surface2 px-3 py-2">
                <svg viewBox="0 0 320 84" className="w-full h-20" role="img" aria-hidden="true" focusable="false">
                  {trendBand.band && <path d={trendBand.band} fill="currentColor" className="text-ink3/20" />}
                  <path d={trendBand.observedLine} fill="none" stroke="currentColor" strokeWidth="1" className="text-ink3/60" strokeLinejoin="round" strokeLinecap="round" />
                  <path d={trendBand.fittedLine} fill="none" stroke="currentColor" strokeWidth="2.5" className="text-ink" strokeLinejoin="round" strokeLinecap="round" />
                  {trendBand.observedPoints.map((point,index)=> (
                    <circle key={index} cx={point.cx} cy={point.cy} r="2.4" fill="currentColor" className="text-ink2" />
                  ))}
                </svg>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink3" aria-hidden="true">
                  <span className="inline-flex items-center gap-1"><span className="inline-block w-1.5 h-1.5 rounded-full bg-ink2" />observed e1RM</span>
                  <span className="inline-flex items-center gap-1"><span className="inline-block w-5 border-t-2 border-ink" />fitted trend</span>
                  {trendBand.intervalAvailable && <span className="inline-flex items-center gap-1"><span className="inline-block w-5 h-2 bg-ink3/20" />95% confidence interval</span>}
                </div>
                <span className="sr-only">{trendBand.summary}</span>
                <div className="sr-only">
                  <table>
                    <caption>Estimated 1RM per session</caption>
                    <thead><tr><th scope="col">Session</th><th scope="col">Date</th><th scope="col">Estimated one-rep max ({unitsPref})</th></tr></thead>
                    <tbody>
                      {trendBand.rows.map(row=> (
                        <tr key={row.session}><th scope="row">{row.session}</th><td>{row.date}</td><td>{fmtWeight(row.e1rm, unitsPref)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <figcaption className="text-[10px] text-ink3 mt-1">
                  Points are observed session e1RM estimates; the solid line is the fitted linear trend{trendBand.intervalAvailable ? '; shading is the 95% confidence interval around that fitted trend.' : '. More sessions are needed for a confidence interval.'}
                </figcaption>
                <details className="mt-1" data-testid="trend-data-explorer">
                  <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold">Show the numbers</summary>
                  <div className="mt-1 max-h-72 overflow-y-auto">
                    <table className="w-full border-collapse text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-line text-left">
                          <th scope="col" className="py-1 pr-2 font-semibold">Session</th>
                          <th scope="col" className="py-1 pr-2 font-semibold">Date</th>
                          <th scope="col" className="py-1 text-right font-semibold">Estimated 1RM</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trendBand.rows.map(row=> (
                          <tr key={row.session} className="border-b border-line/60">
                            <th scope="row" className="py-1 pr-2 text-left font-normal">{row.session}</th>
                            <td className="py-1 pr-2">{row.date}</td>
                            <td className="py-1 text-right">{fmtWeight(row.e1rm, unitsPref)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </figure>
            )}
            <div className="rounded-lg bg-surface2 px-3 py-2">
              <p className="text-xs font-bold">Next step: {exerciseSummary.recommendation.reason}</p>
              <details className="mt-1">
                <summary className="text-[11px] font-semibold cursor-pointer">Show the rule and evidence</summary>
                <p className="text-[11px] text-ink3 mt-1">{exerciseSummary.recommendation.rule}</p>
                <ul className="mt-1 space-y-0.5 text-[11px] text-ink3">
                  {exerciseSummary.recommendation.evidence.map((item, index)=> <li key={index}>• {item}</li>)}
                </ul>
              </details>
            </div>
            <ul className="space-y-1.5">
              {exerciseSummary.rows.slice(-5).reverse().map(row=> (
                <li key={row.sessionId || `${row.dateISO}-${row.title}`} className="flex items-center gap-2 text-xs rounded-lg px-3 py-2 bg-surface2">
                  <span className="font-bold tabular-nums w-20">{row.dateISO}</span>
                  <span>{row.sets} sets • {fmtWeight(row.volumeKg, unitsPref)} volume</span>
                  <span className="ml-auto text-ink3">{row.best ? `${row.best.weightKg ? `${fmtWeight(row.best.weightKg, unitsPref)} × ` : ''}${row.best.reps}` : 'no loaded best'}</span>
                </li>
              ))}
            </ul>
            {investigation && (
              <div className="rounded-lg border border-review/40 bg-reviewsoft px-3 py-2 space-y-1.5" data-testid="plateau-investigation">
                <p className="text-xs font-bold text-review">🔎 Why is this stalled? — {investigation.diagnosis}</p>
                <ul className="space-y-1">
                  {investigation.checks.map((check)=> (
                    <li key={check.id} className="text-[11px] leading-snug">
                      <span className={`font-bold ${check.verdict === 'cause' ? 'text-review' : check.verdict === 'clear' ? 'text-success' : 'text-ink3'}`}>{check.verdict === 'cause' ? '⚠' : check.verdict === 'clear' ? '✓' : '?'} {check.label}:</span>{' '}
                      <span className="text-ink2">{check.finding}</span>
                      {check.evidence.length ? <span className="block text-ink3">{check.evidence.join(' · ')}</span> : null}
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-ink"><span className="font-bold">Try one change:</span> {investigation.recommendation.action}</p>
              </div>
            )}
          </>
        )}
      </section>

      {noteRecs.length>0 && (
        <section className="rounded-xl border border-line bg-surface p-3">
          <h3 className="text-sm font-bold">Notes → next recommendations</h3>
          <p className="text-xs text-ink3">Extracted from your session notes — review and apply next time you train that movement.</p>
          <ul className="mt-2 space-y-1.5">
            {noteRecs.slice(-5).map((r,i)=> (
              <li key={i} className="text-xs rounded-lg px-3 py-2 bg-surface2">
                <span className="font-bold">{r.dateISO}</span> — {r.hints.join(', ')} <span className="text-ink3">“{r.note.slice(0,80)}”</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {expert && (
      <section className="rounded-xl border border-line bg-surface p-3 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Deload logic check</h3>
          <span className={`text-[11px] font-bold px-2 py-1 rounded-full border ${deloadValidation.decision.yes ? 'bg-reviewsoft border-review/30 text-review' : 'bg-surface2 border-line text-ink3'}`}>{deloadValidation.decision.yes ? 'consider deload' : 'hold'} </span>
        </div>
        <p className="text-xs text-ink3">{deloadValidation.decision.reason}</p>
        <p className="text-[11px] text-ink3">Signals: {deloadValidation.decision.signals.length ? deloadValidation.decision.signals.join(' • ') : 'none'} • {deloadValidation.note}</p>
      </section>
      )}

      {expert && (
      <section className="rounded-xl border border-line bg-surface p-3 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Historical recommendation check</h3>
          <span className="text-[11px] font-bold px-2 py-1 rounded-full border border-line bg-surface2">{calibration.status}</span>
        </div>
        <p className="text-xs text-ink3">{calibration.samples} point-in-time comparisons, replayed against <strong className="text-ink">your own logged history</strong>. Future sessions are hidden while each recommendation is reconstructed; what you actually lifted is scored afterward.</p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <span>{calibration.meanAbsErrorKg == null ? '—' : `${fmtWeight(calibration.meanAbsErrorKg, unitsPref)} load MAE`}</span>
          <span>{calibration.meanAbsErrorReps == null ? '—' : `${calibration.meanAbsErrorReps} rep MAE`}</span>
          <span>{calibration.hitRate == null ? '—' : `${Math.round(calibration.hitRate * 100)}% within tolerance`}</span>
        </div>
        <p className="text-[11px] text-ink3">{calibration.note}</p>
      </section>
      )}

      {longitudinal?.calibration && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Coaching calibration">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold">Coaching calibration</h3>
            <span className={`text-[11px] font-bold px-2 py-1 rounded-full border ${coaching.active ? 'bg-successsoft border-success/30 text-ink' : 'bg-surface2 border-line text-ink3'}`}>{coaching.active ? 'calibrated' : 'gathering'}</span>
          </div>
          <p className="text-xs text-ink3">{coaching.headline}</p>
          <p className="text-[11px] text-ink3">{coaching.detail}</p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
            <span>{coaching.observed} prospective</span>
            <span>{coaching.resolved} outcomes</span>
            <span>success {fmtPct(coaching.successRate)}</span>
            <span>{coaching.overRate != null ? `${Math.round(coaching.overRate * 100)}% too-fast` : 'tendency —'}</span>
            <span>{coaching.underRate != null ? `${Math.round(coaching.underRate * 100)}% too-safe` : ''}</span>
            <span className="text-ink3">confidence {coaching.confidenceQuality}</span>
          </div>
          {expert && (
          <details className="rounded-lg bg-surface2 px-3 py-2">
            <summary className="text-[11px] font-bold cursor-pointer">Segment calibration (prospective only)</summary>
            <div className="mt-2 space-y-2 text-[11px] text-ink3">
              <p><span className="font-bold text-ink">By confidence</span></p>
              {Object.values(longitudinal.calibration.byConfidenceBand || {}).filter(seg=> seg.conclusive).slice(0, 6).map(seg=> (
                <p key={seg.key}>{seg.key}: {Math.round((seg.successRate||0)*100)}% success • {Math.round((seg.overPrescriptionRate||0)*100)}% over • {Math.round((seg.underPrescriptionRate||0)*100)}% under • err {seg.calibrationError ?? '—'} • n={seg.sampleSize}</p>
              ))}
              <p><span className="font-bold text-ink">By experience</span></p>
              {Object.values(longitudinal.calibration.byExperience || {}).filter(seg=> seg.conclusive).slice(0, 6).map(seg=> (
                <p key={seg.key}>{seg.key}: {Math.round((seg.successRate||0)*100)}% success • n={seg.sampleSize}</p>
              ))}
              <p>Excluded reconstructed/imported recommendations: {longitudinal.calibration.excludedReconstructed || 0}. Rates below {longitudinal.calibration.minimumSamples} pairs are withheld and shrunk toward the default.</p>
            </div>
          </details>
          )}
          <p className="text-[11px] text-ink3">{coaching.note}</p>
        </section>
      )}

      {expert && longitudinal?.evaluation?.primaryComparison && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Coaching evidence">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold">Coaching evidence</h3>
            <span className={`text-[11px] font-bold px-2 py-1 rounded-full border ${evidence.status === 'descriptive' ? 'bg-successsoft border-success/30 text-ink' : 'bg-surface2 border-line text-ink3'}`}>{evidence.status}</span>
          </div>
          <div className="space-y-1">
            {evidence.lines.map(line=> (
              <p key={line} className="text-xs text-ink3">{line}</p>
            ))}
          </div>
          <p className="text-[11px] text-ink3">Across {evidence.users} assigned user{evidence.users === 1 ? '' : 's'} · {evidence.observed} assigned transitions. Assigned-arm comparison, personal calibration, retrospective replay and shadow agreement are different sources — they are never mixed.</p>
          <details className="rounded-lg bg-surface2 px-3 py-2">
            <summary className="text-[11px] font-bold cursor-pointer">Evidence sources</summary>
            <div className="mt-2 space-y-1 text-[11px] text-ink3">
              <p><span className="font-bold text-ink">Assigned.</span> {evidence.evidenceKinds.assigned}</p>
              <p><span className="font-bold text-ink">Personal.</span> {evidence.evidenceKinds.personal}</p>
              <p><span className="font-bold text-ink">Replay.</span> {evidence.evidenceKinds.replay}</p>
              <p><span className="font-bold text-ink">Shadow.</span> {evidence.evidenceKinds.shadow}</p>
              <p><span className="font-bold text-ink">External.</span> {evidence.evidenceKinds.external}</p>
              {evidence.note && <p>{evidence.note}</p>}
            </div>
          </details>
          {longitudinal?.fieldComparison && (
          <details className="rounded-lg bg-surface2 px-3 py-2">
            <summary className="text-[11px] font-bold cursor-pointer">Prescription difficulty / decision agreement (secondary diagnostic)</summary>
            <div className="mt-2 space-y-1 text-[11px] text-ink3">
              <p>{shadow.label}</p>
              {shadow.lines.map(line=> (
                <p key={line}>{line}</p>
              ))}
              {shadow.realised && (
                <p>Realised difficulty on those transitions: failed-set rate {shadow.realised.failedSetRate == null ? '—' : `${Math.round(shadow.realised.failedSetRate * 100)}%`} · over-prescribed {shadow.realised.overPrescriptionShare == null ? '—' : `${Math.round(shadow.realised.overPrescriptionShare * 100)}%`} / under-prescribed {shadow.realised.underPrescriptionShare == null ? '—' : `${Math.round(shadow.realised.underPrescriptionShare * 100)}%`}.</p>
              )}
            </div>
          </details>
          )}
        </section>
      )}

      {evaluation && evaluation.totalRecords > 0 && (
        <section className="rounded-xl border border-line bg-surface p-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold">Real-world validation (longitudinal)</h3>
            <span className="text-[11px] font-bold px-2 py-1 rounded-full border border-line bg-surface2">{evaluation.resolvedCount ?? `${evaluation.overall.resolved}/${evaluation.totalRecords}`}</span>
          </div>
          <p className="text-xs text-ink3">{evaluation.overall.resolved} resolved recommendation→outcome pair{evaluation.overall.resolved === 1 ? '' : 's'} recorded before each workout. Stored separately from training history; recommendations are never calibrated on future sessions.</p>
          <div className="rounded-lg bg-surface2 px-3 py-2.5">
            <p className="text-xs font-bold">Overall</p>
            <p className="text-[11px] text-ink3 mt-1">{formatSegment(evaluation.overall)}</p>
          </div>
          <details>
            <summary className="cursor-pointer text-[11px] font-semibold">Segments — training age, movement, equipment, exercise</summary>
            <div className="mt-2 space-y-2 text-[11px] text-ink3">
              {[['By training age', evaluation.byTrainingAge], ['By movement pattern', evaluation.byMovementPattern], ['By equipment', evaluation.byEquipmentClass]].map(([label, groups])=> (
                <div key={label}>
                  <p className="font-bold text-ink">{label}</p>
                  <ul className="mt-0.5 space-y-0.5">
                    {Object.values(groups || {}).map(segment=> (
                      <li key={segment.key}>{segment.key}: {formatSegment(segment)}</li>
                    ))}
                  </ul>
                </div>
              ))}
              {!!Object.keys(evaluation.byExercise || {}).length && (
                <div>
                  <p className="font-bold text-ink">By exercise</p>
                  <ul className="mt-0.5 space-y-0.5">
                    {Object.values(evaluation.byExercise).slice(0, 6).map(segment=> (
                      <li key={segment.key}>{EXERCISE_BY_ID[segment.key]?.name || segment.key}: {formatSegment(segment)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
          <p className="text-[11px] text-ink3">{evaluation.note}</p>
        </section>
      )}

      <TrainingProfileCard store={store} />

      <section className="rounded-xl border border-line bg-surface p-3" aria-label="Training experiments">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-bold">Training experiments</h3>
          {canManageExperiments ? (
            <button
              type="button"
              onClick={()=> { setExperimentFormOpen(o=> !o); setExperimentMsg(null); }}
              className="ml-auto text-[11px] font-bold underline underline-offset-2 min-h-11 px-2 inline-flex items-center"
              data-testid="experiment-new"
            >{experimentFormOpen ? 'Close' : '+ New'}</button>
          ) : <span className="ml-auto text-[11px] text-ink3">Your own A/B test, tracked honestly</span>}
        </div>
        {experimentMsg ? <p className="text-[11px] text-ink mt-1" role="status" data-testid="experiment-msg">{experimentMsg}</p> : null}
        {experimentFormOpen && (
          <ExperimentForm
            history={history}
            exerciseOptions={exerciseOptions}
            initial={experimentSuggestion}
            onSubmit={submitExperiment}
            onCancel={()=> setExperimentFormOpen(false)}
          />
        )}
        {!experimentFormOpen && !experimentEvaluations.length && experimentSuggestion && canManageExperiments ? (
          <div className="mt-2 rounded-lg bg-surface2 px-3 py-2" data-testid="experiment-suggestion">
            <p className="text-xs font-bold">Suggested next: {experimentSuggestion.name}</p>
            <p className="text-[11px] text-ink2 mt-0.5">{experimentSuggestion.question}</p>
            <button type="button" onClick={()=> setExperimentFormOpen(true)} className="mt-1.5 text-[11px] font-bold underline underline-offset-2 min-h-11 px-1 inline-flex items-center">Set it up</button>
          </div>
        ) : null}
        {!experimentEvaluations.length && !experimentSuggestion ? (
          <p className="text-xs text-ink3 mt-2">No experiments yet. Track one of your own training questions with your logged data — e.g. “does 16 weekly chest sets beat 12?”</p>
        ) : experimentEvaluations.length ? (
          <ul className="mt-2 space-y-2">
            {experimentEvaluations.map(({ experiment, evaluation })=> {
              const daysLeft = experimentDaysRemaining(experiment, today);
              const statusLabel = experiment.status === 'completed'
                ? `Concluded: ${experiment.result || 'inconclusive'}`
                : experiment.status === 'cancelled' ? 'Cancelled'
                : evaluation.phase === 'baseline' ? 'Baseline phase'
                : `Intervention — ${daysLeft != null ? `${daysLeft} days left` : 'running'}`;
              return (
                <li key={experiment.id} className="rounded-lg bg-surface2 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 text-xs font-bold break-words">{experiment.name}</p>
                    <span className={`ml-auto shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${experiment.status === 'completed' ? 'border-success text-success' : 'border-line text-ink3'}`}>{statusLabel}</span>
                  </div>
                  <p className="text-[11px] text-ink2 mt-0.5">{experiment.question}</p>
                  <p className="text-[11px] text-ink3 mt-1">
                    {evaluation.baselineMean != null ? `Baseline ~${evaluation.baselineMean}` : 'Baseline —'} → {evaluation.interventionMean != null ? `intervention ~${evaluation.interventionMean}` : 'intervention —'} · confidence {evaluation.confidence}
                    {experiment.conclusionNote ? ` · ${experiment.conclusionNote}` : ''}
                  </p>
                  {/* Honest limitations (P2.8): a concluded experiment with
                      thin data says so — "inconclusive" is a valid result. */}
                  {experiment.status === 'completed' && evaluation.confidence === 'low' ? (
                    <p className="text-[10px] text-ink3 mt-0.5">Limitations: not enough comparable data for a firm call — treat this as indicative, not proven.</p>
                  ) : null}
                  {canManageExperiments && experiment.status === 'active' ? (
                    <div className="mt-1.5 flex gap-3">
                      <button type="button" onClick={()=> doConclude(experiment.id)} className="text-[11px] font-bold underline underline-offset-2" data-testid="experiment-conclude">Conclude now</button>
                      <button type="button" onClick={()=> doCancel(experiment.id)} className="text-[11px] text-ink3 underline underline-offset-2">Cancel</button>
                    </div>
                  ) : canManageExperiments ? (
                    <button type="button" onClick={()=> doDeleteExperiment(experiment.id)} className="mt-1.5 text-[11px] text-ink3 underline underline-offset-2" data-testid="experiment-delete">Remove</button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <section className="rounded-xl border border-line bg-surface p-3">
        <h3 className="text-sm font-bold">History</h3>
        {!history.length ? <p className="text-sm text-ink3 mt-2">Your logged sessions land here — newest first, with sets, notes and the prescriptions you were given. Schedule a program in Train and run it from Today to fill this in.</p> : (
          <SessionHistoryList history={history} unitsPref={unitsPref} onRepeat={onRepeat} />
        )}
      </section>
    </div>
  );
}

// History, newest first, paginated: render HISTORY_PAGE sessions at a time and
// append on demand. A year of training is 150+ sessions whose set summaries
// are expensive JSX; mounting all of them up front stalls the Progress tab
// exactly when it already runs its evaluation. (max-h-80 scroll kept.)
const HISTORY_PAGE = 15;

function SessionHistoryList({ history, loadHistory, unitsPref = 'kg', onRepeat = null }){
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE);
  const visible = useMemo(()=> [...history].slice(-visibleCount).reverse(), [history, visibleCount]);
  const remaining = Math.max(0, history.length - visibleCount);
  return (
    <div>
      {(!loadHistory || remaining > 0) && <p className="text-[11px] text-ink3 mt-1" role="status">Showing {visible.length} of {history.length} sessions</p>}
      <ul className="mt-2 space-y-2 max-h-80 overflow-auto pr-1">
        {visible.map(h=> (
          <li key={h.id} className="relative flow-root rounded-lg bg-surface2 px-3 py-2">
            {onRepeat && (h.blocks || []).length > 0 && (
              <button type="button" onClick={()=> { const session = buildQuickSession({ exerciseIds: [...new Set(h.blocks.map(b=> b.exerciseId))], history: loadHistory || history, ...(h.title ? { title: h.title } : {}) }); if(session) onRepeat(session); }}
                aria-label={`Repeat ${h.title || 'workout'} from ${h.dateISO}`} className="float-right ml-2 min-h-11 rounded-full border border-line bg-surface px-3 text-xs font-bold">Repeat</button>
            )}
            <p className="text-sm font-bold">{h.title || 'Workout'} <span className="text-xs text-ink3">• {h.dateISO}{h.week != null && h.day != null ? ` • W${h.week} D${h.day}` : ''}{h.gym ? ` • ${h.gym}` : ''}</span></p>
            {h.blocks.map((b, i)=> (
              <p key={i} className="text-xs text-ink3 mt-1 break-words">
                <span className="font-bold text-ink2">{EXERCISE_BY_ID[b.exerciseId]?.name || b.exerciseId}</span>{' '}
                {b.sets.map(s=> `${s.reps}${s.weightKg ? ` @ ${fmtWeight(s.weightKg, unitsPref)}` : ''}${s.side ? ` ${s.side}` : ''}${s.rom ? ` ${s.rom}` : ''}`).join(', ')}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <button onClick={()=> setVisibleCount(c=> c + HISTORY_PAGE)} className="mt-2 w-full btn btn-secondary min-h-11 rounded-lg text-xs font-bold">
          Load {Math.min(HISTORY_PAGE, remaining)} older sessions ({remaining} hidden)
        </button>
      )}
    </div>
  );
}

// Training calendar (Hevy/Strong-style): the days you trained, a month at a
// time. Read-only; history stays the source of truth.
function TrainingCalendar({ history, today, unitsPref, onRepeat }){
  const [selected, select] = useState(null);
  const days = useMemo(()=> sessionsByDay(history), [history]);
  const [ym, setYm] = useState(()=> ({ year: Number(String(today).slice(0, 4)), month: Number(String(today).slice(5, 7)) }));
  const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const dates = monthGrid(ym.year, ym.month).flat();
  const sessions = days.get(selected);
  function move(n){
    select(null);
    setYm(shiftMonth(ym, n));
  }
  const title = new Date(Date.UTC(ym.year, ym.month - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className="pt-1" data-testid="training-calendar">
      <div className="flex items-center gap-1">
        <button type="button" onClick={()=> move(-1)} aria-label="Previous month" className="min-h-11 min-w-11 rounded-full text-sm font-bold">‹</button>
        <p aria-live="polite" className="flex-1 text-center text-xs font-bold">{title}</p>
        <button type="button" onClick={()=> move(1)} aria-label="Next month" className="min-h-11 min-w-11 rounded-full text-sm font-bold">›</button>
      </div>
      <p className="text-xs text-ink3 text-center" role="status">
        {sessions ? `${sessions.length} session${sessions.length === 1 ? '' : 's'} on ${Number(selected.slice(8))} ${title}` : dates.some(d=> days.has(d)) ? 'Choose a training day to see your sets.' : 'No sessions logged this month.'}
      </p>
      <div className="training-month mt-2">
        <div className="training-days grid grid-cols-7 text-center text-xs tabular-nums">
          {weekdays.map(day=> <span key={day} aria-hidden className="text-ink3">{day}</span>)}
          {dates.map((d, i)=> days.has(d) ? (
            <button key={d} type="button" aria-label={`${d}, trained`} aria-pressed={selected === d}
              onClick={()=> select(selected === d ? null : d)}
              className={`min-h-11 min-w-11 rounded-lg font-bold underline underline-offset-4 ${selected === d ? 'bg-ink text-surface' : 'bg-success/25 text-ink'} ${d === today ? 'ring-1 ring-ink' : ''}`}>
              <span className="compact-weekday">{weekdays[i % 7]} </span>{Number(d.slice(8))}
            </button>
          ) : <span key={i} className={`grid place-items-center text-ink3 ${d && d === today ? 'ring-1 ring-ink rounded-lg' : ''}`}>{d && Number(d.slice(8))}</span>)}
        </div>
      </div>
      {sessions && <SessionHistoryList key={selected} history={sessions} loadHistory={history} unitsPref={unitsPref} onRepeat={onRepeat} />}
    </div>
  );
}

// Start-experiment form: preset-backed, minimal by design. The claim is what
// matters — Arise measures the outcome from logged history and never verifies
// the user "did" the change (see trainingExperiments.js posture).
function ExperimentForm({ history = [], exerciseOptions = [], initial = null, onSubmit, onCancel }){
  const [name, setName] = useState(initial?.name || '');
  const [question, setQuestion] = useState(initial?.question || '');
  const [exerciseId, setExerciseId] = useState(initial?.exerciseId || '');
  const [interventionNote, setInterventionNote] = useState('');
  const [metric, setMetric] = useState(initial?.metric || 'strength');
  const hasHistory = history.length > 0;
  const canSubmit = hasHistory && name.trim() && (exerciseId || metric === 'session-quality');
  return (
    <form
      className="mt-2 rounded-lg border border-line bg-surface2 px-3 py-2 space-y-2"
      onSubmit={(e)=> { e.preventDefault(); if(canSubmit) onSubmit({ name, question, exerciseId: exerciseId || null, interventionNote: interventionNote || null, metric }); }}
      data-testid="experiment-form"
    >
      {/* Productised flow (P2.8): ordinary users start from a QUESTION, not a
          form. Presets are the engine's own EXPERIMENT_PRESETS — the baseline
          still comes from history that already exists. */}
      <div>
        <span className="block text-[10px] font-bold uppercase tracking-wider text-ink3">Ask a question</span>
        <div className="mt-1 flex flex-wrap gap-1">
          {EXPERIMENT_PRESETS.map(preset=> (
            <button
              key={preset.id}
              type="button"
              onClick={()=> { setName(preset.label); setQuestion(preset.question); setMetric(preset.metric || 'strength'); }}
              className="rounded-full border border-line bg-surface px-2.5 py-1.5 text-[10px] font-bold text-ink2 hover:border-ink3 min-h-11"
            >{preset.label}</button>
          ))}
        </div>
        <p className="text-[10px] text-ink3 mt-1">Tap a question or write your own — Arise builds the baseline from your logged history automatically.</p>
      </div>
      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-ink3" htmlFor="experiment-name">What are you testing?</label>
        <input
          id="experiment-name"
          value={name}
          onChange={(e)=> setName(e.target.value)}
          placeholder="e.g. Bench: 5–8 vs 8–12 reps"
          className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-xs"
        />
      </div>
      {question ? <p className="text-[11px] text-ink2">Question: {question}</p> : null}
      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-ink3" htmlFor="experiment-exercise">Exercise</label>
        <select
          id="experiment-exercise"
          data-testid="experiment-exercise-select"
          value={exerciseId}
          onChange={(e)=> setExerciseId(e.target.value)}
          className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-xs"
        >
          <option value="">Choose an exercise…</option>
          {exerciseOptions.map((id)=> <option key={id} value={id}>{EXERCISE_BY_ID[id]?.name || id}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-ink3" htmlFor="experiment-note">What will you change?</label>
        <input
          id="experiment-note"
          value={interventionNote}
          onChange={(e)=> setInterventionNote(e.target.value)}
          placeholder="e.g. Switching bench to 5–8 reps"
          className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-xs"
        />
      </div>
      {!hasHistory ? <p className="text-[11px] text-ink3">Log at least one session first — the baseline comes from history that already exists.</p> : null}
      <div className="flex gap-3">
        <button type="submit" disabled={!canSubmit} className="btn btn-primary min-h-11 rounded-lg px-4 text-xs font-bold disabled:opacity-50" data-testid="experiment-submit">Start experiment</button>
        <button type="button" onClick={onCancel} className="text-[11px] font-bold underline underline-offset-2 min-h-11 px-2 inline-flex items-center">Never mind</button>
      </div>
    </form>
  );
}
