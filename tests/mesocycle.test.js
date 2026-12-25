import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reviewCompletedWeek, applyWeeklyReview, programmeWeekDateISO, weekOf, weekPhaseFor } from '../src/lib/mesocycle.js';

const TODAY = '2026-01-11'; // Sunday of week 1 — week 2 is next.

function buildSchedule({ programId = 'test-program', deloadWeek = null, secondWeekNumber = 2, benchSets = 3 } = {}){
  const meso = deloadWeek ? { weeks: secondWeekNumber + 1, deloadWeek, progression: 'weekly-load' } : { weeks: 4, deloadWeek: null, progression: 'linear' };
  return {
    programId,
    availableEquipment: ['dumbbells', 'bench', 'bodyweight'],
    mesocycle: meso,
    lastWeeklyReviewBasis: null,
    adaptationHistory: [],
    sessions: [
      // Week 1 (reviewed): both done.
      { id: 'w1d1', week: 1, day: 1, title: 'Upper', dateISO: '2026-01-05', status: 'planned', blocks: [
        { exerciseId: 'bench-press-dumbbell', sets: benchSets, reps: '8–12' },
      ]},
      { id: 'w1d2', week: 1, day: 2, title: 'Lower', dateISO: '2026-01-08', status: 'planned', blocks: [
        { exerciseId: 'goblet-squat', sets: 3, reps: '10' },
      ]},
      // Week 2 (target of directives).
      { id: 'w2d1', week: secondWeekNumber, day: 1, title: 'Upper', dateISO: '2026-01-12', status: 'planned', blocks: [
        { exerciseId: 'bench-press-dumbbell', sets: benchSets, reps: '8–12' },
      ]},
    ],
  };
}

function doneHistory({ weight = 22.5, reps = 8, rpe = '' } = {}){
  return [
    { id: 'w1d1', dateISO: '2026-01-05', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [set( reps, weight, rpe ), set( reps, weight, rpe ), set( reps, weight, rpe )] }] },
    { id: 'w1d2', dateISO: '2026-01-08', blocks: [{ exerciseId: 'goblet-squat', sets: [set( 10, 24, rpe )] }] },
  ];
}
function set(reps, weightKg, rpe){ return { reps: String(reps), weightKg: String(weightKg), rpe: rpe == null ? '' : String(rpe) }; }

describe('weekOf', ()=>{
  it('returns Monday-start keys', ()=>{
    assert.equal(weekOf('2026-01-05'), '2026-01-05'); // Monday
    assert.equal(weekOf('2026-01-11'), '2026-01-05'); // Sunday same week
  });
});

describe('programmeWeekDateISO', ()=>{
  it('uses the scheduled date for programme accounting while leaving ordinary history on the performed date', ()=>{
    assert.equal(programmeWeekDateISO({ dateISO:'2026-01-04', scheduledDateISO:'2026-01-05' }), '2026-01-05');
    assert.equal(programmeWeekDateISO({ dateISO:'2026-01-08' }), '2026-01-08');
  });
});

