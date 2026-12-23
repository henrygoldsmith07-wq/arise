import test from 'node:test';
import assert from 'node:assert/strict';
import { PROGRAMS, scheduleProgram } from '../src/lib/data.js';

const START = '2026-01-05'; // Monday

function addDaysISO(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const weekDates = (schedule, week) =>
  schedule.sessions.filter(s => s.week === week).map(s => s.dateISO).sort();

test('every week of every programme starts on its own 7-day anchor', () => {
  for (const program of PROGRAMS) {
    const schedule = scheduleProgram({ programId: program.id, startDateISO: START });
    for (const wk of program.weeks) {
      const want = addDaysISO(START, (wk.week - 1) * 7);
      assert.equal(weekDates(schedule, wk.week)[0], want, `${program.id} week ${wk.week} starts off-anchor`);
    }
  }
});

test('every session stays inside its own 7-day week', () => {
  for (const program of PROGRAMS) {
    const schedule = scheduleProgram({ programId: program.id, startDateISO: START });
    for (const wk of program.weeks) {
      const weekStart = addDaysISO(START, (wk.week - 1) * 7);
      const weekEnd = addDaysISO(START, (wk.week - 1) * 7 + 6);
      for (const session of schedule.sessions.filter(s => s.week === wk.week)) {
        assert.ok(
          session.dateISO >= weekStart && session.dateISO <= weekEnd,
          `${program.id} week ${wk.week} day ${session.day} (${session.dateISO}) escaped ${weekStart}..${weekEnd}`,
        );
      }
    }
  }
});

test('sessions keep their 2-day spacing from the week anchor', () => {
  for (const program of PROGRAMS) {
    const schedule = scheduleProgram({ programId: program.id, startDateISO: START });
    for (const wk of program.weeks) {
      const weekStart = addDaysISO(START, (wk.week - 1) * 7);
      assert.deepEqual(
        weekDates(schedule, wk.week),
        wk.workouts.map((_, i) => addDaysISO(weekStart, 2 * i)),
        `${program.id} week ${wk.week} spacing drifted`,
      );
    }
  }
});

test('4-day programmes no longer start each week a day late', () => {
  for (const programId of ['strength-4x', 'gym-full-4x']) {
    const sched = scheduleProgram({ programId, startDateISO: START });
    assert.deepEqual(weekDates(sched, 1), ['2026-01-05', '2026-01-07', '2026-01-09', '2026-01-11']);
    assert.deepEqual(weekDates(sched, 2), ['2026-01-12', '2026-01-14', '2026-01-16', '2026-01-18']);
  }
});

test('the schedule is strictly increasing in date', () => {
  for (const program of PROGRAMS) {
    const sched = scheduleProgram({ programId: program.id, startDateISO: START });
    const dates = sched.sessions.map(s => s.dateISO);
    for (let i = 1; i < dates.length; i++) {
      assert.ok(dates[i] > dates[i - 1], `${program.id} session ${i} (${dates[i]}) is not after ${dates[i - 1]}`);
    }
  }
});

function customProgram(daysPerWeek, weeks) {
  return {
    id: `custom-${daysPerWeek}x`,
    version: 1,
    mesocycle: { weeks },
    weeks: Array.from({ length: weeks }, (_, w) => ({
      week: w + 1,
      workouts: Array.from({ length: daysPerWeek }, (_, i) => ({
        day: i + 1,
        title: `Day ${i + 1}`,
        blocks: [{ exerciseId: 'push-up', sets: 3, reps: '10' }],
      })),
    })),
  };
}

test('longer custom weeks stay inside their own week and never run backwards', () => {
  for (const daysPerWeek of [5, 6, 8, 14]) {
    const program = customProgram(daysPerWeek, 3);
    const sched = scheduleProgram({ programId: program.id, startDateISO: START, program });
    for (const wk of program.weeks) {
      const weekStart = addDaysISO(START, (wk.week - 1) * 7);
      const weekEnd = addDaysISO(START, (wk.week - 1) * 7 + 6);
      const dates = weekDates(sched, wk.week);
      assert.equal(dates[0], weekStart, `${program.id} week ${wk.week} starts off-anchor`);
      assert.ok(dates.every(d => d >= weekStart && d <= weekEnd), `${program.id} week ${wk.week} escaped ${weekStart}..${weekEnd}`);
    }
    const dates = sched.sessions.map(s => s.dateISO);
    for (let i = 1; i < dates.length; i++) {
      assert.ok(dates[i] >= dates[i - 1], `${program.id} session ${i} (${dates[i]}) runs before ${dates[i - 1]}`);
    }
    assert.ok(dates[daysPerWeek] > dates[daysPerWeek - 1], `${program.id} week 2 starts before week 1 ends`);
  }
});
