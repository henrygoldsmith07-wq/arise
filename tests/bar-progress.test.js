import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { barSlots, BAR_MAX_SLOTS } from "../src/lib/barProgress.js";

describe("barSlots", () => {
  it("draws nothing for an empty schedule", () => {
    assert.deepEqual(barSlots(0, 0), { slots: 0, filled: 0, done: 0, total: 0 });
  });

  it("fills one slot per completed session", () => {
    assert.deepEqual(barSlots(1, 6), { slots: 6, filled: 1, done: 1, total: 6 });
    assert.deepEqual(barSlots(3, 6), { slots: 6, filled: 3, done: 3, total: 6 });
  });

  it("fills the whole bar at completion", () => {
    assert.deepEqual(barSlots(8, 8), { slots: 8, filled: 8, done: 8, total: 8 });
  });

  it("clamps a done count larger than the total", () => {
    assert.deepEqual(barSlots(9, 6), { slots: 6, filled: 6, done: 6, total: 6 });
  });

  it("covers totals above the 12-slot cap proportionally", () => {
    const r = barSlots(12, 24);
    assert.equal(r.slots, BAR_MAX_SLOTS);
    assert.equal(r.filled, 6);
    assert.equal(barSlots(24, 24).filled, BAR_MAX_SLOTS);
    assert.equal(barSlots(0, 24).filled, 0);
  });

  it("treats junk input as zero", () => {
    assert.equal(barSlots(undefined, 4).done, 0);
    assert.equal(barSlots(-3, 4).done, 0);
    assert.equal(barSlots(2, "nope").slots, 0);
  });
});
