// analytics.test.js — the week bucket and the strength estimate Progress shows.
//
// Both of these made analytics disagree with the rest of the app. Weeks were
// keyed by calendar year + week-of-year, so one Mon–Sun week that crossed New
// Year split into `2025-W52` + `2026-W00`: the first half looked like a deload
// cut, the second like a weak week, and per-week landmarks read low. And four
// sites inline the Epley formula without trainingMath's 12-rep cap, so a
// 20-rep set was priced at 83.3 kg next to a PR card that said 70.
//
// This pins the invariants: a New Year week is ONE bucket, a steady history
// yields no deload events, and the analytics strength estimate equals e1rm().

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { weeklyVolume, deloadOutcomes, mesocycleComparison } from '../src/lib/analytics.js';
import { e1rm } from '../src/lib/trainingMath.js';

// One logged session: `sets` identical working sets at the same load.
function session(dateISO, { weightKg = 60, reps = 8, sets = 3 } = {}){
  return { dateISO, blocks: [{ exerciseId: 'squat', sets: Array.from({ length: sets }, () => ({ weightKg, reps })) }] };
}

// Monday-start weeks from Monday 2025-12-01, sessions Mon/Wed/Fri.
function steadyHistory(weeks = 5, perWeek = 3, opts = {}){
  const out = [];
  const start = Date.UTC(2025, 11, 1);
  for(let w = 0; w < weeks; w++){
    for(let d = 0; d < perWeek; d++){
      const ms = start + ((w * 7) + (d * 2)) * 86400000;
      out.push(session(new Date(ms).toISOString().slice(0, 10), opts));
    }
  }
  return out;
}

describe('weeklyVolume — Monday-start week buckets', () => {
  it('keeps a Mon–Sun week that straddles New Year in ONE bucket', () => {
    const week = [
      session('2025-12-29'),
      session('2025-12-31'),
      session('2026-01-02'),
    ];
    const buckets = weeklyVolume(week);
    assert.equal(buckets.length, 1, `a New Year week must not split: ${JSON.stringify(buckets)}`);
    assert.equal(buckets[0].week, '2025-12-29', 'keyed by the Monday that starts the week');
    assert.equal(buckets[0].vol, 3 * 3 * 8 * 60);
  });

  it('still separates ordinary adjacent weeks and sorts them oldest first', () => {
    const buckets = weeklyVolume([
      session('2026-01-07'), // Wed of the week starting 2026-01-05
      session('2025-12-31'), // Wed of the week starting 2025-12-29
    ]);
    assert.deepEqual(buckets.map(b => b.week), ['2025-12-29', '2026-01-05']);
  });
});

describe('deloadOutcomes — volume cuts are week-to-week, not year-to-year', () => {
  it('reports no deload for a steady 15-session history (n === 0)', () => {
    const outcomes = deloadOutcomes(steadyHistory(5));
    assert.equal(outcomes.n, 0, `a constant 3 sessions/week is not a deload: ${JSON.stringify(outcomes.events)}`);
    assert.equal(outcomes.improvedRate, null);
  });

  it('still detects a genuine volume cut', () => {
    const history = steadyHistory(5);
    // Week 3 (Monday 2025-12-15) is a deload: one session instead of three.
    const deloadWeek = '2025-12-15';
    const inWeek = h => h.dateISO >= deloadWeek && h.dateISO <= '2025-12-21';
    const cut = history.filter(inWeek);
    assert.equal(cut.length, 3);
    const withDeload = history.filter(h => !inWeek(h)).concat(cut.slice(0, 1));
    const outcomes = deloadOutcomes(withDeload);
    assert.equal(outcomes.n, 1, JSON.stringify(outcomes.events));
    assert.equal(outcomes.events[0].deloadWeek, deloadWeek);
  });
});

describe('mesocycleComparison — uses the capped e1rm, not raw Epley', () => {
  it('prices a 20-rep set at the same 1RM the PR card shows', () => {
    const history = Array.from({ length: 8 }, (_, i) => {
      const ms = Date.UTC(2026, 0, 5) + i * 28 * 86400000;
      return session(new Date(ms).toISOString().slice(0, 10), { weightKg: 50, reps: 20, sets: 1 });
    });
    const { cycles } = mesocycleComparison(history);
    assert.ok(cycles.length >= 2, '8 sessions 28 days apart span at least two cycles');
    assert.equal(cycles[0].avgE1rm, 70, 'e1rm(50, 20) is capped at 12 reps: 50 * (1 + 12/30)');
    assert.equal(cycles[0].avgE1rm, Math.round(e1rm(50, 20) * 10) / 10);
  });
});
