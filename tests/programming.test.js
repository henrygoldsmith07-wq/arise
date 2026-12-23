import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptScheduleForEquipment,
  adaptActiveSchedule,
  exerciseHistorySummary,
  missedWorkoutRecovery,
  plateauDetection,
  programAdherence,
  progressionExplanation,
  recommendationCalibration,
  recordProgramStart,
  replanSchedule,
  PAUSE_WEEKS,
  pauseProgramme,
  programmePauseState,
  resumeProgramme,
  shortWorkoutMode,
  validateDeloadLogic,
  isoToday,
} from '../src/lib/programming.js';

const session = (id, dateISO, exerciseId = 'bench-press-dumbbell', reps = '8', weightKg = '20', extra = {}) => ({
  id, dateISO, ...extra,
  blocks: [{ exerciseId, sets: [{ reps, weightKg, rpe: '7' }] }],
});

describe('programming layer', ()=>{
  it('returns a transparent progression decision with evidence and a rule', ()=>{
    const result = progressionExplanation({
      exerciseId: 'bench-press-dumbbell',
      targetReps: '8–12',
      history: [session('a', '2026-01-01')],
    });
    assert.equal(result.exerciseName, 'Dumbbell Bench Press');
    assert.equal(result.confidence, 'low');
    assert.ok(result.evidence.some(line=> line.includes('20kg')));
    assert.ok(result.rule.length > 10);
  });

  it('detects a genuine plateau but attributes a fatigue run separately', ()=>{
    const flat = ['2026-01-01', '2026-01-05', '2026-01-09', '2026-01-13'].map((dateISO, i)=> session(`f${i}`, dateISO, 'barbell-squat', '8', '40'));
    const genuine = plateauDetection(flat, 'barbell-squat', { readinessLog: flat.map(h=> ({ dateISO: h.dateISO, score: 75 })) });
    assert.equal(genuine.detected, true);
    assert.equal(genuine.status, 'plateau');

    const tired = flat.map((h, i)=> ({ ...h, id: `t${i}`, note: i > 1 ? 'sore and tired' : '', blocks: [{ exerciseId: 'barbell-squat', sets: [{ reps: '8', weightKg: '40', rpe: i > 1 ? '10' : '7' }] }] }));
    const fatigue = plateauDetection(tired, 'barbell-squat', { readinessLog: tired.map(h=> ({ dateISO: h.dateISO, score: h.id === 't2' || h.id === 't3' ? 20 : 75 })) });
    assert.equal(fatigue.detected, false);
    assert.equal(fatigue.status, 'fatigue');
  });

  it('measures adherence and moves missed sessions forward in order', ()=>{
    const schedule = {
      programId: 'starter-3x',
      sessions: [
        { id: 's1', dateISO: '2026-08-15', week: 1, title: 'A', blocks: [] },
        { id: 's2', dateISO: '2026-08-17', week: 1, title: 'B', blocks: [] },
        { id: 's3', dateISO: '2026-08-19', week: 1, title: 'C', blocks: [] },
      ],
    };
    const history = [{ id: 's2', dateISO: '2026-08-17', blocks: [] }];
    const adherence = programAdherence(schedule, history, { today: '2026-08-19' });
    assert.equal(adherence.completed, 1);
    assert.equal(adherence.missed, 1);
    assert.equal(adherence.due, 2);
    assert.equal(missedWorkoutRecovery(schedule, history, { today: '2026-08-19' }).needed, true);

    const replanned = replanSchedule(schedule, history, { today: '2026-08-19' });
    assert.equal(replanned.changed, true);
    // Smallest useful adjustment: s3 is due TODAY, not missed, so it keeps its
    // date; the missed s1 folds forward into the next free slot after today
    // instead of stealing today's slot and pushing the whole programme back.
    assert.deepEqual(Object.fromEntries(replanned.schedule.sessions.map(s=> [s.id, s.dateISO])), { s1: '2026-08-21', s2: '2026-08-17', s3: '2026-08-19' });
  });

  it('re-plan leaves non-colliding future sessions exactly where they were', ()=>{
    // B missed; C upcoming with comfortable spacing. Only B folds forward —
    // C must NOT be re-dated (smallest useful adjustment, not a cascade).
    const schedule = {
      programId: 'starter-3x',
      sessions: [
        { id: 's1', dateISO: '2026-09-01', week: 1, title: 'A', status: 'done', blocks: [] },
        { id: 's2', dateISO: '2026-09-03', week: 1, title: 'B', blocks: [] },
        { id: 's3', dateISO: '2026-09-08', week: 2, title: 'C', blocks: [] },
      ],
    };
    const replanned = replanSchedule(schedule, [], { today: '2026-09-06', spacingDays: 2 });
    assert.deepEqual(Object.fromEntries(replanned.schedule.sessions.map(s=> [s.id, s.dateISO])), { s1: '2026-09-01', s2: '2026-09-06', s3: '2026-09-08' });
  });

  it('re-plan never folds two sessions onto the same day', ()=>{
    const schedule = {
      programId: 'starter-3x',
      sessions: [
        { id: 'a', dateISO: '2026-01-01', week: 1, blocks: [] },
        { id: 'b', dateISO: '2026-01-03', week: 1, blocks: [] },
        { id: 'c', dateISO: '2026-01-05', week: 1, blocks: [] },
        { id: 'd', dateISO: '2026-01-12', week: 2, blocks: [] },
        { id: 'e', dateISO: '2026-01-14', week: 2, blocks: [] },
      ],
    };
    const replanned = replanSchedule(schedule, [], { today: '2026-01-10', spacingDays: 2 });
    const dates = replanned.schedule.sessions.map(s=> s.dateISO);
    assert.equal(new Set(dates).size, dates.length, `duplicate dates: ${dates.join(', ')}`);
    assert.deepEqual(dates, ['2026-01-10', '2026-01-12', '2026-01-14', '2026-01-16', '2026-01-18']);
  });

  it('re-plan keeps a missed session off a day that already has a completed session', ()=>{
    const schedule = {
      programId: 'starter-3x',
      sessions: [
        { id: 's1', dateISO: '2026-08-15', week: 1, blocks: [] },
        { id: 's2', dateISO: '2026-08-17', week: 1, blocks: [] },
        { id: 's3', dateISO: '2026-08-19', week: 1, blocks: [] },
      ],
    };
    const history = [{ id: 's2', dateISO: '2026-08-17', blocks: [] }];
    const replanned = replanSchedule(schedule, history, { today: '2026-08-17', spacingDays: 2 });
    const byId = Object.fromEntries(replanned.schedule.sessions.map(s=> [s.id, s.dateISO]));
    assert.equal(byId.s2, '2026-08-17', 'completed session keeps its date');
    assert.notEqual(byId.s1, '2026-08-17', 'missed session must not land on the completed session day');
    assert.equal(byId.s1, '2026-08-19');
    assert.equal(byId.s3, '2026-08-21');
    assert.equal(new Set(Object.values(byId)).size, 3);
  });

  it('creates a short workout without mutating the planned session', ()=>{
    const planned = {
      id: 's1',
      title: 'Full body',
      blocks: [
        { exerciseId: 'bodyweight-squat', sets: 3, reps: '8–12', restSec: 90 },
        { exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12', restSec: 90 },
        { exerciseId: 'dumbbell-row', sets: 3, reps: '8–12', restSec: 90 },
        { exerciseId: 'plank', sets: 3, reps: '30–45s', restSec: 60 },
      ],
    };
    const result = shortWorkoutMode(planned, { minutes: 12 });
    assert.equal(result.changed, true);
    assert.equal(result.session.mode, 'short');
    assert.ok(result.omittedExerciseIds.length > 0);
    assert.equal(planned.blocks.length, 4);
  });

  it('short mode trims the only conditioning block to fit instead of dropping it', ()=>{
    // A session whose single timed (conditioning) block dwarfs the rest: the
    // old greedy pass dropped the walk entirely and delivered a strength-only
    // "short" session. The trimmed walk preserves the session's intent.
    const planned = {
      id: 's2',
      title: 'Move & breathe',
      blocks: [
        { exerciseId: 'brisk-walk', sets: 1, reps: '20–30 min', restSec: 0 },
        { exerciseId: 'glute-bridge', sets: 3, reps: '12–15', restSec: 45 },
        { exerciseId: 'dead-bug', sets: 3, reps: '8 each', restSec: 45 },
      ],
    };
    // 35-minute cap: the whole session is ~41 min, the walk alone is 30 — a
    // greedy keep-whole-or-drop pass would omit the walk (leaving 12 min of
    // isolation). Trimming it to the remaining budget keeps conditioning in.
    const result = shortWorkoutMode(planned, { minutes: 35 });
    assert.equal(result.changed, true);
    const walk = result.session.blocks.find(b => b.exerciseId === 'brisk-walk');
    assert.ok(walk, 'the conditioning block must survive the cap');
    assert.ok(/min/.test(walk.reps), 'the walk must be trimmed to a timed prescription');
    assert.notEqual(walk.reps, planned.blocks[0].reps, 'the trimmed prescription must differ from the original');
    assert.ok(result.estimatedDurationMin <= 36, 'the capped session should land on the requested budget');
    assert.equal(planned.blocks[0].reps, '20–30 min');
  });

  it('short mode uses the time budget — omissions alone must not slash per-block volume twice', ()=>{
    const planned = {
      id: 's3',
      title: 'Move & breathe',
      blocks: [
        { exerciseId: 'brisk-walk', sets: 1, reps: '20–30 min', restSec: 0 },
        { exerciseId: 'glute-bridge', sets: 3, reps: '12–15', restSec: 45 },
        { exerciseId: 'band-lateral-raise', sets: 3, reps: '12–15', restSec: 45 },
        { exerciseId: 'dead-bug', sets: 3, reps: '8 each', restSec: 45 },
      ],
    };
    // 15-minute cap: two blocks fit whole. The fit ratio is computed from the
    // SELECTED blocks, so their sets must stay whole — not be ratio-slashed a
    // second time because the omitted 30-minute walk used to be in scope.
    const result = shortWorkoutMode(planned, { minutes: 15 });
    assert.equal(result.changed, true);
    assert.ok(result.estimatedDurationMin >= 10, `expected the budget to be used, got ${result.estimatedDurationMin} min`);
    for(const block of result.session.blocks){
      if(block.shortOriginalSets) assert.equal(block.sets, block.shortOriginalSets, 'kept blocks should not be slashed again');
    }
  });

  it('adapts an active schedule when kit changes', ()=>{
    const schedule = { sessions: [{ id: 's1', blocks: [{ exerciseId: 'barbell-squat', sets: 3, reps: '5' }] }] };
    const result = adaptScheduleForEquipment(schedule, ['bodyweight'], []);
    assert.equal(result.changed, true);
    assert.equal(result.substitutions.length, 1);
    assert.notEqual(result.schedule.sessions[0].blocks[0].exerciseId, 'barbell-squat');
  });

  it('feeds repeated performance into the next programme session and is idempotent', ()=>{
    const schedule = {
      programId: 'starter-3x',
      startDateISO: '2026-01-01',
      sessions: [
        { id: 'p1', dateISO: '2026-01-01', status: 'done', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
        { id: 'p2', dateISO: '2026-01-08', status: 'done', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
        { id: 'p3', dateISO: '2026-01-15', status: 'planned', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
      ],
    };
    const history = [
      { id: 'p1', dateISO: '2026-01-01', programId: 'starter-3x', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: '12', weightKg: '20', rpe: '7' }, { reps: '12', weightKg: '20', rpe: '7' }, { reps: '12', weightKg: '20', rpe: '7' }] }] },
      { id: 'p2', dateISO: '2026-01-08', programId: 'starter-3x', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: '12', weightKg: '20', rpe: '7' }, { reps: '12', weightKg: '20', rpe: '7' }, { reps: '12', weightKg: '20', rpe: '7' }] }] },
    ];
    const result = adaptActiveSchedule(schedule, history, { availableEquipment: ['dumbbells', 'bench'] });
    assert.equal(result.changed, true);
    assert.equal(result.schedule.sessions.find(s=> s.id === 'p3').blocks[0].sets, 4);
    assert.equal(result.changes[0].kind, 'volume');
    assert.match(result.changes[0].reason, /two sessions/i);
    const replay = adaptActiveSchedule(result.schedule, history, { availableEquipment: ['dumbbells', 'bench'] });
    assert.equal(replay.changed, false);
  });

  it('reduces the next block after repeated high-effort difficulty', ()=>{
    const schedule = {
      programId: 'starter-3x',
      startDateISO: '2026-01-01',
      sessions: [
        { id: 'p1', dateISO: '2026-01-01', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
        { id: 'p2', dateISO: '2026-01-08', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
        { id: 'p3', dateISO: '2026-01-15', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
      ],
    };
    const history = [
      { id: 'p1', dateISO: '2026-01-01', programId: 'starter-3x', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: '8', weightKg: '20', rpe: '8', failed: true }, { reps: '8', weightKg: '20', rpe: '8' }] }] },
      { id: 'p2', dateISO: '2026-01-08', programId: 'starter-3x', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: '8', weightKg: '20', rpe: '8', failed: true }, { reps: '8', weightKg: '20', rpe: '8' }] }] },
    ];
    const result = adaptActiveSchedule(schedule, history);
    assert.equal(result.changed, true);
    assert.equal(result.schedule.sessions.find(s=> s.id === 'p3').blocks[0].sets, 2);
    assert.equal(result.changes[0].kind, 'repeated-difficulty');
  });

  it('summarises exercise history and keeps programme runs separate', ()=>{
    const history = [session('a', '2026-01-01'), session('b', '2026-01-08')];
    const summary = exerciseHistorySummary(history, 'bench-press-dumbbell');
    assert.equal(summary.sessions, 2);
    assert.equal(summary.last.dateISO, '2026-01-08');

    const entries = recordProgramStart([{ programId: 'starter-3x', version: 1, startDateISO: '2026-01-01', endDateISO: null }], {
      programId: 'strength-4x', version: 2, startDateISO: '2026-02-01',
    });
    assert.equal(entries.length, 2);
    assert.equal(entries[0].endDateISO, '2026-01-31');
    assert.equal(entries[1].programId, 'strength-4x');
  });

  it('excludes paused dates from missed workouts, recovery and the adherence denominator', ()=>{
    const sessions = ['01', '02', '03', '04'].map(id=> ({ id, dateISO: '2026-02-' + id }));
    const { schedule } = pauseProgramme({ sessions }, { today: '2026-02-03' });
    const history = [{ id: '01' }];
    const state = programAdherence(schedule, history, { today: '2026-02-05' });
    assert.equal(state.missed, 1);
    assert.equal(state.due, 1);
    assert.equal(state.toDateRate, 0.5);
    assert.equal(state.upcoming, 2);
    assert.equal(missedWorkoutRecovery(schedule, [...history, { id: '02' }], { today: '2026-02-05' }).needed, false);
    assert.equal(programAdherence(schedule, history, { today: '2026-02-10' }).missed, 3);
  });

  it('pauses a programme for a whole number of weeks and reports it until it expires', ()=>{
    const schedule = { programId: 'starter-3x', rev: 2, sessions: [
      { id: 'p1', dateISO: '2026-02-02', blocks: [] },
      { id: 'p2', dateISO: '2026-02-04', blocks: [] },
    ]};
    const paused = pauseProgramme(schedule, { weeks: 2, today: '2026-02-02' });
    assert.equal(paused.changed, true);
    assert.equal(paused.schedule.pausedAtISO, '2026-02-02');
    assert.equal(paused.schedule.pausedUntilISO, '2026-02-16');
    assert.equal(paused.schedule.rev, 3);
    assert.deepEqual(paused.schedule.sessions.map(s=> s.dateISO), ['2026-02-02', '2026-02-04'], 'pause moves no dates');
    // Unknown lengths clamp to one week; the offered lengths are the only ones.
    assert.equal(pauseProgramme(schedule, { weeks: 9, today: '2026-02-02' }).schedule.pausedUntilISO, '2026-02-09');
    assert.deepEqual([...PAUSE_WEEKS], [1, 2, 4]);
    assert.equal(programmePauseState(paused.schedule, '2026-02-15').paused, true);
    assert.equal(programmePauseState(paused.schedule, '2026-02-16').paused, false, 'expiry day reads as over');
    assert.equal(programmePauseState(schedule, '2026-02-02').paused, false);
    assert.equal(pauseProgramme(null, { today: '2026-02-02' }).changed, false);
  });

  it('resuming clears the pause and folds overdue sessions forward, done sessions untouched', ()=>{
    const schedule = { programId: 'starter-3x', sessions: [
      { id: 'p1', dateISO: '2026-02-02', status: 'done', blocks: [] },
      { id: 'p2', dateISO: '2026-02-04', blocks: [] },
      { id: 'p3', dateISO: '2026-02-06', blocks: [] },
      { id: 'p4', dateISO: '2026-02-09', blocks: [] },
    ]};
    const paused = pauseProgramme(schedule, { weeks: 1, today: '2026-02-02' }).schedule;
    const resumed = resumeProgramme(paused, [{ id: 'p1', dateISO: '2026-02-02', blocks: [] }], { today: '2026-02-10' });
    assert.equal(resumed.schedule.pausedUntilISO, undefined);
    assert.equal(resumed.schedule.pausedAtISO, undefined);
    assert.ok(resumed.moved.length >= 2, 'both overdue sessions folded forward');
    const byId = Object.fromEntries(resumed.schedule.sessions.map(s=> [s.id, s]));
    assert.equal(byId.p1.dateISO, '2026-02-02', 'done session keeps its date');
    assert.ok(byId.p2.dateISO >= '2026-02-10' && byId.p3.dateISO > byId.p2.dateISO && byId.p4.dateISO > byId.p3.dateISO, 'programme order and spacing survive');
    assert.match(resumed.reason, /Welcome back/);
    // Resuming a never-paused, on-track schedule changes nothing.
    const steady = resumeProgramme(schedule, [], { today: '2026-02-01' });
    assert.equal(steady.changed, false);
  });

  it('uses the local calendar day for today, not the UTC day', ()=>{
    const RealDate = globalThis.Date;
    class LocalDayDate extends RealDate {
      constructor(...args){
        if(args.length) super(...args);
        else super('2026-06-01T23:30:00.000Z');
      }
      getFullYear(){ return 2026; }
      getMonth(){ return 5; }
      getDate(){ return 2; }
      getUTCFullYear(){ return 2026; }
      getUTCMonth(){ return 5; }
      getUTCDate(){ return 1; }
    }
    globalThis.Date = LocalDayDate;
    try {
      assert.equal(isoToday(), '2026-06-02');
    } finally {
      globalThis.Date = RealDate;
    }
  });

  it('reports deload evidence and recommendation calibration limits', ()=>{
    const deload = validateDeloadLogic({ history: [], readinessLog: [] });
    assert.equal(deload.decision.yes, false);
    assert.equal(deload.confidence, 'low');
    const calibration = recommendationCalibration([]);
    assert.equal(calibration.status, 'insufficient');
    assert.equal(calibration.samples, 0);
    // The heavy replay engine is no longer shipped: the check is the light
    // point-in-time validation (same leak-safe slicing), with a hit rate.
    assert.equal('backtest' in calibration, false);
    assert.ok('hitRate' in calibration && 'meanAbsErrorKg' in calibration);
  });
});
