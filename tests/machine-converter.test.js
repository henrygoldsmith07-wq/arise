import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MACHINES, MACHINE_EXERCISES, machinesFor, convertLoad } from "../src/lib/machineConverter.js";

const machine = (id) => MACHINES.find((m) => m.id === id);

describe("machine catalogue", () => {
  it("has unique ids and positive factors", () => {
    const ids = MACHINES.map((m) => m.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const m of MACHINES) {
      assert.ok(m.factor > 0, `${m.id} needs a positive factor`);
      assert.ok(MACHINE_EXERCISES.includes(m.exerciseId));
      assert.ok(m.brand && m.machine);
    }
  });

  it("offers at least two machines for every lift", () => {
    assert.equal(MACHINE_EXERCISES.length, 4);
    for (const id of MACHINE_EXERCISES) {
      assert.ok(machinesFor(id).length >= 2, `${id} needs a comparison`);
    }
  });

  it("machinesFor only returns that lift's machines", () => {
    const list = machinesFor("machine-chest-press");
    assert.ok(list.length >= 2);
    assert.ok(list.every((m) => m.exerciseId === "machine-chest-press"));
    assert.deepEqual(machinesFor("unknown"), []);
  });
});

describe("convertLoad", () => {
  it("returns the same load on the same machine", () => {
    const tg = machine("technogym-chest-press");
    assert.deepEqual(convertLoad({ weightKg: 60, from: tg, to: tg }), { totalKg: 60, perSideKg: null });
  });

  it("scales by the factor ratio and the calibration", () => {
    const tg = machine("technogym-chest-press");
    const life = machine("life-chest-press");
    assert.equal(convertLoad({ weightKg: 60, from: tg, to: life }).totalKg, 63);
    assert.equal(convertLoad({ weightKg: 60, from: tg, to: life, calibration: 1.1 }).totalKg, 69.5);
    assert.equal(convertLoad({ weightKg: 60, from: tg, to: life, calibration: 0.9 }).totalKg, 57);
  });

  it("splits plate-loaded machines into per-side load above the empty machine", () => {
    const tg = machine("technogym-chest-press");
    const hammer = machine("hammer-chest-press");
    const r = convertLoad({ weightKg: 60, from: tg, to: hammer });
    assert.equal(r.totalKg, 66.5);
    assert.equal(r.perSideKg, 26);
  });

  it("never goes below the empty machine's base load", () => {
    const tg = machine("technogym-chest-press");
    const hammer = machine("hammer-chest-press");
    const r = convertLoad({ weightKg: 5, from: tg, to: hammer });
    assert.equal(r.totalKg, 15);
    assert.equal(r.perSideKg, 0);
  });

  it("returns a zero result for missing or non-positive input", () => {
    const tg = machine("technogym-chest-press");
    assert.deepEqual(convertLoad({ weightKg: 0, from: tg, to: tg }), { totalKg: 0, perSideKg: null });
    assert.deepEqual(convertLoad({ weightKg: 60, from: tg, to: null }), { totalKg: 0, perSideKg: null });
    assert.deepEqual(convertLoad({ weightKg: -10, from: tg, to: tg }), { totalKg: 0, perSideKg: null });
  });

  it("rounds stack results to the nearest half kilo", () => {
    const row = machine("technogym-row");
    const matrix = machine("matrix-row");
    const r = convertLoad({ weightKg: 50, from: row, to: matrix });
    assert.equal(r.totalKg, 52.5);
    assert.equal(r.perSideKg, null);
  });
});
