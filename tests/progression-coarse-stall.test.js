import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendNext, COARSE_JUMP_PCT } from '../src/lib/progression.js';

const mk = (d, w, r, rpe = 8) => ({ dateISO: d, blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ weightKg: w, reps: r, rpe }] }] });
const rec = (w, reps, plateConfig) => recommendNext({
  exerciseId: 'bench-press-dumbbell', history: [mk('2026-10-01', w, reps)], targetReps: '8–12', asOfDateISO: '2026-10-06', plateConfig,
});
const rack = (step, max) => ({ barWeightKg: 20, dumbbellsKg: Array.from({ length: Math.round(max / step) }, (_, i) => Math.round((i + 1) * step * 100) / 100) });
const mentionsKg = (reason, load) => String(reason).replace(/\s+/g, '').includes(`${load}kg`);

test('top of the range at 12 kg on a 2 kg rack schedules a load above 12', () => {
  const r = rec(12, 12, { barWeightKg: 20 });
  assert.ok(r.load > 12, `12 kg stayed at ${r.load}: ${r.reason}`);
  assert.equal(r.reps, 8);
  assert.ok(mentionsKg(r.reason, r.load), r.reason);
});

test('a 5 kg rack at 20 kg returns a load above 20 once the rep ladder is spent', () => {
  const r = rec(20, 15, rack(5, 80));
  assert.ok(r.load > 20, `20 kg stayed at ${r.load}: ${r.reason}`);
  assert.ok(mentionsKg(r.reason, r.load), r.reason);
});

test('a 5 kg rack at 20 kg defers the 25 kg step with extra reps first', () => {
  const r = rec(20, 12, rack(5, 80));
  assert.equal(r.load, 20, r.reason);
  assert.equal(r.reps, 13);
  assert.ok(r.coarseJump, r.reason);
  assert.ok(r.coarseJump.jumpPct > COARSE_JUMP_PCT * 100, r.reason);
});

test('a forced 50 % rung at 4 kg defers to reps instead of jumping to 6 kg', () => {
  const r = rec(4, 12, { barWeightKg: 20 });
  assert.equal(r.load, 4, r.reason);
  assert.equal(r.reps, 13);
  assert.ok(r.coarseJump, r.reason);
  assert.equal(r.coarseJump.jumpPct, 50);
});

test('a rack with nothing heavier holds the logged load and says so', () => {
  const r = rec(15, 12, { barWeightKg: 20, dumbbellsKg: [5, 10, 15] });
  assert.equal(r.load, 15, r.reason);
  assert.equal(r.reps, 12);
  assert.equal(r.equipmentLimited, true);
  assert.equal(r.plateLoad, undefined);
  assert.match(r.reason, /tops out at 15kg/);
});

test('an equipment-limited hold never asks for fewer reps than were logged', () => {
  const r = rec(15, 13, { barWeightKg: 20, dumbbellsKg: [5, 10, 15] });
  assert.equal(r.load, 15, r.reason);
  assert.equal(r.reps, 13);
  assert.match(r.reason, /stay at 15 kg for 13 reps/);
});

test('a coarse-jump hold carries no plate check for the heavier step', () => {
  const r = rec(20, 12, rack(5, 80));
  assert.equal(r.load, 20, r.reason);
  assert.equal(r.plateLoad, undefined);
  assert.equal(r.plateEquipment, undefined);
  assert.match(r.reason, /20 → 25 kg/);
});

test('a sweep over 2–60 kg never schedules an increase at or below the logged load', () => {
  const racks = [{ config: rack(2, 80), max: 60 }, { config: rack(4, 80), max: 60 }, { config: rack(5, 80), max: 60 }, { config: { barWeightKg: 20 }, max: 60 }];
  let increases = 0, holds = 0, limited = 0;
  for(const { config, max } of racks){
    for(let load = 2; load <= max; load += 2){
      const r = rec(load, 12, config);
      assert.ok(!(r.load < load), `${load} kg dropped to ${r.load}: ${r.reason}`);
      if(r.coarseJump){
        assert.equal(r.load, load, `${load} kg moved on a coarse-jump hold: ${r.reason}`);
        assert.ok(r.reps > 12, r.reason);
        holds++;
      } else if(r.equipmentLimited){
        assert.equal(r.load, load, `${load} kg moved on an equipment-limited hold: ${r.reason}`);
        assert.equal(r.reps, 12, r.reason);
        limited++;
      } else {
        assert.ok(r.load > load, `${load} kg stalled at ${r.load}: ${r.reason}`);
        assert.ok(mentionsKg(r.reason, r.load), r.reason);
        increases++;
      }
    }
  }
  assert.ok(increases > 0 && holds > 0 && limited > 0, `sweep covered ${increases} increases, ${holds} coarse-jump holds and ${limited} equipment-limited holds`);
});
