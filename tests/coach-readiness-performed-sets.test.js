import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrainingContext } from '../src/lib/aiCoach.js';
import { classifyReadiness } from '../src/lib/readinessClassifier.js';
import { reviewCompletedWeek } from '../src/lib/mesocycle.js';
import { scanPRs, noisySessionContext, sessionQuality } from '../src/lib/sessionQuality.js';
import { investigatePlateau } from '../src/lib/plateauInvestigation.js';
import { workoutQualityReport } from '../src/lib/workoutQualityReport.js';
import { plannedVsCompleted } from '../src/lib/data.js';
import { monthlyDigest } from '../src/lib/product.js';
import { pulseWorkoutPayload } from '../src/lib/pulse.js';

// Performed work is a completed set: skipped, failed and unfinished rows are
// not work the athlete did. Legacy rows carry no flags and stay performed.
const done = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: true, failed: false, skipped: false });
const skipped = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: false, skipped: true });
const failed = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: true, skipped: false });
const unfinished = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: false, skipped: false });
const sess = (id, dateISO, blocks) => ({ id, dateISO, blocks });
const block = (exerciseId, sets) => ({ exerciseId, sets });

describe('coach training context counts performed sets only', () => {
  it('buildTrainingContext ignores skipped, failed and unfinished sets', () => {
    const history = [
      sess('s1', '2026-08-03', [block('bench-press-dumbbell', [done(8, 20), skipped(8, 60), failed(8, 60), unfinished(8, 60)])]),
    ];
    const ctx = buildTrainingContext({ history });
    assert.equal(ctx.totals.totalSets, 1);
    assert.equal(ctx.muscleBalance.Chest, 1);
    assert.equal(ctx.recentWeeks.length, 1);
    assert.equal(ctx.recentWeeks[0].sets, 1);
    assert.equal(ctx.recentWeeks[0].volumeKg, 160);
    assert.deepEqual(ctx.topExercisesBySets, [{ exerciseId: 'bench-press-dumbbell', sets: 1 }]);
  });
});

describe('readiness classifier derives logs from performed sets only', () => {
  const readinessLog = [72, 78, 70, 75, 74].map((score, i) => ({ dateISO: `2026-06-${String(13 + i).padStart(2, '0')}`, score, soreness: 2 }));
  const base = [];
  for (let i = 0; i < 5; i++) {
    base.push(sess(`b${i}`, `2026-06-${String(1 + i * 2).padStart(2, '0')}`, [block('bench-press-dumbbell', [done(8, 20 + i, 7)])]));
  }

  it('skipped and unfinished sets with high RPE do not raise the RPE cluster', () => {
    const history = [...base, sess('last', '2026-06-15', [block('bench-press-dumbbell', [done(8, 24, 7), skipped(8, 60, 10), unfinished(8, 60, 10)])])];
    const result = classifyReadiness({ history, readinessLog, todayISO: '2026-06-20' });
    const rpeFactor = result.factors.find(f => f.id === 'highRpeCluster');
    assert.equal(rpeFactor.points, 0, rpeFactor.detail);
    assert.ok(!result.deloadAssessment.signals.some(s => /RPE/.test(s)), result.deloadAssessment.signals.join('; '));
  });

  it('a failed set is still real effort and keeps its RPE in the cluster', () => {
    const history = [...base, sess('last', '2026-06-15', [block('bench-press-dumbbell', [done(8, 24, 7), failed(8, 60, 10)])])];
    const result = classifyReadiness({ history, readinessLog, todayISO: '2026-06-20' });
    const rpeFactor = result.factors.find(f => f.id === 'highRpeCluster');
    assert.ok(rpeFactor.points > 0, rpeFactor.detail);
  });

  it('a skipped heavy set does not mask a declining performance trend', () => {
    const declining = [];
    for (let i = 0; i < 6; i++) {
      declining.push(sess(`d${i}`, `2026-06-${String(1 + i * 2).padStart(2, '0')}`, [block('bench-press-dumbbell', [done(8, 30 - i, 7)])]));
    }
    const clean = classifyReadiness({ history: declining, readinessLog, todayISO: '2026-06-20' });
    const polluted = classifyReadiness({
      history: [...declining.slice(0, 5), sess('d5', '2026-06-11', [block('bench-press-dumbbell', [done(8, 25, 7), skipped(8, 60, 7)])])],
      readinessLog,
      todayISO: '2026-06-20',
    });
    const trend = r => r.factors.find(f => f.id === 'negativeTrend');
    assert.ok(trend(clean).points > 0, trend(clean).detail);
    assert.equal(trend(polluted).points, trend(clean).points, trend(polluted).detail);
  });
});