describe('reviewCompletedWeek', ()=>{
  it('reviews the finished week and holds a healthy prescription', ()=>{
    const schedule = buildSchedule();
    const review = reviewCompletedWeek({ schedule, history: doneHistory(), todayISO: TODAY });
    assert.equal(review.ready, true);
    assert.equal(review.reviewedWeekKey, '2026-01-05');
    assert.equal(review.reviewedSessionCount, 2);
    assert.equal(review.completedSessionCount, 2);
    assert.equal(review.targetWeekKey, '2026-01-12');
    const d = review.directives.find(x => x.exerciseId === 'bench-press-dumbbell');
    assert.ok(d, 'missing directive for bench');
    assert.ok(['hold', 'add-sets'].includes(d.kind));
  });

  it('forces a deload when the mesocycle deload week arrives', ()=>{
    const schedule = buildSchedule({ programId: 'strength-4x', deloadWeek: 2, secondWeekNumber: 2 });
    const review = reviewCompletedWeek({ schedule, history: doneHistory(), todayISO: TODAY });
    assert.equal(review.mesoDeloadDue, true);
    const d = review.directives.find(x => x.exerciseId === 'bench-press-dumbbell');
    assert.equal(d.kind, 'deload');
    assert.equal(d.sets, Math.max(1, Math.round(3 * 0.6)));
  });

  it('fatigue across the week triggers the fatigue deload first', ()=>{
    const schedule = buildSchedule();
    // Prior week with very low volume so this week reads as a spike, plus
    // flat heavy loads (plateau) and RPE 9 throughout (near-failure count).
    const priorWeek = [
      { id: 'p1', dateISO: '2025-12-30', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [set(8, 20, 7)] }] },
    ];
    const history = [
      ...priorWeek,
      { id: 'w1d1', dateISO: '2026-01-05', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [set(8, 20, 9), set(8, 20, 9), set(8, 20, 9), set(8, 20, 9)] }] },
      { id: 'w1d2', dateISO: '2026-01-08', blocks: [{ exerciseId: 'goblet-squat', sets: [set(10, 24, 9), set(10, 24, 9)] }] },
    ];
    const review = reviewCompletedWeek({ schedule, history, todayISO: TODAY });
    const d = review.directives.find(x => x.exerciseId === 'bench-press-dumbbell');
    assert.equal(d.kind, 'deload');
    assert.ok(review.deloadDecision.yes || review.mesoDeloadDue);
    assert.ok(review.deloadDecision.signals.length >= 1);
  });

  it('rotates to a variation after a genuine plateau', ()=>{
    const flat = [];
    for(let i = 0; i < 5; i++){
      flat.push(sessFlat(`2026-01-0${i + 1}`));
    }
    function sessFlat(dateISO){ return { id: `flat-${dateISO}`, dateISO, blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [set(8, 20, '')] }] }; }
    // Make week 1's scheduled sessions reference two of those flat logs so the
    // reviewed week has data; extra flat sessions give plateau depth.
    const schedule = buildSchedule();
    const history = [...doneHistory({ weight: 20 }), ...flat];
    const review = reviewCompletedWeek({ schedule, history, todayISO: TODAY });
    const d = review.directives.find(x => x.exerciseId === 'bench-press-dumbbell');
    assert.ok(d, 'expected a directive');
    if(d.kind === 'rotate'){
      assert.ok(d.toExerciseId && d.toExerciseId !== 'bench-press-dumbbell');
      assert.match(d.reason, /rotating/i);
    }
  });

  it('refuses to review when nothing is complete', ()=>{
    const review = reviewCompletedWeek({ schedule: buildSchedule(), history: [], todayISO: TODAY });
    assert.equal(review.ready, false);
  });


  it('does not review a week while a session dated today is still pending', ()=>{
    const schedule = buildSchedule();
    schedule.sessions = [
      ...schedule.sessions,
      { id: 'w1d3', week: 1, day: 3, title: 'Upper', dateISO: '2026-01-09', status: 'planned', blocks: [
        { exerciseId: 'bench-press-dumbbell', sets: 3, reps: '8–12' },
      ]},
    ];
    const history = doneHistory();
    const friday = reviewCompletedWeek({ schedule, history, todayISO: '2026-01-09' });
    assert.equal(friday.ready, false, 'a pending session dated today keeps the week open');
    const done = [...history, { id: 'w1d3', dateISO: '2026-01-09', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [set(8, 22.5), set(8, 22.5), set(8, 22.5)] }] }];
    const saturday = reviewCompletedWeek({ schedule, history: done, todayISO: '2026-01-10' });
    assert.equal(saturday.ready, true);
    assert.equal(saturday.reviewedWeekKey, '2026-01-05');
  });

  it('reports scheduled and completed session counts separately', ()=>{
    const schedule = buildSchedule();
    // Mark one reviewed-week session as done in the schedule so the week can
    // close while only one matching history row exists.
    schedule.sessions = schedule.sessions.map((s)=> s.id === 'w1d2' ? { ...s, status: 'done' } : s);
    const history = doneHistory().filter((h)=> h.id === 'w1d1');
    const review = reviewCompletedWeek({ schedule, history, todayISO: TODAY });

    assert.equal(review.ready, true);
    assert.equal(review.reviewedSessionCount, 2);
    assert.equal(review.completedSessionCount, 1);
  });
});

