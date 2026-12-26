import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { supersetStep } from '../src/lib/superset.js';
import { previousPerformanceSummary } from '../src/lib/sessionRunnerModel.js';
import { consistencyReport } from '../src/lib/performance.js';

const done = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: true, failed: false, skipped: false });
const skipped = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: false, failed: false, skipped: true });
const failed = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: false, failed: true, skipped: false });
const unfinished = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: false, failed: false, skipped: false });

describe('superset routing treats skipped sets as closed', () => {
  it('a partner whose sets were all skipped does not capture focus or skip the rest', () => {
    const blocks = [
      { exerciseId: 'bench-press-dumbbell', supersetWith: 'dumbbell-row', sets: [{ completed: true }, { completed: false }] },
      { exerciseId: 'dumbbell-row', sets: [skipped(8, 20), skipped(8, 20)] },
    ];
    assert.deepEqual(supersetStep(blocks, 0), { focus: null, rest: 'own' });
  });

  it('a partner with a pending set still alternates', () => {
    const blocks = [
      { exerciseId: 'bench-press-dumbbell', supersetWith: 'dumbbell-row', sets: [{ completed: true }] },
      { exerciseId: 'dumbbell-row', sets: [skipped(8, 20), { completed: false }] },
    ];
    assert.deepEqual(supersetStep(blocks, 0), { focus: 1, rest: 'none' });
  });
});

describe('previous performance summary counts performed sets only', () => {
  it('ignores skipped, failed and unfinished sets', () => {
    const prev = { dateISO: '2026-01-05', sets: [done(8, 20), skipped(8, 60), failed(8, 60), unfinished(8, 60)] };
    const s = previousPerformanceSummary(prev);
    assert.ok(s);
    assert.equal(s.bestKg, 20);
    assert.equal(s.maxReps, 8);
    assert.equal(s.totalReps, 8);
    assert.ok(!/60/.test(s.summary), s.summary);
  });

  it('returns null when the last session had no performed sets', () => {
    assert.equal(previousPerformanceSummary({ dateISO: '2026-01-05', sets: [skipped(8, 60), failed(8, 60)] }), null);
  });
});

function withFakeNow({ local, utcISO }, fn) {
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) { if (args.length === 0) super(utcISO); else super(...args); }
    getFullYear() { return local.y; }
    getMonth() { return local.m - 1; }
    getDate() { return local.d; }
  }
  globalThis.Date = FakeDate;
  try { return fn(); } finally { globalThis.Date = RealDate; }
}

describe('consistency report defaults today to the local calendar date', () => {
  it('east of UTC: a session dated local today is planned, not dropped', () => {
    const schedule = { sessions: [{ id: 'p1', dateISO: '2026-07-26', title: 'Upper', status: 'planned' }] };
    const report = withFakeNow({ local: { y: 2026, m: 7, d: 26 }, utcISO: '2026-07-25T23:30:00.000Z' }, () => consistencyReport({ history: [], schedule }));
    assert.equal(report.planned, 1);
    assert.equal(report.missed, 0);
  });

  it('west of UTC: local today is not counted as missed', () => {
    const schedule = { sessions: [{ id: 'p1', dateISO: '2026-07-25', title: 'Upper', status: 'planned' }] };
    const report = withFakeNow({ local: { y: 2026, m: 7, d: 25 }, utcISO: '2026-07-26T02:00:00.000Z' }, () => consistencyReport({ history: [], schedule }));
    assert.equal(report.planned, 1);
    assert.equal(report.missed, 0);
  });
});
