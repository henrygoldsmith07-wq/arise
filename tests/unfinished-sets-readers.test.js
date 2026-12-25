import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildGuidedPayload } from "../src/lib/guidedMode.js";
import { buildSessionHistoryPayload } from "../src/lib/sessionRunnerModel.js";
import { strengthTrends, workCapacity, personalBests } from "../src/lib/performance.js";
import { progressAssessment } from "../src/lib/product.js";
import { e1rmSeries } from "../src/lib/liftGoals.js";
import { buildProgressReport } from "../src/lib/printReport.js";
import { buildHevyExport } from "../src/lib/hevyCsvExport.js";
import { parseCsvRecords } from "../src/lib/hevyCsvImport.js";
import { EXERCISE_BY_ID } from "../src/lib/data.js";

const EX = "bench-press-dumbbell";
const done = (reps = "8", weightKg = "50", extra = {}) => ({
  reps,
  weightKg,
  rpe: "8",
  completed: true,
  skipped: false,
  failed: false,
  ...extra,
});
const skipped = (reps = "8", weightKg = "120") => ({
  reps,
  weightKg,
  rpe: "",
  completed: false,
  skipped: true,
  failed: false,
});
const failed = (reps = "8", weightKg = "120", extra = {}) => ({
  reps,
  weightKg,
  rpe: "10",
  completed: false,
  skipped: false,
  failed: true,
  ...extra,
});
const failedStd = (reps = "8", weightKg = "120") => ({
  reps,
  weightKg,
  rpe: "10",
  completed: false,
  skipped: true,
  failed: true,
});
const unfinished = (reps = "8", weightKg = "130") => ({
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

describe("unfinished and failed sets stay out of performance readers", () => {
  it("guided payload logs unfinished sets as skipped", () => {
    const blocks = [
      {
        exerciseId: EX,
        reps: "8-12",
        restSec: 90,
        sets: [done("10", "30"), unfinished("8", "30")],
      },
    ];
    const p = buildGuidedPayload({
      session: { id: "s", dateISO: "2026-01-05", title: "Push", blocks: [] },
      blocks,
      startedAtISO: "2026-01-05T10:00:00.000Z",
    });
    assert.equal(p.blocks[0].sets[1].completed, false);
    assert.equal(p.blocks[0].sets[1].skipped, true);
    assert.equal(p.skippedSetsCount, 1);
  });

  it("guided payload marks failed sets skipped like the standard payload", () => {
    const blocks = [
      {
        exerciseId: EX,
        reps: "8-12",
        restSec: 90,
        sets: [failed("6", "30")],
      },
    ];
    const p = buildGuidedPayload({
      session: { id: "s", dateISO: "2026-01-05", title: "Push", blocks: [] },
      blocks,
      startedAtISO: "2026-01-05T10:00:00.000Z",
    });
    assert.equal(p.blocks[0].sets[0].failed, true);
    assert.equal(p.blocks[0].sets[0].skipped, true);
  });

  it("standard payload keeps an explicitly skipped set skipped with empty reps", () => {
    const payload = buildSessionHistoryPayload({
      session: { id: "s", dateISO: "2026-01-05", title: "Push", blocks: [] },
      blocks: [
        {
          exerciseId: EX,
          reps: "8-12",
          restSec: 90,
          sets: [done("8", "30"), { reps: "", weightKg: "", rpe: "", completed: false, skipped: true, failed: false }],
        },
      ],
      startedAt: "2026-01-05T10:00:00.000Z",
      nowISO: "2026-01-05T10:30:00.000Z",
    });
    assert.equal(payload.blocks[0].sets[1].skipped, true);
  });

  it("strengthTrends ignores failed and unfinished sets", () => {
    const history = [
      session("2026-01-01", [done("8", "50")]),
      session("2026-01-08", [done("8", "50"), failed("8", "120"), unfinished("8", "130")]),
    ];
    const [trend] = strengthTrends({ history, exerciseIds: [EX], minSessions: 2 });
    assert.equal(trend.status, "stable");
    assert.equal(trend.bestE1rm, 63);
  });

  it("workCapacity ignores failed and unfinished sets", () => {
    const history = [
      session("2026-01-01", [done("10", "50"), failed("10", "120"), unfinished("10", "130")]),
    ];
    const wc = workCapacity({ history });
    assert.equal(wc.avgVolumeKg, 500);
  });

  it("personalBests ignores failed and unfinished sets", () => {
    const history = [
      session("2026-01-01", [done("8", "50")]),
      session("2026-01-08", [done("8", "50"), failed("8", "120"), unfinished("8", "130")]),
    ];
    assert.deepEqual(personalBests({ history }), []);
  });

  it("progressAssessment ignores failed and unfinished sets in recent bests", () => {
    const history = ["2026-08-10", "2026-08-13", "2026-08-16", "2026-08-19", "2026-08-22", "2026-08-25"].map(
      (dateISO, i) => session(dateISO, [done("8", "20")]),
    );
    history[5].blocks[0].sets.push(failed("8", "60"), unfinished("8", "65"));
    const assessment = progressAssessment({ history, today: "2026-08-26" });
    assert.ok(!assessment.signals.some((signal) => signal.kind === "recent-best"));
  });

  it("e1rmSeries ignores failed and unfinished sets", () => {
    const history = [
      session("2026-01-01", [done("8", "50")]),
      session("2026-01-08", [failed("8", "120"), unfinished("8", "130")]),
    ];
    const series = e1rmSeries(history, EX);
    assert.equal(series.length, 1);
    assert.equal(series[0].dateISO, "2026-01-01");
  });

  it("buildProgressReport ignores failed and unfinished sets in PRs and set detail", () => {
    const store = {
      history: [session("2026-08-01", [done("6", "80"), failed("6", "120"), unfinished("6", "130")])],
    };
    const html = buildProgressReport(store, { today: "2026-09-06", includeSets: true });
    assert.ok(html.includes("80 kg"));
    assert.ok(!html.includes("120 kg"));
    assert.ok(!html.includes("130 kg"));
  });

  it("buildHevyExport exports a failed set as failure and drops unfinished sets", () => {
    const out = buildHevyExport(
      [
        session("2026-10-21", [done("8", "40"), failedStd("6", "60"), unfinished("8", "45")]),
      ],
      { byId: EXERCISE_BY_ID },
    );
    const recs = parseCsvRecords(out.csv);
    assert.equal(out.sets, 2);
    assert.deepEqual(
      recs.slice(1).map((r) => [r[8], r[9], r[10]]),
      [
        ["normal", "40", "8"],
        ["failure", "60", "6"],
      ],
    );
  });
});
