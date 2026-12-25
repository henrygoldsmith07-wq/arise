import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  recordRecommendation,
  attachOutcome,
  validateSubstitutions,
} from "../src/lib/longitudinal.js";
import {
  exposuresFor,
  doubleProgressionRec,
  validateDeloadDecisions,
} from "../src/lib/study.js";

const EX = "bench-press-dumbbell";
const CONSENT = { telemetryEnabled: true };
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}
const done = (reps = "12", weightKg = "30", extra = {}) => ({
  reps,
  weightKg,
  rpe: "8",
  completed: true,
  skipped: false,
  failed: false,
  ...extra,
});
const skipped = (reps = "8", weightKg = "60") => ({
  reps,
  weightKg,
  rpe: "",
  completed: false,
  skipped: true,
  failed: false,
});
const failed = (reps = "8", weightKg = "60", extra = {}) => ({
  reps,
  weightKg,
  rpe: "10",
  completed: false,
  skipped: true,
  failed: true,
  ...extra,
});
const unfinished = (reps = "8", weightKg = "60") => ({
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

function record(storage, { recommendation, history, dueDateISO = "2026-01-05" }) {
  return recordRecommendation({
    exerciseId: EX,
    recommendation,
    history,
    dueDateISO,
    preferences: CONSENT,
    nowISO: "2026-01-01T12:00:00.000Z",
    storage,
  });
}

describe("evaluation ledger counts only performed sets", () => {
  it("attachOutcome grades the performed set, not a skipped heavy set", () => {
    const storage = memoryStorage();
    record(storage, {
      recommendation: { load: 32.5, reps: 8, reason: "t" },
      history: [session("2026-01-01", [done("12", "30")])],
    });
    const [resolved] = attachOutcome({
      sessionId: "s1",
      dateISO: "2026-01-05",
      blocks: [{ exerciseId: EX, sets: [done("12", "30"), skipped("8", "60")] }],
      preferences: CONSENT,
      nowISO: "2026-01-05T20:00:00.000Z",
      storage,
    });
    assert.equal(resolved.outcome.load, 30);
    assert.equal(resolved.outcome.reps, 12);
    assert.equal(resolved.outcome.e1rm, 42);
  });

  it("attachOutcome grades a failed attempt saved with skipped: true as followed and not met", () => {
    const storage = memoryStorage();
    record(storage, {
      recommendation: { load: 25, reps: 8, reason: "t" },
      history: [session("2026-01-01", [done("8", "20")])],
    });
    const [resolved] = attachOutcome({
      sessionId: "s1",
      dateISO: "2026-01-05",
      blocks: [{ exerciseId: EX, sets: [failed("6", "25")] }],
      preferences: CONSENT,
      nowISO: "2026-01-05T20:00:00.000Z",
      storage,
    });
    assert.equal(resolved.outcome.followed, true);
    assert.equal(resolved.outcome.metTarget, false);
    assert.equal(resolved.outcome.failedSets, 1);
    assert.equal(resolved.outcome.label, "too-aggressive");
  });

  it("attachOutcome never lets a failed set make the target look met", () => {
    const storage = memoryStorage();
    record(storage, {
      recommendation: { load: 25, reps: 8, reason: "t" },
      history: [session("2026-01-01", [done("8", "20")])],
    });
    const [resolved] = attachOutcome({
      sessionId: "s1",
      dateISO: "2026-01-05",
      blocks: [{ exerciseId: EX, sets: [failed("8", "25")] }],
      preferences: CONSENT,
      nowISO: "2026-01-05T20:00:00.000Z",
      storage,
    });
    assert.equal(resolved.outcome.metTarget, false);
    assert.equal(resolved.outcome.label, "too-aggressive");
  });

  it("attachOutcome never lets a failed set meet a baseline arm's target", () => {
    const storage = memoryStorage();
    record(storage, {
      recommendation: { load: 25, reps: 8, reason: "t" },
      history: [session("2026-01-01", [done("8", "20")])],
    });
    const [resolved] = attachOutcome({
      sessionId: "s1",
      dateISO: "2026-01-05",
      blocks: [{ exerciseId: EX, sets: [failed("8", "25")] }],
      preferences: CONSENT,
      nowISO: "2026-01-05T20:00:00.000Z",
      storage,
    });
    assert.equal(resolved.outcome.arms.flat.metTarget, false);
    assert.equal(resolved.outcome.arms["linear-progression"].metTarget, false);
  });

  it("attachOutcome volume counts only performed sets", () => {
    const storage = memoryStorage();
    record(storage, {
      recommendation: { load: 32.5, reps: 8, reason: "t" },
      history: [session("2026-01-01", [done("12", "30")])],
    });
    const [resolved] = attachOutcome({
      sessionId: "s1",
      dateISO: "2026-01-05",
      blocks: [
        { exerciseId: EX, sets: [done("12", "30"), skipped("8", "60"), failed("8", "60")] },
      ],
      preferences: CONSENT,
      nowISO: "2026-01-05T20:00:00.000Z",
      storage,
    });
    assert.equal(resolved.outcome.volumeKg, 360);
  });

  it("recordRecommendation previousBest ignores skipped and failed sets", () => {
    const storage = memoryStorage();
    const rec = record(storage, {
      recommendation: { load: 32.5, reps: 8, reason: "t" },
      history: [
        session("2026-01-01", [done("12", "30")]),
        session("2026-01-03", [skipped("8", "60"), failed("8", "60")]),
      ],
    });
    assert.equal(rec.basis.previousBest.weightKg, 30);
    assert.equal(rec.recommendedAction, "add_load");
  });

  it("validateSubstitutions ignores a skipped follow-up set", () => {
    const history = [
      {
        id: "s1",
        dateISO: "2026-01-01",
        blocks: [
          {
            exerciseId: "goblet-squat",
            substitutionFrom: "barbell-squat",
            substitutionReason: "no rack",
            sets: [done("10", "24")],
          },
        ],
      },
      {
        id: "s2",
        dateISO: "2026-01-05",
        blocks: [{ exerciseId: "goblet-squat", sets: [skipped("10", "60")] }],
      },
    ];
    const result = validateSubstitutions(history);
    assert.equal(result.performed, 1);
    assert.equal(result.rows[0].nextE1rm, null);
    assert.equal(result.rows[0].retained, null);
  });

  it("doubleProgressionRec ignores a skipped heavy set", () => {
    const history = [
      session("2026-01-01", [done("12", "30")]),
      session("2026-01-05", [skipped("8", "60")]),
    ];
    const rec = doubleProgressionRec({ history, exerciseId: EX, targetReps: "8–12" });
    assert.equal(rec.load, 32.5);
    assert.equal(rec.reps, 8);
  });

  it("exposuresFor ignores skipped, failed and unfinished sets", () => {
    const history = [
      session("2026-01-01", [done("12", "30")]),
      session("2026-01-05", [skipped("8", "60"), failed("8", "60"), unfinished("8", "60")]),
    ];
    const exposures = exposuresFor(history, EX);
    assert.equal(exposures.length, 1);
    assert.equal(exposures[0].best.weightKg, 30);
  });

  it("validateDeloadDecisions volume ignores skipped and failed sets", () => {
    const history = [
      session("2026-01-05", [done("10", "30")]),
      session("2026-01-06", [skipped("10", "60"), failed("10", "60")]),
    ];
    const result = validateDeloadDecisions([{ dateISO: "2026-01-08", signals: ["plateau"] }], history);
    assert.equal(result.rows[0].volumeBeforeKg, 300);
  });
});
