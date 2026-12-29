// cameraLog.js — turns Camera Coach sets into a normal Arise workout-log
// session payload, plus the small formatters the coach UI shares.
//
// Pure: no React, no storage. The payload is the same shape SessionRunner
// saves, so history, analytics, PRs, progression and backups treat a camera
// workout like any other logged session.

import { localDateISO } from './dateOnly.js';
import { EXERCISE_BY_ID } from './data.js';
import { CAMERA_MODES } from './repCounter.js';

export const MUSCLE_LABELS = Object.freeze({
  quads: 'Quads',
  glutes: 'Glutes',
  hamstrings: 'Hamstrings',
  core: 'Core',
  lowerBack: 'Lower back',
  chest: 'Chest',
  triceps: 'Triceps',
  shoulders: 'Shoulders',
  lats: 'Lats',
  biceps: 'Biceps',
  forearms: 'Forearms',
  traps: 'Traps',
  calves: 'Calves',
});

export function muscleLabels(keys = []){
  return keys.map((key)=> MUSCLE_LABELS[key] || key);
}

/** Estimated volume in kg: reps × load. Bodyweight (0/blank load) is 0 kg. */
export function cameraVolumeKg(sets = [], weightKg = 0){
  const load = Number(weightKg);
  if(!Number.isFinite(load) || load <= 0) return 0;
  const reps = (sets || []).reduce((total, set)=> total + Math.max(0, Number(set?.reps) || 0), 0);
  return Math.round(reps * load * 10) / 10;
}

export function totalReps(sets = []){
  return (sets || []).reduce((total, set)=> total + Math.max(0, Number(set?.reps) || 0), 0);
}

export function formatTempo(ms){
  if(!Number.isFinite(ms) || ms <= 0) return '—';
  const seconds = ms / 1000;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
}

export function formatRom(deg){
  return Number.isFinite(deg) ? `${Math.round(deg)}°` : '—';
}

/** Most recent non-zero load logged for an exercise, or null. */
export function lastLoadForExercise(history = [], exerciseId){
  for(let i = (history || []).length - 1; i >= 0; i -= 1){
    const blocks = history[i]?.blocks || [];
    for(let j = blocks.length - 1; j >= 0; j -= 1){
      const block = blocks[j];
      if(block?.exerciseId !== exerciseId) continue;
      const sets = (block.sets || []).filter(s=> s && !s.skipped && !s.failed);
      for(let k = sets.length - 1; k >= 0; k -= 1){
        const kg = Number(sets[k]?.weightKg);
        if(Number.isFinite(kg) && kg > 0) return kg;
      }
    }
  }
  return null;
}

/**
 * Build the Arise session payload for a Camera Coach workout.
 *
 * `sets` is the counter's completed-set array (each carrying reps and the
 * optional tempo / ROM / cue summary). Returns null when there is nothing to
 * log, so the caller can keep the Finish button disabled.
 */
export function buildCameraSessionPayload({
  modeId,
  exerciseId,
  sets = [],
  weightKg = 0,
  startedAt = null,
  finishedAt = null,
  availableEquipment = [],
  id = null,
  note = '',
} = {}){
  const cfg = CAMERA_MODES[modeId];
  const exercise = EXERCISE_BY_ID[exerciseId];
  const validSets = (sets || []).filter((set)=> Number(set?.reps) > 0);
  if(!validSets.length || !exercise) return null;

  const nowISO = finishedAt || new Date().toISOString();
  const startISO = startedAt || nowISO;
  const startMs = Date.parse(startISO);
  const endMs = Date.parse(nowISO);
  const durationMinutes = Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.max(1, Math.round((endMs - startMs) / 60000))
    : 1;
  const load = Number(weightKg);
  const weightStr = Number.isFinite(load) && load > 0 ? String(Math.round(load * 100) / 100) : '';
  const reps = totalReps(validSets);

  return {
    id: id || `camera-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    dateISO: localDateISO(startISO) || localDateISO(nowISO),
    title: `Camera Coach · ${exercise.name}`,
    mode: 'camera',
    durationMinutes,
    startedAt: startISO,
    finishedAt: nowISO,
    savedAt: nowISO,
    equipmentSnapshot: [...(availableEquipment || [])],
    exerciseOrder: [exerciseId],
    blocks: [
      {
        exerciseId,
        exerciseOrder: 0,
        equipment: exercise.equipment || null,
        sets: validSets.map((set)=> ({
          reps: String(Math.round(Number(set.reps))),
          weightKg: weightStr,
          rpe: '',
          completed: true,
          skipped: false,
          failed: false,
          side: null,
          assistedKg: null,
          rom: Number.isFinite(set.avgRomDeg) ? formatRom(set.avgRomDeg) : null,
          tempo: Number.isFinite(set.avgTempoMs) && set.avgTempoMs > 0
            ? `${(set.avgTempoMs / 1000).toFixed(1)}s`
            : null,
        })),
      },
    ],
    skippedSetsCount: 0,
    note: note || `Camera Coach auto-counted ${reps} rep${reps === 1 ? '' : 's'} across ${validSets.length} set${validSets.length === 1 ? '' : 's'}${cfg ? ` (${cfg.label})` : ''}.`,
    noteTags: [],
    painDiscomfort: false,
  };
}
