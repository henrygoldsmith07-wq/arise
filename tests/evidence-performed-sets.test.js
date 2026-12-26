import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { backtestHistory } from '../src/lib/backtesting.js';
import {
  substitutionPairQuality, substitutionSwapEvents, longitudinalEffectiveness,
} from '../src/lib/realWorldValidation.js';
import { createExperiment, experimentObservations } from '../src/lib/trainingExperiments.js';

// Performed work is a completed set: skipped, failed and unfinished rows are
// not work the athlete did. Legacy rows carry no flags and stay performed.
const done = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: true, failed: false, skipped: false });
const skipped = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: false, skipped: true });
const failed = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: true, skipped: false });
const unfinished = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: false, skipped: false });
const sess = (id, dateISO, blocks) => ({ id, dateISO, blocks });
const block = (exerciseId, sets) => ({ exerciseId, sets });
const datasetOf = (history, extra = {}) => ({ formatVersion: 1, kind: 'real-history', history, readinessLog: [], profile: {}, schedule: null, ...extra });

describe('backtest comparison rows use performed sets only', () => {
  it('skipped, failed and unfinished heavy sets are not the actual or best set', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20, 7)])]),
      sess('s2', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20, 7), skipped(8, 60, 7), failed(8, 60, 7), unfinished(8, 60, 7)])]),
    ];
    const result = backtestHistory({ history, readinessLog: [], schedule: null });
    const row = result.observations.find(r => r.sessionId === 's2');
    assert.ok(row, 'expected a comparison row for s2');
    assert.equal(row.actual.load, 20);
    assert.equal(row.actual.reps, 8);
    assert.ok(row.actual.e1rm < 30, `e1rm ${row.actual.e1rm}`);
    assert.equal(row.actualProgression, false);
    assert.equal(row.observedLoadPct, null);
  });

  it('a block with only skipped, failed or unfinished sets is not an exposure', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20, 7)])]),
      sess('s2', '2026-01-08', [block('bench-press-dumbbell', [skipped(8, 60), failed(8, 60), unfinished(8, 60)])]),
      sess('s3', '2026-01-12', [block('bench-press-dumbbell', [done(8, 20, 7)])]),
    ];
    const result = backtestHistory({ history, readinessLog: [], schedule: null });
    assert.equal(result.observations.some(r => r.sessionId === 's2'), false);
    assert.equal(result.candidatePoints, 2);
    const row = result.observations.find(r => r.sessionId === 's3');
    assert.ok(row);
    assert.equal(row.previousBest.weightKg, 20);
    assert.equal(row.previousBest.reps, 8);
  });

  it('skipped-only sessions do not advance the exercise history band', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20, 7)])]),
      sess('s2', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20, 7)])]),
      sess('s3', '2026-01-12', [block('bench-press-dumbbell', [skipped(8, 60), skipped(8, 60)])]),
      sess('s4', '2026-01-15', [block('bench-press-dumbbell', [done(8, 20, 7)])]),
    ];
    const result = backtestHistory({ history, readinessLog: [], schedule: null });
    const row = result.observations.find(r => r.sessionId === 's4');
    assert.ok(row);
    assert.equal(row.stratum.availableHistory, 'cold');
  });
});

describe('backtest deload evaluation uses performed work', () => {
  it('observed volume cut ignores skipped sets', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20), done(8, 20), done(8, 20), done(8, 20)])]),
      sess('s2', '2026-01-12', [block('bench-press-dumbbell', [done(8, 20), skipped(8, 60), skipped(8, 60), skipped(8, 60)])]),
      sess('s3', '2026-01-20', [block('bench-press-dumbbell', [done(8, 20)])]),
    ];
    const result = backtestHistory({ history, readinessLog: [], schedule: null });
    const row = result.deloadObservations.find(r => r.asOfDateISO === '2026-01-12');
    assert.ok(row);
    assert.equal(row.observedCut, true);
  });

  it('deload decision ignores skipped-set RPE', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20, 7), done(8, 20, 7)])]),
      sess('s2', '2026-01-08', [block('bench-press-dumbbell', [done(8, 21, 7), done(8, 21, 7), skipped(8, 60, 10), skipped(8, 60, 10)])]),
      sess('s3', '2026-01-15', [block('bench-press-dumbbell', [done(8, 22, 7), done(8, 22, 7)])]),
    ];
    const result = backtestHistory({ history, readinessLog: [], schedule: null });
    const row = result.deloadObservations.find(r => r.asOfDateISO === '2026-01-15');
    assert.ok(row);
    assert.ok(!row.decision.signals.some(s => /RPE/.test(s)), row.decision.signals.join('; '));
  });
});

