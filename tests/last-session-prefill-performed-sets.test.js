import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lastExerciseSets } from '../src/lib/store.js';
import { normaliseRunnerBlock } from '../src/lib/sessionRunnerModel.js';

const done = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe, completed: true, failed: false, skipped: false });
const skipped = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe, completed: false, failed: false, skipped: true });
const failed = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe, completed: false, failed: true, skipped: false });
const unfinished = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe, completed: false, failed: false, skipped: false });

const session = (id, dateISO, sets) => ({
  id, dateISO, title: 'S',
  blocks: [{ exerciseId: 'bench-press-dumbbell', sets }],
});

describe('lastExerciseSets reads performed sets only', () => {
  it('skips a session whose exercise block has no performed set', () => {
    const history = [
      session('h1', '2026-01-05', [done(8, 20)]),
      session('h2', '2026-01-08', [skipped(8, 60), skipped(8, 60)]),
    ];
    const got = lastExerciseSets(history, 'bench-press-dumbbell');
    assert.ok(got, 'falls back to the earlier performed session');
    assert.equal(got.dateISO, '2026-01-05');
    assert.equal(got.sets[0].weightKg, '20');
  });

  it('drops skipped, failed and unfinished sets from the returned sets', () => {
    const history = [session('h1', '2026-01-05', [done(8, 20), skipped(8, 60), failed(8, 60), unfinished(8, 60)])];
    const got = lastExerciseSets(history, 'bench-press-dumbbell');
    assert.equal(got.sets.length, 1);
    assert.equal(got.sets[0].weightKg, '20');
  });

  it('returns null when every session was only skipped', () => {
    const history = [session('h1', '2026-01-05', [skipped(8, 60)])];
    assert.equal(lastExerciseSets(history, 'bench-press-dumbbell'), null);
  });

  it('legacy sets without flags still count', () => {
    const history = [{ id: 'h1', dateISO: '2026-01-05', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: '8', weightKg: '20' }] }] }];
    const got = lastExerciseSets(history, 'bench-press-dumbbell');
    assert.equal(got.sets.length, 1);
    assert.equal(got.sets[0].weightKg, '20');
  });
});

describe('runner prefill uses performed sets only', () => {
  const block = { exerciseId: 'bench-press-dumbbell', sets: 2, reps: '8-12', restSec: 90 };

  it('prefills from a performed set, not a skipped heavier one', () => {
    const history = [session('h1', '2026-01-05', [skipped(8, 60), done(8, 20)])];
    const b = normaliseRunnerBlock(block, history);
    assert.equal(b.sets[0].weightKg, '20');
  });

  it('does not prefill a load from a skipped-only previous session', () => {
    const history = [session('h1', '2026-01-05', [skipped(8, 60)])];
    const b = normaliseRunnerBlock(block, history);
    assert.equal(b.sets[0].weightKg, '');
  });
});
