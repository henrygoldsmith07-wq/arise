import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, PROGRAMS, exerciseFitsEquipment, scheduleProgram } from '../src/lib/data.js';
import {
  WARMUP_DRILLS,
  GENERAL_STRETCHES,
  discoveryKind,
  discoveryForMuscle,
  starterDumbbellWeights,
  experienceFromLevel,
  addDaysISO,
  weekStartISO,
  weekPlan,
  weekTally,
  DUMBBELL_EXPERIENCE,
} from '../src/lib/exerciseDiscovery.js';
import { generateProgrammeWith } from '../src/services/programmeService.js';

const byId = new Map(EXERCISES.map((ex) => [ex.id, ex]));

describe('exercise discovery — warm-up / exercises / stretch tabs', () => {
  it('curated warm-up drills and general stretches all exist in the library', () => {
    for (const drill of WARMUP_DRILLS) {
      assert.ok(byId.has(drill.id), `warm-up drill ${drill.id} exists in the library`);
      assert.equal(discoveryKind(byId.get(drill.id)), 'warmup');
    }
    for (const id of GENERAL_STRETCHES) {
      assert.ok(byId.has(id), `general stretch ${id} exists in the library`);
      assert.equal(discoveryKind(byId.get(id)), 'stretch');
    }
    assert.equal(discoveryKind(byId.get('push-up')), 'exercise');
    assert.equal(discoveryKind(byId.get('doorway-chest-stretch')), 'stretch');
  });

  it('a muscle gets its warm-ups, its own exercises and its own stretches', () => {
    const chest = discoveryForMuscle('Chest');
    const warmIds = chest.warmup.map((ex) => ex.id);
    assert.ok(warmIds.includes('seal-jack'), 'chest-specific warm-up');
    assert.ok(warmIds.includes('jumping-jack'), 'general warm-up');
    assert.ok(chest.exercises.length >= 10);
    assert.ok(chest.exercises.every((ex) => ex.muscle === 'Chest' && discoveryKind(ex) === 'exercise'));
    assert.equal(chest.stretchIsGeneral, false);
    assert.ok(chest.stretch.some((ex) => ex.id === 'doorway-chest-stretch'));
    assert.ok(chest.stretch.every((ex) => ex.isStretch));

    const firstCompound = chest.exercises.findIndex((ex) => (ex.tags || []).includes('compound'));
    const firstIsolation = chest.exercises.findIndex((ex) => (ex.tags || []).includes('isolation'));
    assert.ok(firstCompound >= 0 && firstIsolation >= 0, 'Chest has both compound and isolation work');
    assert.ok(firstCompound < firstIsolation, 'compound lifts come before isolation work');
  });

  it('falls back to whole-body stretches when the library has none tagged for the muscle', () => {
    const arms = discoveryForMuscle('Arms');
    assert.equal(arms.stretchIsGeneral, true);
    assert.ok(arms.stretch.length >= 2);
    assert.ok(arms.stretch.every((ex) => GENERAL_STRETCHES.includes(ex.id)));
    assert.ok(arms.exercises.every((ex) => ex.muscle === 'Arms'));
  });

  it('filters to the kit the user owns without hiding bodyweight options', () => {
    const full = discoveryForMuscle('Back');
    const bodyweightOnly = discoveryForMuscle('Back', { equipment: ['bodyweight'] });
    assert.ok(full.exercises.length > bodyweightOnly.exercises.length);
    assert.ok(bodyweightOnly.exercises.every((ex) => exerciseFitsEquipment(ex, ['bodyweight'])));
    assert.ok(bodyweightOnly.warmup.every((ex) => exerciseFitsEquipment(ex, ['bodyweight'])));
  });
});

describe('dumbbell starter weights', () => {
  it('scales with body weight and experience and rounds to whole kg by default', () => {
    const fresh = starterDumbbellWeights({ bodyKg: 80, experience: 'new' });
    assert.deepEqual([fresh.light, fresh.medium, fresh.heavy], [3, 6, 10]);
    assert.equal(fresh.basis, 'rounded');
    assert.equal(fresh.experience, 'new');
    const some = starterDumbbellWeights({ bodyKg: 80, experience: 'some' });
    const seasoned = starterDumbbellWeights({ bodyKg: 80, experience: 'experienced' });
    assert.ok(some.light > fresh.light && seasoned.light > some.light);
    assert.ok(fresh.light < fresh.medium && fresh.medium < fresh.heavy);
  });

  it('rounds to 5 lb steps in lb mode and stays strictly increasing', () => {
    const res = starterDumbbellWeights({ bodyKg: 80, experience: 'new', units: 'lb' });
    for (const level of ['light', 'medium', 'heavy']) {
      const lb = res[level] * 2.2046226218;
      assert.ok(Math.abs(lb / 5 - Math.round(lb / 5)) < 0.01, `${level} is a whole 5 lb step`);
    }
    assert.ok(res.light < res.medium && res.medium < res.heavy);
  });

  it('snaps to a real dumbbell rack and keeps the three picks distinct', () => {
    const rack = [2, 4, 6, 8, 10, 12, 16, 20];
    const res = starterDumbbellWeights({ bodyKg: 80, experience: 'new', rackKg: rack });
    assert.equal(res.basis, 'rack');
    for (const level of ['light', 'medium', 'heavy']) assert.ok(rack.includes(res[level]), `${level} comes from the rack`);
    assert.ok(res.light < res.medium && res.medium < res.heavy);
    // A rack with only one usable weight never returns a decreasing set.
    const tiny = starterDumbbellWeights({ bodyKg: 80, experience: 'new', rackKg: [10] });
    assert.equal(tiny.light, 10);
    assert.ok(tiny.light <= tiny.medium && tiny.medium <= tiny.heavy);
  });

  it('refuses impossible body weights and maps onboarding level to experience', () => {
    assert.equal(starterDumbbellWeights({ bodyKg: 10 }), null);
    assert.equal(starterDumbbellWeights({ bodyKg: 500 }), null);
    assert.equal(starterDumbbellWeights({ bodyKg: 'heavy' }), null);
    assert.equal(experienceFromLevel('Beginner'), 'new');
    assert.equal(experienceFromLevel('Intermediate'), 'some');
    assert.equal(experienceFromLevel('Advanced'), 'experienced');
    assert.equal(DUMBBELL_EXPERIENCE.length, 3);
  });
});