describe('weekly review ignores non-performed sets', () => {
  const schedule = {
    programId: 'test-program',
    availableEquipment: ['dumbbells', 'bench', 'bodyweight'],
    mesocycle: { weeks: 4, deloadWeek: null, progression: 'linear' },
    lastWeeklyReviewBasis: null,
    adaptationHistory: [],
    sessions: [
      { id: 'w1d1', week: 1, day: 1, title: 'Upper', dateISO: '2026-01-05', status: 'planned', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
      { id: 'w1d2', week: 1, day: 2, title: 'Lower', dateISO: '2026-01-08', status: 'planned', blocks: [{ exerciseId: 'goblet-squat', sets: 3, reps: '10' }] },
      { id: 'w2d1', week: 2, day: 1, title: 'Upper', dateISO: '2026-01-12', status: 'planned', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' }] },
    ],
  };

  it('does not call a deload from volume inflated by skipped sets', () => {
    const history = [
      sess('p1', '2025-12-30', [block('bench-press-dumbbell', [done(8, 20, 7), done(8, 20, 7)])]),
      sess('w1d1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20, 9), skipped(8, 20), skipped(8, 20), skipped(8, 20)])]),
      sess('w1d2', '2026-01-08', [block('goblet-squat', [done(10, 24, 9)])]),
    ];
    const review = reviewCompletedWeek({ schedule, history, todayISO: '2026-01-11' });
    assert.equal(review.ready, true);
    assert.equal(review.deloadDecision.yes, false, `signals: ${review.deloadDecision.signals.join('; ')}`);
    assert.ok(!review.deloadDecision.signals.some(s => /volume/i.test(s)), review.deloadDecision.signals.join('; '));
  });

  it('skipped sets with high RPE do not trigger a reduce-sets directive', () => {
    const history = [
      sess('p1', '2025-12-30', [block('bench-press-dumbbell', [done(8, 20, 7), done(8, 20, 7), done(8, 20, 7), done(8, 20, 7)])]),
      sess('w1d1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 22, 7), skipped(8, 22, 9)])]),
      sess('w1d2', '2026-01-08', [block('bench-press-dumbbell', [done(8, 24, 7), skipped(8, 24, 9)])]),
    ];
    const review = reviewCompletedWeek({ schedule, history, todayISO: '2026-01-11' });
    assert.equal(review.ready, true);
    assert.ok(!review.directives.some(d => d.exerciseId === 'bench-press-dumbbell' && d.kind === 'reduce-sets'),
      JSON.stringify(review.directives.filter(d => d.exerciseId === 'bench-press-dumbbell')));
  });
});

describe('session quality readers ignore non-performed sets', () => {
  it('scanPRs does not mint a PR from a skipped, failed or unfinished heavy set', () => {
    const history = [
      sess('a', '2026-01-01', [block('bench-press-dumbbell', [done(8, 20)])]),
      sess('b', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20), failed(8, 60), skipped(8, 60), unfinished(8, 60)])]),
    ];
    const r = scanPRs(history, { readinessLog: [] });
    assert.equal(r.n, 0, JSON.stringify(r.prs));
  });

  it('noisySessionContext ignores skipped/failed sets in prior history and in the session', () => {
    const prior = sess('p', '2026-01-01', [block('bench-press-dumbbell', [done(8, 20), failed(8, 60)])]);
    const session = sess('s', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20)])]);
    const ctx = noisySessionContext(session, [prior]);
    assert.ok(!ctx.flags.includes('unusualPerformance'), `flags: ${ctx.flags.join(', ')}`);

    const strongPrior = sess('p2', '2026-01-01', [block('bench-press-dumbbell', [done(8, 60)])]);
    const dropped = sess('s2', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20), skipped(8, 60)])]);
    const ctx2 = noisySessionContext(dropped, [strongPrior]);
    assert.ok(ctx2.flags.includes('unusualPerformance'), `flags: ${ctx2.flags.join(', ')}`);
  });

  it('sessionQuality does not let a skipped set RPE drive the near-failure penalty', () => {
    const h = sess('q', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20, 7), skipped(8, 20, 10), skipped(8, 20, 10), skipped(8, 20, 10)])]);
    const q = sessionQuality(h, { readinessLog: [{ dateISO: '2026-01-08', score: 80 }] });
    assert.equal(q.avgRpe, 7);
    assert.ok(!q.reasons.some(r => /near-failure/.test(r)), q.reasons.join('; '));
  });
});