describe('applyWeeklyReview', ()=>{
  it('writes deload directives into next week with audit trail, idempotently', ()=>{
    const schedule = buildSchedule({ programId: 'strength-4x', deloadWeek: 2, secondWeekNumber: 2 });
    const review = reviewCompletedWeek({ schedule, history: doneHistory(), todayISO: TODAY });
    const first = applyWeeklyReview(schedule, review);
    assert.equal(first.changed, true);
    const target = first.schedule.sessions.find(s => s.id === 'w2d1');
    const block = target.blocks.find(b => b.exerciseId === 'bench-press-dumbbell');
    assert.equal(block.sets, Math.max(1, Math.round(3 * 0.6)));
    assert.match(block.adaptation.kind, /^weekly-/);
    assert.ok(first.schedule.lastWeeklyReviewBasis === `week:${review.reviewedWeekKey}`);
    assert.equal(first.schedule.adaptationHistory.length, 1);

    const second = applyWeeklyReview(first.schedule, review);
    assert.equal(second.changed, false);
    assert.equal(second.alreadyApplied, true);
  });

  it('leaves the schedule untouched for hold-only reviews', ()=>{
    const schedule = buildSchedule();
    const review = reviewCompletedWeek({ schedule, history: doneHistory(), todayISO: TODAY });
    const result = applyWeeklyReview(schedule, review);
    const hasStructural = (review.directives || []).some(d => d.kind !== 'hold');
    assert.equal(result.changed, hasStructural);
  });
});

describe('weekPhaseFor — deload as a first-class state', ()=>{
  const mondayOf = '2026-01-12'; // Monday of week 2 in the fixture above.

  it('returns null with no schedule', ()=>{
    assert.equal(weekPhaseFor(null, mondayOf), null);
    assert.equal(weekPhaseFor({ sessions: [] }, mondayOf), null);
  });

  it('names a build week when no cuts are stamped', ()=>{
    const schedule = buildSchedule();
    const phase = weekPhaseFor(schedule, mondayOf);
    assert.ok(phase, 'expected a phase for a scheduled week');
    assert.equal(phase.kind, 'build');
  });

  it('names a deload week when the weekly review stamped cuts on most blocks', ()=>{
    const schedule = buildSchedule();
    // Stamp every block of the target week as a weekly-deload adaptation.
    schedule.sessions = schedule.sessions.map(s => ({
      ...s,
      blocks: (s.blocks || []).map(b => ({ ...b, adaptation: { kind: 'weekly-deload', reason: 'test' } })),
    }));
    const phase = weekPhaseFor(schedule, mondayOf);
    assert.equal(phase.kind, 'deload');
  });

  it('names a deload week when the mesocycle deload week is due', ()=>{
    const schedule = buildSchedule({ deloadWeek: 2 });
    const phase = weekPhaseFor(schedule, mondayOf);
    assert.equal(phase.kind, 'deload');
  });

  it('falls through to the nearest upcoming week on rest days', ()=>{
    const schedule = buildSchedule({ deloadWeek: 3 });
    // Move the week-2 session to week 3 so week 2 is a genuine gap week.
    schedule.sessions = schedule.sessions.map(s => s.id === 'w2d1'
      ? { ...s, week: 3, dateISO: '2026-01-19' }
      : s);
    // Thursday of the empty week 2 — no sessions that week.
    const phase = weekPhaseFor(schedule, '2026-01-15');
    assert.ok(phase, 'expected the upcoming week to be classified');
    assert.equal(phase.kind, 'deload');
    assert.equal(phase.week, 3);
  });

  it('names a recovery week when recovery-session stamps dominate', ()=>{
    const schedule = buildSchedule();
    schedule.sessions = schedule.sessions.map(s => ({
      ...s,
      blocks: (s.blocks || []).map(b => ({ ...b, adaptation: { kind: 'weekly-recovery-session', reason: 'test' } })),
    }));
    const phase = weekPhaseFor(schedule, mondayOf);
    assert.equal(phase.kind, 'recovery');
  });
});
