import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseAppCsv, rowsToHistory } from '../src/lib/appCsvImport.js';
import { isStrongCsv, parseStrongCsv, strongRowsToHistory, strongDate, parseStrongDuration, resolveStrongExercise, STRONG_EXERCISE_MAP } from '../src/lib/strongCsvImport.js';
import { EXERCISE_BY_ID } from '../src/lib/data.js';
import { importAppCsv } from '../src/services/restoreService.js';

const HEAD = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE';
const CSV = [
  HEAD,
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Bench Press,W,20,10,0,0,bar only,Felt strong,7',
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Bench Press,1,100,8,0,0,,Felt strong,8',
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Bench Press,2,100,7,0,0,slight elbow ache,Felt strong,9',
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Bench Press,D,70,6,0,0,,,',
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Leg Press,1,180,12,0,0,,,',
  '2026-10-23 18:30:00,"Upper A, heavy",1h 5m,Zercher Mystery Lift,1,30,8,0,0,,,',
  '2026-10-24 07:00:00,Easy morning,40m,Plank,1,0,0,0,60,,,',
  '2026-10-24 07:00:00,Easy morning,40m,Push Up,1,0,15,0,0,,,',
].join('\n');

describe('Strong CSV import', () => {
  it('detects Strong exports and not Hevy or generic ones', () => {
    assert.equal(isStrongCsv(CSV), true);
    assert.equal(isStrongCsv(CSV.replace(',Weight,', ',Weight (lbs),')), true);
    assert.equal(isStrongCsv('title,start_time,exercise_title,set_index,set_type,weight_kg,reps\nx,x,x,x,x,x,x'), false);
    assert.equal(isStrongCsv('date,exercise,weight,reps\n2026-01-01,bench,50,5'), false);
  });
  it('refuses to guess the unit when the Weight column is unlabelled', () => {
    const r = parseStrongCsv(CSV, { byId: EXERCISE_BY_ID });
    assert.equal(r.needsUnitChoice, true);
    assert.equal(r.weightUnit, null);
    assert.deepEqual(r.rows, []);
  });
  it('converts pounds when the user says so, groups real workouts and counts what was left out', () => {
    const r = parseStrongCsv(CSV, { byId: EXERCISE_BY_ID, weightUnit: 'lb' });
    assert.equal(r.needsUnitChoice, false);
    assert.equal(r.weightUnit, 'lb');
    assert.equal(r.weightUnitSource, 'user');
    assert.equal(r.warmupsDropped, 1);
    assert.equal(r.workouts, 2);
    assert.deepEqual(r.unmappedExercises, ['Zercher Mystery Lift']);
    assert.equal(r.skipped, 2); // the unknown lift and the timed-only plank row
    const bench = r.rows.find(x => x.exerciseId === 'bench-press');
    assert.deepEqual(bench.sets.map(s => [s.weightKg, s.reps, s.rpe, s.setType || '']), [
      [45.4, 8, '8', ''], [45.4, 7, '9', ''], [31.8, 6, '', 'drop'],
    ]);
    const legPress = r.rows.find(x => x.exerciseId === 'leg-press');
    assert.equal(legPress.sets[0].weightKg, 81.6);
  });
  it('imports directly when the header declares its unit', () => {
    const kg = parseStrongCsv(CSV.replace(',Weight,', ',Weight (kg),'), { byId: EXERCISE_BY_ID });
    assert.equal(kg.needsUnitChoice, false);
    assert.equal(kg.weightUnit, 'kg');
    assert.equal(kg.weightUnitSource, 'header');
    assert.equal(kg.rows.find(x => x.exerciseId === 'bench-press').sets[0].weightKg, 100);
    const lb = parseStrongCsv(CSV.replace(',Weight,', ',Weight (lbs),'), { byId: EXERCISE_BY_ID });
    assert.equal(lb.weightUnit, 'lb');
    assert.equal(lb.rows.find(x => x.exerciseId === 'bench-press').sets[0].weightKg, 45.4);
  });
  it('needs no unit answer for a bodyweight-only file with no weights at all', () => {
    const csv = [HEAD, '2026-10-24 07:00:00,Easy morning,40m,Push Up,1,,15,0,0,,,'].join('\n');
    const r = parseStrongCsv(csv, { byId: EXERCISE_BY_ID });
    assert.equal(r.needsUnitChoice, false);
    assert.equal(r.rows.length, 1);
  });
  it('parseAppCsv routes Strong files and rowsToHistory titles the real workout with its notes and duration', () => {
    const r = parseAppCsv(CSV, { byId: EXERCISE_BY_ID, weightUnit: 'lb' });
    const h = rowsToHistory(r.rows, { byId: EXERCISE_BY_ID });
    assert.equal(h.length, 2);
    assert.equal(h[0].dateISO, '2026-10-23');
    assert.equal(h[0].title, 'Upper A, heavy (Strong)');
    assert.equal(h[0].durationMinutes, 65);
    assert.match(h[0].note, /Felt strong/);
    assert.match(h[0].note, /Bench Press: slight elbow ache/);
    assert.equal(h[0].blocks[0].sets[2].setType, 'drop');
    assert.equal(h[1].blocks[0].sets[0].reps, 15);
  });
  it('reads Strong date and duration shapes, rejecting impossible days', () => {
    assert.equal(strongDate('2026-10-23 18:30:00'), '2026-10-23');
    assert.equal(strongDate('23/10/2026, 18:30'), '2026-10-23');
    assert.equal(strongDate('10/23/2026'), '2026-10-23');
    assert.equal(strongDate('2026-02-31 10:00'), null);
    assert.equal(strongDate('31 Feb 2026'), null);
    assert.equal(parseStrongDuration('2h 38m'), 158);
    assert.equal(parseStrongDuration('45m'), 45);
    assert.equal(parseStrongDuration('1h'), 60);
    assert.equal(parseStrongDuration(''), null);
  });
  it('maps common Strong-only names and reports the rest instead of guessing', () => {
    assert.equal(resolveStrongExercise('Leg Press', EXERCISE_BY_ID), 'leg-press');
    assert.equal(resolveStrongExercise('Bent Over Row', EXERCISE_BY_ID), 'barbell-row');
    assert.equal(resolveStrongExercise('Squat (Barbell)', EXERCISE_BY_ID), 'barbell-squat');
    assert.equal(resolveStrongExercise('Clean (Barbell)', EXERCISE_BY_ID), null); // no clean in the library
    assert.equal(resolveStrongExercise('Chest Fly', EXERCISE_BY_ID), null); // ambiguous bare name
  });
  it('every mapped id exists in the exercise library', () => {
    for(const [name, id] of Object.entries(STRONG_EXERCISE_MAP)) assert.ok(EXERCISE_BY_ID[id], `${name} → ${id}`);
  });
});

