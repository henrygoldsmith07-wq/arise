import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rankedSubstitutions, substitutionOptions } from '../src/lib/substitutions.js';
import { warmupSets, weakPointMuscles } from '../src/lib/warmup.js';
import { splitSets } from '../src/lib/storageRecords.js';
import { EXERCISE_BY_ID } from '../src/lib/data.js';

const done = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: true, failed: false, skipped: false });
const skipped = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: false, failed: false, skipped: true });
const failed = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: false, failed: true, skipped: false });
const unfinished = (reps, kg) => ({ reps: String(reps), weightKg: String(kg), completed: false, failed: false, skipped: false });

const historyFor = (exerciseId, count, set) => Array.from({ length: count }, (_, i) => ({
  id: `h${i + 1}`,
  dateISO: `2026-01-0${i + 1}`,
  blocks: [{ exerciseId, sets: [set] }],
}));

const KIT = ['dumbbells', 'bench', 'bodyweight'];

describe('substitution history counts performed sets only', () => {
  it('substitutionOptions does not say "you have logged it before" for a skipped-only exercise', () => {
    const history = historyFor('arnold-press', 1, skipped(10, 20));
    const options = substitutionOptions('bench-press-barbell', { availableEquipment: KIT, history, limit: 50 });
    const press = options.find((o) => o.id === 'arnold-press');
    assert.ok(press, 'arnold-press is offered as a swap');
    assert.ok(!press.reason.includes('you have logged it before'), `reason: ${press.reason}`);
  });

  it('substitutionOptions gives a skipped-only exercise no history score boost', () => {
    const base = substitutionOptions('bench-press-barbell', { availableEquipment: KIT, history: [], limit: 50 })
      .find((o) => o.id === 'bench-press-dumbbell');
    const skippedOnly = substitutionOptions('bench-press-barbell', {
      availableEquipment: KIT,
      history: historyFor('bench-press-dumbbell', 1, skipped(8, 20)),
      limit: 50,
    }).find((o) => o.id === 'bench-press-dumbbell');
    assert.equal(skippedOnly.score, base.score);
  });

  it('substitutionOptions still credits a performed exercise', () => {
    const base = substitutionOptions('bench-press-barbell', { availableEquipment: KIT, history: [], limit: 50 })
      .find((o) => o.id === 'bench-press-dumbbell');
    const performed = substitutionOptions('bench-press-barbell', {
      availableEquipment: KIT,
      history: historyFor('bench-press-dumbbell', 1, done(8, 20)),
      limit: 50,
    }).find((o) => o.id === 'bench-press-dumbbell');
    assert.ok(performed.score > base.score, `${performed.score} should beat ${base.score}`);
  });

  it('rankedSubstitutions does not reorder for a skipped-only exercise', () => {
    const base = rankedSubstitutions('bench-press-barbell', null, 60, []).map((e) => e.id);
    const skippedOnly = rankedSubstitutions('bench-press-barbell', null, 60, historyFor('decline-push-up', 5, skipped(8, 20))).map((e) => e.id);
    assert.deepEqual(skippedOnly, base);
  });

  it('rankedSubstitutions still lifts an exercise with performed history', () => {
    const base = rankedSubstitutions('bench-press-barbell', null, 60, []).map((e) => e.id);
    const performed = rankedSubstitutions('bench-press-barbell', null, 60, historyFor('decline-push-up', 5, done(8, 20))).map((e) => e.id);
    assert.ok(performed.indexOf('decline-push-up') < base.indexOf('decline-push-up'),
      `performed history should lift decline-push-up (base ${base.indexOf('decline-push-up')}, got ${performed.indexOf('decline-push-up')})`);
  });
});

describe('warm-up reminder reads performed sets only', () => {
  it('a skipped or failed heavier first set does not trigger the "Work sets at" reminder', () => {
    for (const heavy of [skipped(5, 70), failed(5, 70)]) {
      const w = warmupSets({
        exerciseId: 'bench-press-barbell', targetLoad: 60, targetReps: '5',
        lastSets: [heavy, done(5, 60)],
      });
      assert.ok(!w.some((s) => s.note === 'Work sets at 60kg'), JSON.stringify(w));
    }
  });

  it('a heavier performed set later in the session still triggers the reminder', () => {
    const w = warmupSets({
      exerciseId: 'bench-press-barbell', targetLoad: 60, targetReps: '5',
      lastSets: [done(5, 50), done(5, 70)],
    });
    assert.equal(w[w.length - 1].note, 'Work sets at 60kg');
  });
});

describe('weak-point muscles count performed blocks only', () => {
  it('a muscle whose only blocks were skipped is not counted as trained', () => {
    const history = [
      { dateISO: '2026-01-05', blocks: [{ exerciseId: 'push-up', sets: [done(10, '')] }, { exerciseId: 'dumbbell-row', sets: [skipped(10, 20)] }] },
      { dateISO: '2026-01-07', blocks: [{ exerciseId: 'push-up', sets: [done(10, '')] }, { exerciseId: 'dumbbell-row', sets: [skipped(10, 20)] }] },
      { dateISO: '2026-01-09', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [done(8, 20)] }] },
    ];
    assert.deepEqual(weakPointMuscles(history, EXERCISE_BY_ID), ['Chest']);
  });

  it('legacy blocks without set detail still count as trained', () => {
    const history = [{ dateISO: '2026-01-05', blocks: [{ exerciseId: 'push-up' }, { exerciseId: 'dumbbell-row' }] }];
    assert.deepEqual(weakPointMuscles(history, EXERCISE_BY_ID), ['Chest', 'Back']);
  });
});

describe('set mirror rows keep the set status flags', () => {
  it('splitSets carries completed, skipped and failed for every set', () => {
    const rows = splitSets([{
      id: 'h1', dateISO: '2026-01-05',
      blocks: [{
        exerciseId: 'bench-press-dumbbell',
        sets: [done(8, 20), skipped(8, 20), failed(8, 25), unfinished(8, 20), { reps: '8', weightKg: '20' }],
      }],
    }]);
    assert.equal(rows.length, 5);
    assert.deepEqual(rows.map((r) => [r.completed, r.skipped, r.failed]), [
      [true, false, false],
      [false, true, false],
      [false, false, true],
      [false, false, false],
      [true, false, false],
    ]);
  });
});
