import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  sessionVolumeKg,
  sessionBestE1rm,
  painByExercise,
  painTrendWarnings,
  volumeJumpWarnings,
  loadJumpWarnings,
  unrealisticPrWarnings,
  failedRepWarnings,
  excessiveFatigueWarnings,
  techniquePromptFor,
} from "../src/lib/safety.js";

const set = (weightKg, reps, extra = {}) => ({ weightKg, reps, completed: true, ...extra });
const block = (exerciseId, sets) => ({ exerciseId, sets });
const sess = (dateISO, blocks, extra = {}) => ({
  dateISO,
  savedAt: `${dateISO}T10:00:00Z`,
  blocks,
  ...extra,
});
const skipped = (weightKg = 100, reps = 5) => ({
  weightKg,
  reps,
  completed: false,
  skipped: true,
  failed: false,
});
const failed = (weightKg = 100, reps = 5, extra = {}) => ({
  weightKg,
  reps,
  completed: false,
  skipped: false,
  failed: true,
  ...extra,
});
const failedStd = (weightKg = 100, reps = 5, extra = {}) => ({
  weightKg,
  reps,
  completed: false,
  skipped: true,
  failed: true,
  ...extra,
});
const unfinished = (weightKg = 100, reps = 5) => ({
  weightKg,
  reps,
  completed: false,
  skipped: false,
  failed: false,
});

describe("safety layer reads performed sets and real pain sessions", () => {
  it("does not call one painful session with two sets a pain pattern", () => {
    const history = [
      sess(
        "2026-09-01",
        [block("split-squat", [set(10, 8, { pain: true }), set(10, 8, { pain: true })])],
        { painDiscomfort: true },
      ),
    ];
    assert.equal(painTrendWarnings(history).length, 0);
  });

  it("records one painful date per session, not per set", () => {
    const history = [
      sess("2026-09-01", [
        block("split-squat", [set(10, 8, { pain: true }), set(10, 8, { pain: true })]),
      ]),
    ];
    assert.deepEqual(painByExercise(history).get("split-squat"), ["2026-09-01"]);
  });

  it("still flags two distinct painful sessions within the window", () => {
    const history = [
      sess("2026-08-25", [block("split-squat", [set(10, 8, { pain: true })])]),
      sess("2026-09-01", [block("split-squat", [set(10, 8, { pain: true })])]),
    ];
    assert.equal(painTrendWarnings(history).length, 1);
  });

  it("flags repeated failed sets saved with skipped: true", () => {
    const history = ["2026-08-17", "2026-08-24", "2026-08-31"].map((d) =>
      sess(d, [block("bench-press", [failedStd(100, 5)])]),
    );
    const out = failedRepWarnings(history);
    assert.equal(out.length, 1);
    assert.equal(out[0].exerciseId, "bench-press");
  });

  it("volume and e1RM ignore failed, skipped and unfinished sets", () => {
    const h = sess("2026-09-01", [
      block("bench-press", [
        set(80, 6),
        failed(100, 5),
        skipped(120, 5),
        unfinished(130, 5),
      ]),
    ]);
    assert.equal(Math.round(sessionVolumeKg(h)), 480);
    assert.ok(Math.abs(sessionBestE1rm(h) - 96) < 1e-9);
  });

  it("does not flag an implausible PR from a failed heavy set", () => {
    const history = [
      sess("2026-08-17", [block("deadlift", [set(80, 3)])]),
      sess("2026-08-24", [block("deadlift", [set(80, 3), failed(150, 3)])]),
    ];
    assert.equal(unrealisticPrWarnings(history).length, 0);
  });

  it("does not flag a load jump from a failed heavy set", () => {
    const history = [
      sess("2026-08-17", [block("bench-press", [set(80, 6)])]),
      sess("2026-08-24", [block("bench-press", [set(80, 6), failed(120, 6)])]),
    ];
    assert.equal(loadJumpWarnings(history).length, 0);
  });

  it("does not flag a volume jump from skipped or failed sets", () => {
    const history = [
      sess("2026-08-17", [block("bench-press", [set(50, 10)])]),
      sess("2026-08-24", [
        block("bench-press", [set(50, 10), skipped(100, 10), failed(100, 10)]),
      ]),
    ];
    assert.equal(volumeJumpWarnings(history).length, 0);
  });

  it("does not count failed set RPE toward fatigue", () => {
    const readinessLog = [
      { dateISO: "2026-09-01", score: 30 },
      { dateISO: "2026-09-02", score: 30 },
      { dateISO: "2026-09-03", score: 30 },
    ];
    const history = ["2026-08-30", "2026-09-01", "2026-09-03"].map((d) =>
      sess(d, [block("bench-press", [set(50, 10, { rpe: 7 }), failed(100, 5, { rpe: 10 })])]),
    );
    assert.equal(excessiveFatigueWarnings(history, readinessLog).length, 0);
  });

  it("reads a failed set technique note but ignores a skipped one", () => {
    const failedNote = [
      sess("2026-09-01", [
        block("goblet-squat", [
          set(20, 10),
          failedStd(20, 10, { rom: "shallow" }),
        ]),
      ]),
    ];
    const p = techniquePromptFor("goblet-squat", failedNote);
    assert.ok(p);
    assert.match(p.message, /range: shallow/);
    const skippedNote = [
      sess("2026-08-25", [block("goblet-squat", [set(20, 10, { rom: "full" })])]),
      sess("2026-09-01", [
        block("goblet-squat", [set(20, 10, { rom: "full" }), skipped(20, 10)]),
      ]),
    ];
    skippedNote[1].blocks[0].sets[1].rom = "shallow";
    assert.equal(techniquePromptFor("goblet-squat", skippedNote), null);
  });
});