describe('Strong import through the restore service', () => {
  const kgCsv = CSV.replace(',Weight,', ',Weight (kg),');
  it('holds everything back while the unit is unanswered', async () => {
    const store = { history: [], eventHistory: [] };
    const res = await importAppCsv({ text: CSV, store, byId: EXERCISE_BY_ID, parse: parseAppCsv, rowsToHistory });
    assert.equal(res.ok, false);
    assert.equal(res.needsUnitChoice, true);
    assert.equal(store.history.length, 0);
  });
  it('merges labelled files into the store and re-import does not duplicate', async () => {
    const a = await importAppCsv({ text: kgCsv, store: { history: [], eventHistory: [] }, byId: EXERCISE_BY_ID, parse: parseAppCsv, rowsToHistory });
    assert.equal(a.ok, true);
    assert.equal(a.source, 'strong');
    assert.equal(a.warmupsDropped, 1);
    assert.equal(a.store.history.length, 2);
    assert.match(a.store.history[0].id, /^strong-2026-10-23-/);
    const b = await importAppCsv({ text: kgCsv, store: a.store, byId: EXERCISE_BY_ID, parse: parseAppCsv, rowsToHistory });
    assert.equal(b.store.history.length, 2);
  });
  it('keeps identical lifts at two start times and deduplicates a repeat import', async () => {
    const [header, , set] = kgCsv.split('\n');
    const text = [header, set, set.replace('18:30', '08:30')].join('\n');
    const load = store => importAppCsv({ text, store, byId: EXERCISE_BY_ID, parse: parseAppCsv, rowsToHistory });
    const first = await load({ history: [], eventHistory: [] });
    assert.equal(first.store.history.length, 2);
    assert.equal((await load(first.store)).store.history.length, 2);
  });
  it('strongRowsToHistory is exported for the router', () => {
    assert.equal(typeof strongRowsToHistory, 'function');
  });
});
