import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  volumeLandmarks,
  volumeDistribution,
  volumeBalanceAdvice,
  readinessPerformanceCorrelation,
  deloadOutcomes,
  mesocycleComparison,
  longitudinalOutcomes,
  recommendationFollowThrough,
} from "../src/lib/analytics.js";
import { EXERCISE_BY_ID } from "../src/lib/data.js";

const EX = "bench-press-dumbbell";
const done = (reps = "10", weightKg = "40") => ({
  reps,
  weightKg,
  completed: true,
  skipped: false,
  failed: false,
});
const skipped = (reps = "10", weightKg = "40") => ({
  reps,
  weightKg,
  completed: false,
  skipped: true,
  failed: false,
});
const failed = (reps = "10", weightKg = "40") => ({
  reps,
  weightKg,
  completed: false,
  skipped: true,
  failed: true,
});
const unfinished = (reps = "10", weightKg = "40") => ({
  reps,
  weightKg,
  completed: false,
  skipped: false,
  failed: false,
});
const session = (dateISO, sets, exerciseId = EX) => ({
  id: `s-${dateISO}`,
  dateISO,
  blocks: [{ exerciseId, sets }],
});

describe("analytics readers count only performed sets", () => {
  it("volumeLandmarks counts only performed sets", () => {
    const history = [
      session("2026-01-05", [done(), skipped(), failed(), unfinished()]),
    ];
    const lm = volumeLandmarks(history, EXERCISE_BY_ID);
    assert.equal(lm.Chest.avgWeeklySets, 1);
  });

  it("volumeDistribution counts only performed sets", () => {
    const history = [
      session("2026-01-05", [done(), skipped(), failed(), unfinished()]),
    ];
    const d = volumeDistribution(history, EXERCISE_BY_ID);
    assert.equal(d.totalSets, 1);
    assert.deepEqual(d.byMuscle, [{ muscle: "Chest", sets: 1, pct: 100 }]);
  });

  it("volumeBalanceAdvice counts only performed sets", () => {
    const history = [
      session("2026-01-05", [done(), skipped(), failed(), unfinished()]),
      session("2026-01-12", [done(), skipped(), failed(), unfinished()]),
    ];
    const r = volumeBalanceAdvice(history, EXERCISE_BY_ID, { goal: "muscle" });
    const chest = r.entries.find((e) => e.muscle === "Chest");
    assert.equal(chest.avgWeeklySets, 1);
  });

  it("readinessPerformanceCorrelation ignores skipped, failed and unfinished sets", () => {
    const readinessLog = [10, 20, 30, 40, 50].map((score, i) => ({
      dateISO: `2026-01-0${i + 5}`,
      score,
    }));
    const history = [10, 20, 30, 40, 50].map((_, i) => {
      const performedKg = (i + 1) * 100;
      const skippedKg = (5 - i) * 1000;
      return session(`2026-01-0${i + 5}`, [
        done("10", String(performedKg / 10)),
        skipped("10", String(skippedKg / 10)),
      ]);
    });
    const r = readinessPerformanceCorrelation(history, readinessLog);
    assert.equal(r.nVolume, 5);
    assert.equal(r.rVolume, 1);
  });

  it("deloadOutcomes measures e1RM from performed sets only", () => {
    const weeks = [
      ["2026-01-05", 1000],
      ["2026-01-12", 1000],
      ["2026-01-19", 500],
      ["2026-01-26", 1000],
      ["2026-02-02", 1000],
    ];
    const history = weeks.map(([dateISO, vol]) =>
      session(dateISO, [done("10", String(vol / 10))]),
    );
    history[3].blocks[0].sets.push(failed("10", "200"));
    history[4].blocks[0].sets.push(failed("10", "200"));
    const r = deloadOutcomes(history);
    assert.equal(r.n, 1);
    assert.equal(r.events[0].improved, false);
    assert.equal(r.events[0].next2wE1rmChangePct, 0);
  });

  it("mesocycleComparison measures volume and e1RM from performed sets only", () => {
    const history = [];
    for (let i = 0; i < 8; i++) {
      const d = new Date(Date.UTC(2026, 0, 5 + i * 7)).toISOString().slice(0, 10);
      const sets = [done("8", "40")];
      if (i >= 4) sets.push(failed("8", "100"));
      history.push(session(d, sets));
    }
    const r = mesocycleComparison(history);
    assert.equal(r.cycles.length, 2);
    assert.equal(r.comparison.e1rmChangePct, 0);
    assert.equal(r.comparison.volumeChangePct, 0);
  });

  it("longitudinalOutcomes measures strength progression from performed sets only", () => {
    const history = [
      session("2026-01-05", [done("8", "40")]),
      session("2026-01-12", [done("8", "40")]),
      session("2026-01-19", [done("8", "40"), failed("8", "100")]),
    ];
    const r = longitudinalOutcomes(history);
    const bench = r.strengthProgression.find((x) => x.exerciseId === EX);
    assert.equal(bench.changePct, 0);
  });

  it("recommendationFollowThrough reads the first performed set, not a skipped one", () => {
    const history = [
      session("2026-01-05", [done("8", "40")]),
      session("2026-01-12", [done("8", "40")]),
      session("2026-01-19", [failed("8", "100"), done("8", "40")]),
    ];
    const r = recommendationFollowThrough(history);
    assert.equal(r.n, 2);
    assert.equal(r.avgE1rmGainFollowed ?? 0, 0);
    assert.equal(r.avgE1rmGainNotFollowed ?? 0, 0);
  });
});
