import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sameAsLastTime, recentlyLogged, daysSinceByMuscle, buildQuickSession,
} from '../src/lib/quickWorkout.js';
import {
  exerciseHistory, exerciseHistorySummary, transparentProgressionDecision,
} from '../src/lib/programming.js';
import { stallDeloadSuggestion, activeDeloadTarget } from '../src/lib/stallDeload.js';
import { needsWorkingWeight } from '../src/lib/workingWeight.js';
import { xpAwards, XP_SOURCES } from '../src/lib/xp.js';
import { buildCoachExport, renderCoachMarkdown } from '../src/lib/coachExport.js';

// Performed work is a completed set: skipped, failed and unfinished rows are
// not work the athlete did. Legacy rows carry no flags and stay performed.
const done = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: true, failed: false, skipped: false });
const skipped = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: false, skipped: true });
const failed = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: true, skipped: false });
const unfinished = (reps, kg, rpe = '') => ({ reps: String(reps), weightKg: String(kg), rpe: rpe === '' ? '' : String(rpe), completed: false, failed: false, skipped: false });
const sess = (id, dateISO, blocks, extra = {}) => ({ id, dateISO, title: `S ${id}`, blocks, ...extra });
const block = (exerciseId, sets) => ({ exerciseId, sets });

describe('quick workout suggestions ignore non-performed sets', () => {
  const history = [
    sess('h1', '2026-10-20', [block('chest-press-machine', [done(8, 40)])]),
    sess('h2', '2026-10-28', [block('machine-row', [skipped(8, 40), skipped(8, 40)])]),
  ];

  it('sameAsLastTime and recentlyLogged skip a lift whose sets were all skipped', () => {
    assert.equal(sameAsLastTime(history).ids[0], 'chest-press-machine');
    assert.deepEqual(recentlyLogged(history), ['chest-press-machine']);
  });

  it('daysSinceByMuscle ignores skipped-only sessions', () => {
    const history2 = [
      sess('h1', '2026-10-20', [block('chest-press-machine', [done(8, 40)])]),
      sess('h2', '2026-10-28', [block('chest-press-machine', [skipped(8, 40)])]),
    ];
    const since = daysSinceByMuscle(history2, '2026-10-29');
    assert.equal(since.Chest, 9);
  });

  it('buildQuickSession ignores a skipped-only last session when sizing the next one', () => {
    const history2 = [
      sess('h1', '2026-10-20', [block('chest-press-machine', [done(12, 40), done(12, 40), done(12, 40), done(12, 40), done(12, 40)])]),
      sess('h2', '2026-10-28', [block('chest-press-machine', [skipped(6, 40)])]),
    ];
    const s = buildQuickSession({ exerciseIds: ['chest-press-machine'], history: history2, now: new Date(2026, 9, 29, 12, 0, 0) });
    assert.equal(s.blocks[0].sets, 5);
    assert.equal(s.blocks[0].reps, '10–14');
  });
});

describe('exercise history and progression explanation ignore non-performed sets', () => {
  const history = [
    sess('a', '2026-01-01', [block('bench-press-dumbbell', [done(8, 20), done(8, 20)])]),
    sess('b', '2026-01-08', [block('bench-press-dumbbell', [done(8, 20), skipped(8, 60), failed(8, 60), unfinished(8, 60)])]),
  ];

  it('exerciseHistory counts only performed sets, volume and best', () => {
    const rows = exerciseHistory(history, 'bench-press-dumbbell');
    assert.equal(rows.length, 2);
    assert.equal(rows[1].sets, 1);
    assert.equal(rows[1].volumeKg, 160);
    assert.equal(rows[1].best.weightKg, 20);
    assert.equal(rows[1].best.e1rm, 25.3);
    const summary = exerciseHistorySummary(history, 'bench-press-dumbbell');
    assert.equal(summary.best.weightKg, 20);
  });

  it('the progression explanation does not quote a skipped heavy set as the last best', () => {
    const decision = transparentProgressionDecision({ exerciseId: 'bench-press-dumbbell', history });
    assert.ok(!decision.evidence.some((line) => /60kg/.test(line)), decision.evidence.join(' | '));
    assert.ok(decision.evidence.some((line) => /20kg/.test(line)), decision.evidence.join(' | '));
  });

  it('a session where the exercise was only skipped is not an exposure', () => {
    const history2 = [
      sess('a', '2026-01-01', [block('bench-press-dumbbell', [done(8, 20)])]),
      sess('b', '2026-01-08', [block('bench-press-dumbbell', [skipped(8, 60), failed(8, 60)])]),
    ];
    const rows = exerciseHistory(history2, 'bench-press-dumbbell');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].sessionId, 'a');
  });
});

