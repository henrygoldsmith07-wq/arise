import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  recommendNext,
  recommendSets,
  romProgression,
  personalisedRate,
  sessionBestSummaries,
  fatigueFadeInLastSession,
  personalCalibrationFromHistory,
} from "../src/lib/progression.js";
import {
  frequencyEffectEstimate,
  autoregulationShiftEstimate,
  volumeToleranceEstimate,
} from "../src/lib/progressionModel.js";
import { deloadEffectiveness } from "../src/lib/progressionPolicies.js";

const EX = "bench-press-dumbbell";
const done = (reps = "12", weightKg = "30", extra = {}) => ({
  reps,
  weightKg,
  rpe: "8",
  completed: true,
  skipped: false,
  failed: false,
  ...extra,
});
const skipped = (reps = "8", weightKg = "40", extra = {}) => ({
  reps,
  weightKg,
  rpe: "",
  completed: false,
  skipped: true,
  failed: false,
  ...extra,
});
const failed = (reps = "8", weightKg = "40", extra = {}) => ({
  reps,
  weightKg,
  rpe: "",
  completed: false,
  skipped: true,
  failed: true,
  ...extra,
});
const unfinished = (reps = "8", weightKg = "40") => ({
  reps,
  weightKg,
  rpe: "",
  completed: false,
  skipped: false,
  failed: false,
});
const session = (dateISO, sets, exerciseId = EX) => ({
  id: `s-${dateISO}`,
  dateISO,
  blocks: [{ exerciseId, sets }],
});
const LOOSE = {
  progressionModel: {
    minExposuresPerExercise: 4,
    minExposuresPerMovement: 6,
    minExposuresPerRepRange: 6,
    minSessionsForResponseShift: 8,
    minPairsFatigue: 3,
    minPerBucketFrequency: 3,
    volumeMinWeeks: 5,
    equivalenceMinPairs: 3,
    maxIncPctDelta: 0.02,
    autoregulationShiftMax: 0.01,
  },
};