describe('plateau investigation ignores non-performed sets', () => {
  const mkSet = (reps, weightKg, rpe = null, extra = {}) => ({ reps: String(reps), weightKg: String(weightKg), completed: true, ...(rpe != null ? { rpe: String(rpe) } : {}), ...extra });
  const mkSess = (dateISO, blocks, extra = {}) => ({ id: `s-${dateISO}`, dateISO, blocks, ...extra });
  function isoAfter(days) {
    const d = new Date(Date.parse('2026-01-01T00:00:00') + days * 86400000);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function plateauHistory() {
    const sessions = [];
    for (let w = 0; w < 11; w++) {
      sessions.push(mkSess(isoAfter(5 + w * 7), [
        { exerciseId: 'incline-dumbbell-press', sets: [mkSet(8, 20, 8), mkSet(8, 20, 8), mkSet(8, 20, 8)] },
        { exerciseId: 'bench-press-dumbbell', sets: [mkSet(8, 30, 8), mkSet(8, 30, 8)] },
      ], { noteTags: [] }));
    }
    return sessions;
  }
  const pick = (result, id) => result.checks.find(c => c.id === id);

  it('skipped and unfinished sets do not change the effort or volume checks', () => {
    const clean = investigatePlateau(plateauHistory(), 'incline-dumbbell-press');
    const polluted = plateauHistory().map((s, i) => i === 10 ? {
      ...s,
      blocks: s.blocks.map(b => b.exerciseId === 'incline-dumbbell-press' ? {
        ...b,
        sets: [...b.sets, mkSet(8, 60, 10, { skipped: true, completed: false }), mkSet(8, 60, 10, { completed: false })],
      } : b),
    } : s);
    const res = investigatePlateau(polluted, 'incline-dumbbell-press');
    assert.deepEqual(pick(res, 'effort-drift'), pick(clean, 'effort-drift'));
    assert.deepEqual(pick(res, 'volume-trend'), pick(clean, 'volume-trend'));
    assert.deepEqual(res.flagged, clean.flagged);
  });

  it('skipped and failed sets on a neighbour do not fake neighbour progress', () => {
    const clean = investigatePlateau(plateauHistory(), 'incline-dumbbell-press');
    const polluted = plateauHistory().map((s, i) => i === 10 ? {
      ...s,
      blocks: s.blocks.map(b => b.exerciseId === 'bench-press-dumbbell' ? {
        ...b,
        sets: [...b.sets, mkSet(8, 60, 8, { skipped: true, completed: false }), mkSet(8, 60, 8, { failed: true })],
      } : b),
    } : s);
    const res = investigatePlateau(polluted, 'incline-dumbbell-press');
    assert.deepEqual(pick(res, 'neighbour-progress'), pick(clean, 'neighbour-progress'));
  });
});

describe('workout quality report ignores non-performed sets', () => {
  it('a skipped heavy set is not a new best', () => {
    const prev = sess('prev', '2026-01-01', [block('bench-press-dumbbell', [done(8, 20)])]);
    const session = sess('cur', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20), skipped(8, 60)])]);
    const report = workoutQualityReport(session, { historyBefore: [prev] });
    assert.deepEqual(report.beatsPrevious, []);
  });
});

describe('planned vs completed counts performed sets only', () => {
  it('skipped and failed sets do not count as completed work', () => {
    const schedule = { sessions: [{ id: 's1', dateISO: '2026-01-05', status: 'planned', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8', loadHint: '20kg' }] }] };
    const history = [{ id: 's1', dateISO: '2026-01-05', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [done(8, 20), skipped(8, 20), failed(8, 20)] }] }];
    const [row] = plannedVsCompleted(schedule, history);
    assert.equal(row.delta.sets, -2);
    assert.equal(row.delta.volumeKg, -320);
  });

  it('a fully performed block matches the planned volume', () => {
    const schedule = { sessions: [{ id: 's1', dateISO: '2026-01-05', status: 'planned', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8', loadHint: '20kg' }] }] };
    const history = [{ id: 's1', dateISO: '2026-01-05', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [done(8, 20), done(8, 20), done(8, 20)] }] }];
    const [row] = plannedVsCompleted(schedule, history);
    assert.equal(row.delta.sets, 0);
    assert.equal(row.delta.volumeKg, 0);
  });
});

describe('digest and Pulse payload count performed sets only', () => {
  it('monthlyDigest ignores skipped, failed and unfinished sets', () => {
    const history = [sess('m1', '2026-08-02', [
      block('bench-press-dumbbell', [done(8, 24), skipped(8, 60), failed(8, 60), unfinished(8, 60)]),
      block('goblet-squat', [skipped(10, 24), skipped(10, 24)]),
    ])];
    const byId = { 'bench-press-dumbbell': { muscle: 'Chest' }, 'goblet-squat': { muscle: 'Legs' } };
    const d = monthlyDigest(history, { today: '2026-09-05', month: '2026-08', byId });
    assert.equal(d.sets, 1);
    assert.equal(d.volume, 8 * 24);
    assert.equal(d.topMuscle, 'Chest');
  });

  it('pulseWorkoutPayload ignores skipped, failed and unfinished sets', () => {
    const session = sess('p1', '2026-08-02', [
      block('bench-press-dumbbell', [done(8, 24), skipped(8, 60), failed(8, 60), unfinished(8, 60)]),
      block('goblet-squat', [skipped(10, 24), skipped(10, 24)]),
    ]);
    const payload = pulseWorkoutPayload(session);
    assert.equal(payload.setCount, 1);
    assert.equal(payload.volumeKg, 8 * 24);
    assert.equal(payload.exerciseCount, 1);
  });
});