describe('stall deload ignores non-performed sets', () => {
  const S = (i, kg, reps = 8) => ({
    id: `s${i}`,
    dateISO: `2026-09-${String(10 + i).padStart(2, '0')}`,
    blocks: [{ exerciseId: 'chest-press', sets: [done(reps, kg)] }],
  });

  it('a skipped heavy set does not hide a stall', () => {
    const history = [
      S(1, 50), S(2, 55), S(3, 55), S(4, 55),
      { id: 's5', dateISO: '2026-09-15', blocks: [{ exerciseId: 'chest-press', sets: [done(8, 55), skipped(8, 80), failed(8, 80), unfinished(8, 80)] }] },
    ];
    const r = stallDeloadSuggestion(history, 'chest-press');
    assert.equal(r.stalled, true);
  });

  it('activeDeloadTarget stays active until the lift is actually performed', () => {
    const targets = { 'chest-press': { stalled: true, fromKg: 55, loadKg: 50, reps: 8, acceptedISO: '2026-09-16' } };
    const skippedOnly = [{ id: 's6', dateISO: '2026-09-18', blocks: [{ exerciseId: 'chest-press', sets: [skipped(8, 50), skipped(8, 50)] }] }];
    assert.ok(activeDeloadTarget(targets, 'chest-press', skippedOnly));
    const performed = [{ id: 's7', dateISO: '2026-09-18', blocks: [{ exerciseId: 'chest-press', sets: [done(8, 50)] }] }];
    assert.equal(activeDeloadTarget(targets, 'chest-press', performed), null);
  });
});

describe('working-weight finder ignores non-performed history', () => {
  it('still offers the finder when history only has skipped sets', () => {
    const block2 = { exerciseId: 'chest-press-machine', sets: [{ reps: '', weightKg: '', completed: false }] };
    const history = [sess('h1', '2026-10-20', [block('chest-press-machine', [skipped(8, 40)])])];
    const needs = needsWorkingWeight({ block: block2, exercise: { id: 'chest-press-machine' }, history, takesLoad: true });
    assert.equal(needs, true);
  });
});

describe('XP full-logging ignores non-performed sets', () => {
  const session = (id, dateISO, sets) => ({ id, dateISO, title: id, blocks: [block('bench-press-dumbbell', sets)] });

  it('a skipped set with empty reps does not cost the full-logging award', () => {
    const history = [session('s1', '2026-09-01', [done(8, 20), done(8, 20), { reps: '', weightKg: '', completed: false, skipped: true }])];
    assert.ok(xpAwards({ history }).some((a) => a.label === XP_SOURCES.fullLogging.label));
  });

  it('a skipped set with prefilled values does not earn it either', () => {
    const history = [session('s2', '2026-09-02', [done(8, 20), skipped(8, 20)])];
    assert.ok(xpAwards({ history }).some((a) => a.label === XP_SOURCES.fullLogging.label));
    const unlogged = [session('s3', '2026-09-03', [done(8, 20), { reps: '', weightKg: '', completed: true }])];
    assert.ok(!xpAwards({ history: unlogged }).some((a) => a.label === XP_SOURCES.fullLogging.label));
  });
});

describe('coach export detail keeps set state honest', () => {
  const store = {
    history: [sess('s1', '2026-01-05', [block('bench-press-dumbbell', [done(8, 20), skipped(8, 60), failed(8, 60), unfinished(8, 60)])])],
  };

  it('detail rows carry completed, skipped and failed flags', () => {
    const data = buildCoachExport(store, { sections: { detail: true } });
    const sets = data.sessions[0].blocks[0].sets;
    assert.equal(sets.length, 4);
    assert.deepEqual(sets.map((s) => [s.completed, s.skipped, s.failed]), [
      [true, false, false],
      [false, true, false],
      [false, false, true],
      [false, false, false],
    ]);
  });

  it('Markdown labels skipped, failed and unfinished sets and drops the empty-RPE @', () => {
    const data = buildCoachExport(store, { sections: { detail: true } });
    const md = renderCoachMarkdown(data);
    assert.match(md, /8×20(?! @)/);
    assert.match(md, /8×60 \(skipped\)/);
    assert.match(md, /8×60 \(failed\)/);
    assert.match(md, /8×60 \(unfinished\)/);
    assert.ok(!/ @/.test(md), md.split('\n').filter((l) => l.includes('bench')).join('\n'));
  });
});
