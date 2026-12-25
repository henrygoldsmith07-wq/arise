import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { totalVolumeKg } from "../src/lib/store.js";
import { weeklyVolume, strengthSeries } from "../src/lib/analytics.js";
import { weeklyVolume as coachWeeklyVolume } from "../src/lib/coachExport.js";

const EX = "chest-press-machine";
const set = (extra = {}) => ({
  reps: "10",
  weightKg: "40",
  completed: true,
  skipped: false,
  failed: false,
  ...extra,
});
// A session saved with "Save with unfinished sets": one completed set plus a
// skipped set, a failed set and an unfinished set, all carrying the prefilled
// reps and load the runner seeds from last time.
const session = {
  id: "s1",
  dateISO: "2026-10-05",
  title: "Upper",
  blocks: [
    {
      exerciseId: EX,
      sets: [
        set(),
        set({ completed: false, skipped: true }),
        set({ completed: false, skipped: true, failed: true }),
        set({ completed: false }),
      ],
    },
  ],
};

describe("volume and e1RM readers count only performed sets", () => {
  it("totalVolumeKg ignores skipped, failed and unfinished sets", () => {
    assert.equal(totalVolumeKg([session]), 400);
  });

  it("analytics.weeklyVolume ignores skipped, failed and unfinished sets", () => {
    assert.deepEqual(weeklyVolume([session]), [{ week: "2026-W40", vol: 400 }]);
  });

  it("coachExport.weeklyVolume ignores skipped, failed and unfinished sets", () => {
    assert.deepEqual(coachWeeklyVolume([session]), [
      { weekStart: "2026-10-05", sessions: 1, volumeKg: 400 },
    ]);
  });

  it("strengthSeries ignores skipped, failed and unfinished sets", () => {
    const series = strengthSeries([session], EX);
    assert.equal(series.length, 1);
    assert.equal(series[0].w, 40);
    assert.equal(series[0].r, 10);
  });

  it("legacy rows without a completed flag still count, but a failed one does not", () => {
    const legacy = {
      id: "s2",
      dateISO: "2026-10-06",
      blocks: [
        {
          exerciseId: EX,
          sets: [
            { reps: "8", weightKg: "50" },
            { reps: "8", weightKg: "60", failed: true },
          ],
        },
      ],
    };
    assert.equal(totalVolumeKg([legacy]), 400);
    assert.equal(strengthSeries([legacy], EX).length, 1);
  });
});
