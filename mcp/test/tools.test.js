import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeHarness, sampleStore, tempHome, cleanup } from './helpers.mjs';

describe('read tools on a seeded store', () => {
  let h;
  before(() => {
    h = makeHarness({ seed: sampleStore(), today: '2026-12-29' });
  });
  after(() => h.cleanup());

  it('get_training_context summarises profile, schedule, recent work and readiness', async () => {
    const { isError, data } = await h.call('get_training_context', { days: 28 });
    assert.equal(isError, false);
    assert.equal(data.today, '2026-12-29');
    assert.equal(data.profile.goal, 'muscle');
    assert.equal(data.profile.units, 'kg');
    assert.equal(data.schedule.programId, 'starter-3x');
    assert.equal(data.schedule.name, 'Starter 3×Week');
    assert.equal(data.schedule.total, 6);
    assert.equal(data.schedule.todaySession, null);
    assert.equal(data.schedule.nextSession.dateISO, '2026-12-30');
    assert.equal(data.recent.sessions, 2);
    assert.equal(data.recent.sessionsLast7Days, 1);
    assert.ok(data.recent.volumeKg > 0);
    assert.equal(data.readiness.score, 72);
    assert.equal(data.readiness.daysAgo, 1);
    assert.ok(data.muscleVolume.some((m) => m.muscle === 'Chest' && m.daysSinceLastTrained === 5));
  });

  it('list_workouts and get_workout return sessions newest first with set detail', async () => {
    const list = await h.call('list_workouts', {});
    assert.equal(list.data.total, 2);
    assert.equal(list.data.workouts[0].id, 'hist-2');
    assert.equal(list.data.workouts[0].volumeKg, 382.5); // 9×22.5 + 8×22.5
    const filtered = await h.call('list_workouts', { exerciseId: 'dumbbell-row' });
    assert.equal(filtered.data.total, 1);
    assert.equal(filtered.data.workouts[0].id, 'hist-1');
    const bad = await h.call('list_workouts', { from: 'yesterday' });
    assert.equal(bad.isError, true);

    const full = await h.call('get_workout', { id: 'hist-2' });
    assert.equal(full.data.source, 'history');
    assert.equal(full.data.blocks[0].name, 'Dumbbell Bench Press');
    assert.equal(full.data.blocks[0].sets[0].weightKg, 22.5);
    assert.equal(full.data.blocks[0].sets[0].e1rmKg, 29.3); // 22.5 × (1 + 9/30)
    const scheduled = await h.call('get_workout', { id: 'starter-3x-w1-d1' });
    assert.equal(scheduled.data.source, 'schedule');
    assert.equal(scheduled.data.dateISO, '2026-12-28');
    assert.equal(scheduled.data.exercises.length, 4);
    const missing = await h.call('get_workout', { id: 'nope' });
    assert.equal(missing.isError, true);
  });

  it('get_schedule lists dated sessions and filters completed ones', async () => {
    const all = await h.call('get_schedule', { from: '2026-12-28', to: '2027-01-05' });
    assert.equal(all.data.active, true);
    assert.deepEqual(all.data.sessions.map((s) => s.dateISO), ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-04']);
    assert.equal(all.data.sessions[0].title, 'Push + Legs');
    assert.equal(all.data.progress.total, 6);
  });

  it('list_programmes and get_programme describe built-in and active programmes', async () => {
    const list = await h.call('list_programmes', {});
    assert.equal(list.data.programmes.length, 7);
    assert.equal(list.data.active.programId, 'starter-3x');
    assert.equal(list.data.programmes.find((p) => p.id === 'starter-3x').isActive, true);
    const prog = await h.call('get_programme', { programmeId: 'starter-3x' });
    assert.equal(prog.data.name, 'Starter 3×Week');
    assert.equal(prog.data.weeks.length, 2);
    assert.equal(prog.data.weeks[0].workouts[0].exercises[0].name, 'Bodyweight Squat');
    assert.equal(prog.data.schedule.sessions.length, 6);
    const active = await h.call('get_programme', {});
    assert.equal(active.data.id, 'starter-3x');
    const unknown = await h.call('get_programme', { programmeId: 'nope' });
    assert.equal(unknown.isError, true);
  });

  it('search_exercises filters, sorts and attaches history and 3D availability', async () => {
    const bench = await h.call('search_exercises', { query: 'bench press', muscle: 'Chest', limit: 10 });
    assert.ok(bench.data.total >= 3);
    assert.ok(bench.data.exercises.every((e) => e.muscle === 'Chest'));
    assert.ok(bench.data.exercises.some((e) => e.id === 'bench-press-dumbbell' && e.sessions === 2 && e.lastPerformed === '2026-12-24'));
    assert.equal(typeof bench.data.exercises[0].has3d, 'boolean');
    const kitOnly = await h.call('search_exercises', { availableOnly: true, limit: 100 });
    assert.ok(kitOnly.data.exercises.every((e) => e.fitsKit === true));
    assert.ok(!kitOnly.data.exercises.some((e) => e.id === 'lat-pulldown'));
    const performed = await h.call('search_exercises', { performedOnly: true, sort: 'most-performed' });
    assert.deepEqual(performed.data.exercises.map((e) => e.id).slice(0, 2), ['bench-press-dumbbell', 'dumbbell-row']);
    const badMuscle = await h.call('search_exercises', { muscle: 'Neck' });
    assert.equal(badMuscle.isError, true);
  });

  it('get_exercise returns library detail, coaching text, substitutions and next target', async () => {
    const { data, isError } = await h.call('get_exercise', { exerciseId: 'bench-press-dumbbell' });
    assert.equal(isError, false);
    assert.equal(data.name, 'Dumbbell Bench Press');
    assert.equal(data.muscle, 'Chest');
    assert.ok(data.equipment.includes('dumbbells'));
    assert.ok(data.cues.length >= 1);
    assert.ok(data.instructions.length >= 2);
    assert.ok(data.commonMistakes.length >= 1);
    assert.ok(data.teaching.setup.length > 10);
    assert.ok(data.substitutions.length > 0);
    assert.equal(data.sessions, 2);
    assert.equal(data.bestE1rmKg, 29.3);
    assert.ok(data.nextTarget);
    assert.equal(typeof data.nextTarget.reason, 'string');
    assert.equal(typeof data.threeD.available, 'boolean');
    const missing = await h.call('get_exercise', { exerciseId: 'nope' });
    assert.equal(missing.isError, true);
  });

  it('get_exercise_history and get_exercise_progress compute sets, e1RM and change', async () => {
    const hist = await h.call('get_exercise_history', { exerciseId: 'bench-press-dumbbell' });
    assert.equal(hist.data.totalSessions, 2);
    assert.equal(hist.data.history[0].dateISO, '2026-12-24');
    assert.equal(hist.data.history[0].sets.length, 2);
    assert.equal(hist.data.bestE1rmKg, 29.3);
    assert.equal(hist.data.heaviestKg, 22.5);
    assert.ok(hist.data.nextTarget.loadKg > 0);

    const prog = await h.call('get_exercise_progress', { exerciseId: 'bench-press-dumbbell' });
    assert.equal(prog.data.points.length, 2);
    assert.equal(prog.data.points[0].dateISO, '2026-12-21');
    assert.equal(prog.data.points[0].e1rmKg, 25.3);
    assert.equal(prog.data.points[1].e1rmKg, 29.3);
    assert.equal(prog.data.change.direction, 'up');
    assert.equal(prog.data.change.e1rmKgDelta, 4);
  });

  it('volume, consistency, personal bests, recovery, calendar, setup and method read tools', async () => {
    const volume = await h.call('get_muscle_volume_report', { days: 28 });
    const chest = volume.data.muscles.find((m) => m.muscle === 'Chest');
    assert.equal(chest.sets, 4);
    assert.equal(chest.daysSinceLastTrained, 5);
    assert.equal(chest.topExercises[0].exerciseId, 'bench-press-dumbbell');
    assert.ok(volume.data.totalSets >= 5);

    const consistency = await h.call('get_consistency_report', { days: 28 });
    assert.equal(consistency.data.sessions, 2);
    assert.equal(consistency.data.trainingDays, 2);
    assert.equal(consistency.data.adherence.completed, 0);
    assert.equal(consistency.data.adherence.missed, 1);

    const pbs = await h.call('list_personal_bests', { muscle: 'Chest' });
    assert.equal(pbs.data.personalBests[0].exerciseId, 'bench-press-dumbbell');
    assert.equal(pbs.data.personalBests[0].bestE1rm.e1rmKg, 29.3);
    assert.equal(pbs.data.personalBests[0].heaviest.weightKg, 22.5);

    const recovery = await h.call('get_recovery_readiness', {});
    assert.equal(recovery.data.readiness.score, 72);
    assert.equal(recovery.data.readiness.daysAgo, 1);
    assert.ok(recovery.data.ready.includes('Chest'));
    assert.equal(recovery.data.muscles.find((m) => m.muscle === 'Legs').status, 'fresh');

    const cal = await h.call('get_training_calendar', { month: '2026-12' });
    const days = Object.fromEntries(cal.data.days.map((d) => [d.dateISO, d]));
    assert.equal(days['2026-12-24'].completed[0].id, 'hist-2');
    assert.equal(days['2026-12-28'].planned[0].id, 'starter-3x-w1-d1');
    assert.equal(days['2026-12-30'].planned[0].id, 'starter-3x-w1-d2');

    const setup = await h.call('get_training_setup', {});
    assert.equal(setup.data.onboarding.goal, 'muscle');
    assert.equal(setup.data.bodyweight.kg, 74.5);
    assert.ok(setup.data.vocabulary.goals.length === 5);
    assert.equal(setup.data.counts.sessions, 2);

    const method = await h.call('get_arise_method', { topic: 'progression' });
    assert.equal(method.data.topic, 'progression');
    assert.match(method.data.text.join(' '), /top of the range/i);
  });
});

describe('write tools', () => {
  let h;
  before(() => {
    h = makeHarness({ seed: sampleStore(), today: '2026-12-29' });
  });
  after(() => h.cleanup());

  it('start_programme refuses to overwrite an active schedule without replace, then replaces it', async () => {
    const refused = await h.call('start_programme', { programmeId: 'move-anywhere', startDateISO: '2027-01-04' });
    assert.equal(refused.isError, true);
    assert.match(refused.text, /replace: true/);
    const dry = await h.call('start_programme', { programmeId: 'move-anywhere', startDateISO: '2027-01-04', replace: true, dryRun: true });
    assert.equal(dry.isError, false);
    assert.equal(dry.data.dryRun, true);
    const still = await h.call('get_schedule', {});
    assert.equal(still.data.programId, 'starter-3x');
    const started = await h.call('start_programme', { programmeId: 'move-anywhere', startDateISO: '2027-01-04', replace: true });
    assert.equal(started.data.started, true);
    assert.equal(started.data.replaced, true);
    assert.equal(started.data.firstSession.dateISO, '2027-01-04');
    const sched = await h.call('get_schedule', {});
    assert.equal(sched.data.programId, 'move-anywhere');
    // put starter back for the rest of the flow
    await h.call('start_programme', { programmeId: 'starter-3x', startDateISO: '2026-12-28', replace: true });
    const back = await h.call('get_schedule', {});
    assert.equal(back.data.programId, 'starter-3x');
  });

  it('create_workout schedules a custom session; edit_workout and move_workout adjust it', async () => {
    const created = await h.call('create_workout', {
      dateISO: '2026-12-31',
      title: 'Accessory day',
      exercises: [
        { exerciseId: 'push-up', sets: 3, reps: '8–12' },
        { exerciseId: 'dumbbell-row', sets: [{ reps: 10 }, { reps: 10 }] },
      ],
    });
    assert.equal(created.isError, false);
    const id = created.data.id;
    assert.match(id, /^mcp-2026-12-31-/);
    assert.equal(created.data.exercises[0].sets, 3);
    assert.equal(created.data.exercises[0].reps, '8–12');
    assert.equal(created.data.exercises[1].sets, 2);
    assert.equal(created.data.exercises[1].reps, '10');

    const edited = await h.call('edit_workout', {
      id,
      operations: [
        { op: 'update_exercise', exerciseId: 'push-up', sets: 4, reps: '10–15' },
        { op: 'add_exercise', exerciseId: 'plank', sets: 3, reps: '30–45s' },
        { op: 'move_exercise', exerciseId: 'plank', toIndex: 0 },
      ],
    });
    assert.equal(edited.isError, false);
    assert.deepEqual(edited.data.exercises.map((e) => e.exerciseId), ['plank', 'push-up', 'dumbbell-row']);
    assert.equal(edited.data.exercises[1].sets, 4);
    assert.equal(edited.data.exercises[1].reps, '10–15');

    const moved = await h.call('move_workout', { id, dateISO: '2027-01-02' });
    assert.equal(moved.isError, false);
    assert.equal(moved.data.dateISO, '2027-01-02');

    const clash = await h.call('move_workout', { id: 'starter-3x-w1-d3', dateISO: '2027-01-02' });
    assert.equal(clash.isError, true);
    assert.match(clash.text, /already on 2027-01-02/);
    const forced = await h.call('move_workout', { id: 'starter-3x-w1-d3', dateISO: '2027-01-02', allowSameDay: true });
    assert.equal(forced.isError, false);
    const removed = await h.call('edit_workout', { id, operations: [{ op: 'remove_exercise', exerciseId: 'dumbbell-row' }] });
    assert.deepEqual(removed.data.exercises.map((e) => e.exerciseId), ['plank', 'push-up']);
  });

  it('log_set logs into the planned session for the date, marks it done and appends sets', async () => {
    const first = await h.call('log_set', { exerciseId: 'push-up', reps: 10, dateISO: '2026-12-28' });
    assert.equal(first.isError, false);
    assert.equal(first.data.sessionId, 'starter-3x-w1-d1');
    assert.equal(first.data.set.reps, 10);
    assert.equal(first.data.set.weightKg, null);
    assert.equal(first.data.pr, null);
    const second = await h.call('log_set', { exerciseId: 'push-up', reps: 12, dateISO: '2026-12-28' });
    assert.equal(second.data.sessionId, 'starter-3x-w1-d1');
    assert.equal(second.data.session.totalSets, 2);
    assert.equal(second.data.session.performedSets, 2);
    const workout = await h.call('get_workout', { id: 'starter-3x-w1-d1' });
    assert.equal(workout.data.source, 'history');
    assert.equal(workout.data.blocks.find((b) => b.exerciseId === 'push-up').sets.length, 2);
    const sched = await h.call('get_schedule', { from: '2026-12-28', to: '2026-12-28' });
    assert.equal(sched.data.sessions[0].completed, true);
    // replace the second set via setIndex
    const replaced = await h.call('log_set', { exerciseId: 'push-up', reps: 13, setIndex: 1, sessionId: 'starter-3x-w1-d1' });
    assert.equal(replaced.data.set.reps, 13);
    assert.equal(replaced.data.session.totalSets, 2);
  });

  it('log_workout records a complete session on a planned date, computes volume and PRs', async () => {
    const logged = await h.call('log_workout', {
      dateISO: '2026-12-30',
      durationMinutes: 40,
      note: 'felt strong',
      exercises: [
        { exerciseId: 'bench-press-dumbbell', sets: [{ reps: 8, weightKg: 25, rpe: 8 }, { reps: 8, weightKg: 25, rpe: 8.5 }, { reps: 7, weightKg: 25, rpe: 9 }] },
        { exerciseId: 'dumbbell-row', sets: [{ reps: 10, weightKg: 20 }, { reps: 10, weightKg: 20 }] },
      ],
    });
    assert.equal(logged.isError, false);
    assert.equal(logged.data.sessionId, 'starter-3x-w1-d2');
    assert.equal(logged.data.volumeKg, 975); // 25×(8+8+7) + 20×20
    assert.equal(logged.data.totalSets, 5);
    assert.equal(logged.data.performedSets, 5);
    assert.equal(logged.data.scheduleMarkedDone, true);
    assert.ok(logged.data.prs.some((p) => p.exerciseId === 'bench-press-dumbbell'));
    const pr = logged.data.prs.find((p) => p.exerciseId === 'bench-press-dumbbell');
    assert.equal(pr.band, 8);
    assert.equal(pr.weightKg, 25);
    assert.equal(pr.previousKg, 22.5);
    assert.ok(logged.data.nextTargets.length === 2);
    const workout = await h.call('get_workout', { id: 'starter-3x-w1-d2' });
    assert.equal(workout.data.title, 'Hinge + Pull');
    assert.equal(workout.data.durationMinutes, 40);
    assert.equal(workout.data.note, 'felt strong');
    assert.deepEqual(workout.data.prs.map((p) => p.exerciseId).sort(), ['bench-press-dumbbell', 'dumbbell-row']);
  });

  it('edit_workout edits logged sets: update_set, add_set, remove_set, replace_exercise', async () => {
    const updated = await h.call('edit_workout', {
      id: 'starter-3x-w1-d2',
      operations: [
        { op: 'update_set', exerciseId: 'bench-press-dumbbell', index: 2, weightKg: 22.5, reps: 8, rpe: 8 },
        { op: 'add_set', exerciseId: 'dumbbell-row', set: { reps: 12, weightKg: 20 } },
        { op: 'remove_set', exerciseId: 'dumbbell-row', index: 0 },
        { op: 'replace_exercise', exerciseId: 'dumbbell-row', replacementId: 'chest-supported-row' },
        { op: 'add_exercise', exerciseId: 'plank', sets: [{ reps: 45 }] },
      ],
    });
    assert.equal(updated.isError, false);
    const blocks = Object.fromEntries(updated.data.blocks.map((b) => [b.exerciseId, b]));
    assert.equal(blocks['bench-press-dumbbell'].sets[2].weightKg, 22.5);
    assert.equal(blocks['chest-supported-row'].sets.length, 2);
    assert.equal(blocks['chest-supported-row'].sets[1].reps, 12);
    assert.equal(blocks.plank.sets.length, 1);
    const badIndex = await h.call('edit_workout', { id: 'starter-3x-w1-d2', operations: [{ op: 'update_set', exerciseId: 'plank', index: 9, reps: 10 }] });
    assert.equal(badIndex.isError, true);
    const badOp = await h.call('edit_workout', { id: 'starter-3x-w1-d2', operations: [{ op: 'explode' }] });
    assert.equal(badOp.isError, true);
  });

  it('delete_workout needs confirm, then removes history and resets the scheduled session', async () => {
    const refused = await h.call('delete_workout', { id: 'starter-3x-w1-d2' });
    assert.equal(refused.isError, true);
    assert.match(refused.text, /confirm: true/);
    const still = await h.call('get_workout', { id: 'starter-3x-w1-d2' });
    assert.equal(still.data.source, 'history');
    const deleted = await h.call('delete_workout', { id: 'starter-3x-w1-d2', confirm: true });
    assert.equal(deleted.isError, false);
    assert.deepEqual(deleted.data.removedFrom, ['history', 'schedule-status-reset']);
    const after = await h.call('get_workout', { id: 'starter-3x-w1-d2' });
    assert.equal(after.data.source, 'schedule');
    assert.equal(after.data.status, 'planned');
    const cancelled = await h.call('delete_workout', { id: 'mcp-2026-12-31-placeholder', confirm: true });
    assert.equal(cancelled.isError, true);
  });

  it('generate_programme previews without saving, then saves the generated schedule', async () => {
    const preview = await h.call('generate_programme', { daysPerWeek: 3, preview: true, startDateISO: '2027-01-11' });
    assert.equal(preview.isError, false);
    assert.equal(preview.data.preview, true);
    assert.ok(preview.data.sessions.length >= 6);
    assert.ok(preview.data.reasons.length >= 1);
    const before = await h.call('get_schedule', {});
    assert.equal(before.data.programId, 'starter-3x');
    const saved = await h.call('generate_programme', { daysPerWeek: 3, startDateISO: '2027-01-11' });
    assert.equal(saved.data.saved, true);
    const after = await h.call('get_schedule', {});
    assert.equal(after.data.startDateISO, '2027-01-11');
  });

  it('update_training_setup validates and persists profile changes', async () => {
    const bad = await h.call('update_training_setup', { goal: 'become-a-wizard' });
    assert.equal(bad.isError, true);
    const badEquip = await h.call('update_training_setup', { equipment: ['jetpack'] });
    assert.equal(badEquip.isError, true);
    const ok = await h.call('update_training_setup', { goal: 'strength', units: 'lb', equipment: ['bodyweight', 'dumbbells', 'barbell'] });
    assert.equal(ok.isError, false);
    assert.deepEqual(ok.data.changes.sort(), ['equipment', 'goal', 'units']);
    const setup = await h.call('get_training_setup', {});
    assert.equal(setup.data.onboarding.goal, 'strength');
    assert.equal(setup.data.preferences.units, 'lb');
  });
});

describe('safety modes and edge cases', () => {
  it('dryRun reports what would happen and saves nothing', async () => {
    const h = makeHarness({ seed: sampleStore(), today: '2026-12-29' });
    try {
      const res = await h.call('create_workout', { dateISO: '2027-01-05', exercises: [{ exerciseId: 'push-up', sets: 3, reps: '8–12' }], dryRun: true });
      assert.equal(res.isError, false);
      assert.equal(res.data.dryRun, true);
      assert.equal(res.data.saved, false);
      const sched = await h.call('get_schedule', { from: '2027-01-05', to: '2027-01-05' });
      assert.equal(sched.data.sessions.length, 0);
    } finally {
      h.cleanup();
    }
  });

  it('read-only mode hides write tools and refuses write calls', async () => {
    const h = makeHarness({ seed: sampleStore(), today: '2026-12-29', readOnly: true });
    try {
      const list = await h.rpc('tools/list', {});
      assert.equal(list.result.tools.length, 17);
      assert.ok(list.result.tools.every((t) => t.annotations.readOnlyHint === true));
      const refused = await h.call('log_set', { exerciseId: 'push-up', reps: 10 });
      assert.equal(refused.isError, true);
      assert.match(refused.text, /read-only/);
      const read = await h.call('get_training_context', {});
      assert.equal(read.isError, false);
    } finally {
      h.cleanup();
    }
  });

  it('rejects invalid values cleanly instead of writing corrupt data', async () => {
    const h = makeHarness({ seed: sampleStore(), today: '2026-12-29' });
    try {
      const badDate = await h.call('create_workout', { dateISO: '2026-02-31', exercises: [{ exerciseId: 'push-up', sets: 3 }] });
      assert.equal(badDate.isError, true);
      const badReps = await h.call('log_set', { exerciseId: 'push-up', reps: 0 });
      assert.equal(badReps.isError, true);
      const badRpe = await h.call('log_workout', { exercises: [{ exerciseId: 'push-up', sets: [{ reps: 8, rpe: 11 }] }] });
      assert.equal(badRpe.isError, true);
      const noSets = await h.call('log_workout', { exercises: [{ exerciseId: 'push-up', sets: [] }] });
      assert.equal(noSets.isError, true);
      const dup = await h.call('log_workout', {
        exercises: [
          { exerciseId: 'push-up', sets: [{ reps: 8 }] },
          { exerciseId: 'push-up', sets: [{ reps: 6 }] },
        ],
      });
      assert.equal(dup.isError, true);
      assert.match(dup.text, /appears twice/);
      const badProgramme = await h.call('start_programme', { programmeId: 'nope' });
      assert.equal(badProgramme.isError, true);
    } finally {
      h.cleanup();
    }
  });

  it('starts a custom template as a programme', async () => {
    const store = sampleStore();
    store.activeSchedule = null;
    store.customTemplates = [
      {
        id: 'tpl-custom-1',
        isCustom: true,
        version: 1,
        program: {
          name: 'My 2-day',
          level: 'Beginner',
          daysPerWeek: 2,
          version: 1,
          weeks: [
            {
              week: 1,
              workouts: [
                { day: 1, title: 'Day A', blocks: [{ exerciseId: 'push-up', sets: 3, reps: '8–12', restSec: 60 }] },
                { day: 2, title: 'Day B', blocks: [{ exerciseId: 'bodyweight-squat', sets: 3, reps: '10–15', restSec: 60 }] },
              ],
            },
          ],
        },
      },
    ];
    const h = makeHarness({ seed: store, today: '2026-12-29' });
    try {
      const list = await h.call('list_programmes', {});
      assert.ok(list.data.programmes.some((p) => p.id === 'tpl-custom-1' && p.source === 'custom'));
      const started = await h.call('start_programme', { programmeId: 'tpl-custom-1', startDateISO: '2026-12-29' });
      assert.equal(started.data.started, true);
      assert.equal(started.data.name, 'My 2-day');
      assert.equal(started.data.sessions, 2);
      const sched = await h.call('get_schedule', {});
      assert.deepEqual(sched.data.sessions.map((s) => s.title), ['Day A', 'Day B']);
    } finally {
      h.cleanup();
    }
  });
});

describe('empty store', () => {
  let h;
  before(() => {
    h = makeHarness({ today: '2026-12-29' });
  });
  after(() => h.cleanup());

  it('read tools answer honestly on an empty store', async () => {
    const ctx = await h.call('get_training_context', {});
    assert.equal(ctx.isError, false);
    assert.equal(ctx.data.profile, null);
    assert.equal(ctx.data.schedule, null);
    assert.equal(ctx.data.recent.sessions, 0);
    const sched = await h.call('get_schedule', {});
    assert.equal(sched.data.active, false);
    const workouts = await h.call('list_workouts', {});
    assert.equal(workouts.data.total, 0);
    const volume = await h.call('get_muscle_volume_report', {});
    assert.equal(volume.data.totalSets, 0);
    const recovery = await h.call('get_recovery_readiness', {});
    assert.equal(recovery.data.readiness, null);
    const programmes = await h.call('list_programmes', {});
    assert.equal(programmes.data.active, null);
  });

  it('a first logged set creates a custom session in history', async () => {
    const res = await h.call('log_set', { exerciseId: 'bodyweight-squat', reps: 15 });
    assert.equal(res.isError, false);
    assert.equal(res.data.dateISO, '2026-12-29');
    assert.match(res.data.sessionId, /^mcp-2026-12-29-/);
    const list = await h.call('list_workouts', {});
    assert.equal(list.data.total, 1);
    assert.equal(list.data.workouts[0].exercises[0].exerciseId, 'bodyweight-squat');
  });
});