describe('weekly plan view', () => {
  it('finds the Monday of a week with UTC date arithmetic', () => {
    assert.equal(weekStartISO('2026-12-29'), '2026-12-28');
    assert.equal(weekStartISO('2026-12-28'), '2026-12-28');
    assert.equal(weekStartISO('2027-01-03'), '2026-12-28');
    assert.equal(addDaysISO('2026-12-28', 6), '2027-01-03');
    assert.equal(addDaysISO('2026-12-31', 1), '2027-01-01');
    assert.equal(weekStartISO('nope'), null);
  });

  it('merges the active schedule with history into a Monday–Sunday strip', () => {
    const schedule = scheduleProgram({ programId: 'starter-3x', startDateISO: '2026-12-28' });
    const history = [{ id: 'starter-3x-w1-d1', dateISO: '2026-12-28', savedAt: '2026-12-28T10:00:00.000Z', blocks: [] }];
    const days = weekPlan(schedule, history, '2026-12-29');
    assert.equal(days.length, 7);
    assert.deepEqual(days.map((d) => d.weekday), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    assert.deepEqual(days.map((d) => d.dateISO), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    assert.equal(days[0].status, 'done');
    assert.equal(days[1].isToday, true);
    assert.equal(days[1].status, 'rest');
    assert.equal(days[2].status, 'planned');
    assert.equal(days[2].session.title, 'Hinge + Pull');
    assert.ok(days[2].session.setCount > 0);
    assert.equal(days[2].session.exerciseCount, days[2].session.exercises.length);
    assert.ok(days[2].session.focus.length >= 1);
    const tally = weekTally(days);
    assert.equal(tally.planned, 3);
    assert.equal(tally.done, 1);
    assert.equal(tally.rest, 4);
  });

  it('marks past scheduled sessions without a log as missed and handles no schedule', () => {
    const schedule = scheduleProgram({ programId: 'starter-3x', startDateISO: '2026-12-28' });
    const days = weekPlan(schedule, [], '2026-12-31');
    assert.equal(days[0].status, 'missed');
    assert.equal(days[2].status, 'missed');
    assert.equal(days[4].status, 'planned');
    assert.deepEqual(weekPlan(null, [], '2026-12-29').map((d) => d.status), ['rest', 'rest', 'rest', 'rest', 'rest', 'rest', 'rest']);
  });
});

describe('generateProgrammeWith — build my week overrides', () => {
  const store = {
    version: 9,
    onboarding: { goal: 'muscle', equipment: ['bodyweight', 'dumbbells'], location: 'home', level: 'Beginner', daysPerWeek: 3, availableMinutes: 45 },
    history: [],
    customTemplates: [],
  };

  it('builds a dated schedule from overrides without mutating the input store', () => {
    const before = JSON.stringify(store);
    const result = generateProgrammeWith(store, { goal: 'strength', daysPerWeek: 2, startDateISO: '2026-12-28' });
    assert.equal(JSON.stringify(store), before);
    assert.ok(result.programId);
    assert.equal(result.generated.profile.goal, 'strength');
    assert.equal(result.generated.profile.daysPerWeek, 2);
    assert.equal(result.store.activeSchedule.startDateISO, '2026-12-28');
    assert.ok(result.store.activeSchedule.sessions.length >= 4);
    assert.equal(result.store.activeSchedule.sessions[0].dateISO, '2026-12-28');
    assert.equal(result.store.programHistory.length, 1);
    assert.equal(result.store.programHistory[0].programId, result.programId);
  });

  it('works when onboarding is missing by falling back to safe defaults', () => {
    const result = generateProgrammeWith({ history: [] }, { daysPerWeek: 3, startDateISO: '2026-12-28' });
    assert.ok(result.store.activeSchedule.sessions.length >= 3);
  });
});