describe('real-world validation uses performed sets only', () => {
  it('longitudinal e1RM series ignores skipped, failed and unfinished sets', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20)])]),
      sess('s2', '2026-01-12', [block('bench-press-dumbbell', [done(8, 20), skipped(8, 60), failed(8, 60), unfinished(8, 60)])]),
    ];
    const report = longitudinalEffectiveness(datasetOf(history));
    const bench = report.exercises.find(e => e.exerciseId === 'bench-press-dumbbell');
    assert.ok(bench);
    assert.equal(bench.gainPct, 0);
    assert.equal(bench.trend, 'flat');
  });

  it('a skipped-only exercise is not listed as a trained exercise', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20)]), block('push-up', [skipped(10, 0), skipped(10, 0)])]),
      sess('s2', '2026-01-12', [block('bench-press-dumbbell', [done(8, 20)]), block('push-up', [skipped(10, 0)])]),
    ];
    const report = longitudinalEffectiveness(datasetOf(history));
    assert.equal(report.exercises.some(e => e.exerciseId === 'push-up'), false);
  });

  it('substitutionPairQuality does not count a skipped-only block as a substitute session', () => {
    const history = [
      sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20)])]),
      sess('s2', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20)])]),
      sess('s3', '2026-01-12', [block('bench-press-dumbbell', [done(8, 20)])]),
      sess('s4', '2026-01-15', [block('push-up', [done(10, 0)])]),
      sess('s5', '2026-01-19', [block('push-up', [done(10, 0)])]),
      sess('s6', '2026-01-22', [block('push-up', [skipped(10, 0), skipped(10, 0)])]),
    ];
    const res = substitutionPairQuality(datasetOf(history));
    assert.equal(res.pairs.some(p => p.targetId === 'bench-press-dumbbell' && p.substituteId === 'push-up'), false);
  });

  it('substitutionSwapEvents ignores a swapped block with no performed sets', () => {
    const schedule = { sessions: [{ id: 'p1', dateISO: '2026-01-05', blocks: [{ exerciseId: 'bench-press-dumbbell' }] }] };
    const history = [
      { id: 'p1', dateISO: '2026-01-05', blocks: [
        { exerciseId: 'bench-press-dumbbell', sets: [done(8, 20)] },
        { exerciseId: 'push-up', sets: [skipped(8, 0), skipped(8, 0)] },
      ] },
    ];
    const res = substitutionSwapEvents(datasetOf(history, { schedule }));
    assert.equal(res.n, 0);
  });
});

describe('training experiment observations use performed sets only', () => {
  it('skipped, failed and unfinished sets do not enter weekly observations', () => {
    const exp = createExperiment({
      name: 'Bench strength', metric: 'strength', exerciseId: 'bench-press-dumbbell',
      baselineDays: 21, interventionDays: 28,
    }, [], { createdAtISO: '2026-01-05' });
    const history = [
      sess('e1', '2026-01-06', [block('bench-press-dumbbell', [done(8, 50), skipped(8, 100), failed(8, 100), unfinished(8, 100)])]),
    ];
    const obs = experimentObservations(exp, history);
    assert.equal(obs.length, 1);
    assert.equal(obs[0].n, 1);
    assert.ok(obs[0].value < 70, `value ${obs[0].value}`);
  });
});
