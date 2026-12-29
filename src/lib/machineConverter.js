// machineConverter.js — "Switch gyms. Never guess." (BootsFin idea): map a
// usual load on one brand's machine to an estimated equivalent on another.
//
// The factors are STARTING ESTIMATES from each machine's typical lever /
// cam / stack feel — no manufacturer publishes cross-brand equivalence, so
// the UI calls the result an estimate and the calibration slider lets the
// lifter dial it to how it actually feels on their machines.
export const MACHINES = [
  { id: 'technogym-chest-press', brand: 'Technogym', machine: 'Pure Strength Chest Press', exerciseId: 'machine-chest-press', factor: 1.0, baseKg: 0, load: 'stack' },
  { id: 'hammer-chest-press', brand: 'Hammer Strength', machine: 'ISO-Lateral Bench Press', exerciseId: 'machine-chest-press', factor: 0.9, baseKg: 15, load: 'plate' },
  { id: 'life-chest-press', brand: 'Life Fitness', machine: 'Insignia Chest Press', exerciseId: 'machine-chest-press', factor: 0.95, baseKg: 0, load: 'stack' },
  { id: 'precor-chest-press', brand: 'Precor', machine: 'Discovery Chest Press', exerciseId: 'machine-chest-press', factor: 1.05, baseKg: 0, load: 'stack' },
  { id: 'matrix-chest-press', brand: 'Matrix', machine: 'Aura Chest Press', exerciseId: 'machine-chest-press', factor: 0.92, baseKg: 0, load: 'stack' },
  { id: 'technogym-shoulder-press', brand: 'Technogym', machine: 'Pure Strength Shoulder Press', exerciseId: 'machine-shoulder-press', factor: 1.0, baseKg: 0, load: 'stack' },
  { id: 'hammer-shoulder-press', brand: 'Hammer Strength', machine: 'ISO-Lateral Shoulder Press', exerciseId: 'machine-shoulder-press', factor: 0.9, baseKg: 12, load: 'plate' },
  { id: 'life-shoulder-press', brand: 'Life Fitness', machine: 'Insignia Shoulder Press', exerciseId: 'machine-shoulder-press', factor: 0.95, baseKg: 0, load: 'stack' },
  { id: 'technogym-row', brand: 'Technogym', machine: 'Pure Strength Low Row', exerciseId: 'machine-row', factor: 1.0, baseKg: 0, load: 'stack' },
  { id: 'hammer-row', brand: 'Hammer Strength', machine: 'ISO-Lateral Low Row', exerciseId: 'machine-row', factor: 0.9, baseKg: 15, load: 'plate' },
  { id: 'matrix-row', brand: 'Matrix', machine: 'Aura Seated Row', exerciseId: 'machine-row', factor: 0.95, baseKg: 0, load: 'stack' },
  { id: 'technogym-pec-deck', brand: 'Technogym', machine: 'Pure Strength Pec Deck', exerciseId: 'pec-deck', factor: 1.0, baseKg: 0, load: 'stack' },
  { id: 'life-pec-deck', brand: 'Life Fitness', machine: 'Insignia Pec Fly', exerciseId: 'pec-deck', factor: 0.95, baseKg: 0, load: 'stack' },
];

export const MACHINE_EXERCISES = [...new Set(MACHINES.map((m) => m.exerciseId))];

export function machinesFor(exerciseId) {
  return MACHINES.filter((m) => m.exerciseId === exerciseId);
}

/** Estimated equivalent total (and per-side load for plate-loaded machines). */
export function convertLoad({ weightKg, from, to, calibration = 1 }) {
  const w = Number(weightKg) || 0;
  if (!from || !to || !(w > 0)) return { totalKg: 0, perSideKg: null };
  const eq = w * (from.factor / to.factor) * (Number(calibration) || 1);
  if (to.load === 'plate') {
    const total = Math.max(to.baseKg, eq);
    return { totalKg: Math.round(total * 2) / 2, perSideKg: Math.round(Math.max(0, (total - to.baseKg) / 2) * 2) / 2 };
  }
  return { totalKg: Math.round(eq * 2) / 2, perSideKg: null };
}
