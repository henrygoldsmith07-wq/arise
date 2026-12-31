import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { quantile, usualRange } from "../src/lib/usualRange.js";

describe("quantile", () => {
  it("returns null for an empty list", () => {
    assert.equal(quantile([], 0.5), null);
  });

  it("interpolates between neighbours", () => {
    assert.equal(quantile([1, 2, 3, 4], 0.25), 1.75);
    assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
    assert.equal(quantile([1, 2, 3, 4], 0.75), 3.25);
  });

  it("returns the single value for one-element input", () => {
    assert.equal(quantile([7], 0.25), 7);
    assert.equal(quantile([7], 0.75), 7);
  });
});

describe("usualRange", () => {
  it("needs at least four points before there is a band", () => {
    assert.equal(usualRange([10, 12, 14]), null);
    assert.equal(usualRange([]), null);
    assert.equal(usualRange(null), null);
  });

  it("builds the band from the user's own interquartile range", () => {
    const r = usualRange([10, 12, 14, 16, 20]);
    assert.equal(r.n, 5);
    assert.equal(r.lo, 12);
    assert.equal(r.hi, 16);
    assert.equal(r.current, 20);
    assert.equal(r.inRange, false);
    assert.deepEqual(r.values, [10, 12, 14, 16, 20]);
  });

  it("marks a current value inside the band as in range", () => {
    const r = usualRange([20, 14, 12, 16, 13]);
    assert.equal(r.current, 13);
    assert.equal(r.inRange, true);
  });

  it("drops non-finite values and keeps the newest as current", () => {
    const r = usualRange([10, NaN, "12", 14, undefined, 16]);
    assert.equal(r.n, 4);
    assert.equal(r.current, 16);
    assert.equal(r.lo, 11.5);
    assert.equal(r.hi, 14.5);
  });

  it("handles a flat series without dividing by zero", () => {
    const r = usualRange([30, 30, 30, 30]);
    assert.equal(r.lo, 30);
    assert.equal(r.hi, 30);
    assert.equal(r.inRange, true);
  });

  it("rounds outputs to one decimal", () => {
    const r = usualRange([10, 11, 13, 17]);
    assert.equal(r.mean, 12.8);
    assert.equal(r.lo, 10.8);
    assert.equal(r.hi, 14);
  });
});