describe("progression engine counts only performed sets", () => {
  it("recommendNext ignores a skipped heavy set", () => {
    const history = [session("2026-01-05", [done("12", "30"), skipped("8", "40")])];
    const r = recommendNext({ exerciseId: EX, history, targetReps: "8–12" });
    assert.equal(r.load, 32.5, r.reason);
  });

  it("recommendNext ignores a failed heavy set", () => {
    const history = [session("2026-01-05", [done("12", "30"), failed("8", "40")])];
    const r = recommendNext({ exerciseId: EX, history, targetReps: "8–12" });
    assert.equal(r.load, 32.5, r.reason);
  });

  it("sessionBestSummaries skips skipped, failed and unfinished sets", () => {
    const history = [
      session("2026-01-05", [
        done("12", "30"),
        skipped("8", "40"),
        failed("8", "45"),
        unfinished("8", "50"),
      ]),
    ];
    const best = sessionBestSummaries(history, EX);
    assert.equal(best.length, 1);
    assert.equal(best[0].weightKg, 30);
    assert.equal(best[0].reps, 12);
  });

  it("personalisedRate fits only performed sets", () => {
    const base = [
      session("2026-01-05", [done("8", "20")]),
      session("2026-01-12", [done("8", "21")]),
      session("2026-01-19", [done("8", "22")]),
      session("2026-01-26", [done("8", "23")]),
    ];
    const polluted = [
      ...base.slice(0, 3),
      session("2026-01-26", [done("8", "23"), skipped("8", "60"), failed("8", "60")]),
    ];
    assert.deepEqual(personalisedRate(polluted, EX), personalisedRate(base, EX));
  });

  it("recommendSets ignores skipped sets when judging top of range and effort", () => {
    const history = [
      session("2026-01-05", [done("12", "30", { rpe: "7" })]),
      session("2026-01-12", [done("10", "30", { rpe: "7" }), skipped("12", "30")]),
    ];
    const r = recommendSets(history, EX, { targetReps: "8–12" });
    assert.equal(r.add, false, r.reason);
  });

  it("romProgression ignores a skipped deeper set", () => {
    const history = [
      session("2026-01-05", [done("12", "40", { rom: "parallel" })], "barbell-back-squat"),
      session(
        "2026-01-12",
        [done("12", "40", { rom: "parallel" }), skipped("12", "40", { rom: "full" })],
        "barbell-back-squat",
      ),
    ];
    const r = romProgression(history, "barbell-back-squat", { targetReps: "8–12" });
    assert.equal(r.next, "full", r.reason);
  });

  it("fatigue fade counts failed sets saved with skipped: true", () => {
    const history = [session("2026-01-05", [done("12", "40"), failed("9", "40"), failed("9", "40")])];
    assert.ok(fatigueFadeInLastSession(history, EX, 8));
  });

  it("personalCalibrationFromHistory grades failed attempts saved with skipped: true", () => {
    const presc = (load) => ({ prescribedLoadKg: load, prescribedReps: 8, prescribedRepRange: "8–12" });
    const history = Array.from({ length: 6 }, (_, k) => ({
      id: `f${k}`,
      dateISO: `2026-03-0${k + 1}`,
      blocks: [
        {
          exerciseId: EX,
          prescription: presc(25),
          sets: [
            { reps: "6", weightKg: "25", rpe: "10", completed: false, skipped: true, failed: true, assistedKg: 0 },
          ],
        },
      ],
    }));
    const pc = personalCalibrationFromHistory(history, { exerciseId: EX });
    assert.equal(pc.samples, 6);
    assert.equal(pc.active, true);
    assert.ok(pc.jumpMultiplier < 1);
  });

  it("personalCalibrationFromHistory ignores a skipped heavy set when grading the attempt", () => {
    const presc = (load) => ({ prescribedLoadKg: load, prescribedReps: 8, prescribedRepRange: "8–12" });
    const history = Array.from({ length: 6 }, (_, k) => ({
      id: `g${k}`,
      dateISO: `2026-03-0${k + 1}`,
      blocks: [
        {
          exerciseId: EX,
          prescription: presc(25),
          sets: [
            { reps: "6", weightKg: "25", rpe: "10", completed: true, skipped: false, failed: false, assistedKg: 0 },
            { reps: "8", weightKg: "40", rpe: "", completed: false, skipped: true, failed: false, assistedKg: 0 },
          ],
        },
      ],
    }));
    const pc = personalCalibrationFromHistory(history, { exerciseId: EX });
    assert.equal(pc.samples, 6);
    assert.equal(pc.active, true);
    assert.ok(pc.jumpMultiplier < 1);
  });

  it("frequencyEffectEstimate ignores skipped and failed sets", () => {
    const clean = [
      session("2026-01-01", [done("8", "20")]),
      session("2026-01-04", [done("8", "21")]),
      session("2026-01-07", [done("8", "22")]),
      session("2026-01-10", [done("8", "23")]),
    ];
    const polluted = [
      ...clean.slice(0, 3),
      session("2026-01-10", [done("8", "23"), skipped("8", "60"), failed("8", "60")]),
    ];
    assert.deepEqual(
      frequencyEffectEstimate(polluted, { config: LOOSE }),
      frequencyEffectEstimate(clean, { config: LOOSE }),
    );
  });

  it("autoregulationShiftEstimate ignores skipped and failed sets", () => {
    const clean = Array.from({ length: 8 }, (_, k) =>
      session(`2026-02-${String(k + 1).padStart(2, "0")}`, [
        done("8", "20", { rpe: "7" }),
        done("8", "20", { rpe: "7" }),
      ]),
    );
    const polluted = clean.map((s, k) =>
      k < 4
        ? s
        : session(s.dateISO, [
            ...s.blocks[0].sets,
            skipped("8", "40", { rpe: "10" }),
            failed("8", "40", { rpe: "10" }),
          ]),
    );
    assert.deepEqual(
      autoregulationShiftEstimate(polluted, { config: LOOSE }),
      autoregulationShiftEstimate(clean, { config: LOOSE }),
    );
  });

  it("deloadEffectiveness ignores skipped and failed sets", () => {
    const events = [{ type: "deload:prescribed", at: "2026-02-01T00:00:00Z" }];
    const history = [
      session("2026-01-25", [done("8", "40")]),
      session("2026-02-05", [done("8", "40"), skipped("8", "80"), failed("8", "80")]),
    ];
    const eff = deloadEffectiveness({ events, history });
    assert.equal(eff.tracked, true);
    assert.equal(eff.postBest, 50.7);
    assert.equal(eff.deltaPct, 0);
  });

  it("volumeToleranceEstimate counts only performed sets", () => {
    const clean = [
      session("2026-01-05", [done("8", "20")]),
      session("2026-01-12", [done("8", "21")]),
      session("2026-01-19", [done("8", "22")]),
      session("2026-01-26", [done("8", "23")]),
      session("2026-02-02", [done("8", "24")]),
      session("2026-02-09", [done("8", "25")]),
    ];
    const polluted = clean.map((s, k) =>
      k < 3 ? session(s.dateISO, [...s.blocks[0].sets, skipped("8", "60"), failed("8", "60")]) : s,
    );
    assert.deepEqual(
      volumeToleranceEstimate(polluted, { config: LOOSE }),
      volumeToleranceEstimate(clean, { config: LOOSE }),
    );
  });
});
