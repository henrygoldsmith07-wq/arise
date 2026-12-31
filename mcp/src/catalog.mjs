// catalog.mjs — Arise's exercise library, teaching text and 3D availability.
//
// Reads the app's own modules (src/lib/data.js, exerciseTeaching.js) rather
// than keeping a copy: the MCP server and the app always agree on the 324
// exercises, their muscles, equipment, substitutions and coaching text.

import fs from 'node:fs';
import {
  EXERCISES,
  EXERCISE_BY_ID,
  MUSCLES,
  EQUIPMENT,
  LEVELS,
  EXERCISE_TAGS,
  PROGRAMS,
  PROGRAM_BY_ID,
  searchExercises as searchLibrary,
  exerciseAvailable,
} from '../../src/lib/data.js';
import { setExerciseText, exerciseText } from '../../src/lib/exerciseText.js';
import { teachingFor } from '../../src/lib/exerciseTeaching.js';
import { classifyExercise, isDeprecated } from '../../src/lib/exerciseTaxonomy.js';

const TEXT_URL = new URL('../../src/lib/data/exercise-text.json', import.meta.url);
const MAP_URL = new URL('../../src/lib/exercise3d/map.json', import.meta.url);

let textLoaded = false;
function ensureText() {
  if (textLoaded) return;
  textLoaded = true;
  try {
    setExerciseText(JSON.parse(fs.readFileSync(TEXT_URL, 'utf8')));
  } catch {
    // Teaching falls back to cue-derived wording when the text asset is absent.
  }
}

let threeDMap = null;
function loadThreeDMap() {
  if (threeDMap) return threeDMap;
  try {
    const parsed = JSON.parse(fs.readFileSync(MAP_URL, 'utf8'));
    threeDMap = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    threeDMap = {};
  }
  return threeDMap;
}

export function has3d(exerciseId) {
  return Boolean(loadThreeDMap()[exerciseId]);
}

export function threeDIdFor(exerciseId) {
  return loadThreeDMap()[exerciseId] || null;
}

export const TAXONOMY = {
  muscles: MUSCLES,
  levels: LEVELS,
  equipment: EQUIPMENT.map((e) => ({ id: e.id, label: e.label })),
  tags: EXERCISE_TAGS.map((t) => ({ id: t.id, label: t.label })),
};

export function exerciseSummary(ex, { kit = null } = {}) {
  if (!ex) return null;
  return {
    id: ex.id,
    name: ex.name,
    muscle: ex.muscle,
    equipment: ex.equipment || [],
    level: ex.level,
    tags: ex.tags || [],
    unilateral: Boolean(ex.unilateral),
    supportsWeighted: Boolean(ex.supportsWeighted),
    fitsKit: kit ? exerciseAvailable(ex.id, kit) : null,
    has3d: has3d(ex.id),
  };
}

export function exerciseDetail(exerciseId) {
  const ex = EXERCISE_BY_ID[exerciseId];
  if (!ex) return null;
  ensureText();
  const text = exerciseText(exerciseId) || {};
  let teaching = null;
  try {
    const t = teachingFor(exerciseId);
    if (t) {
      teaching = {
        setup: t.setup,
        execution: t.execution || [],
        breathing: t.breathing,
        safety: t.safety,
        mistakes: t.mistakes || [],
        easier: (t.regressions || []).map((r) => ({ id: r.id, name: r.name })),
        harder: (t.progressions || []).map((r) => ({ id: r.id, name: r.name })),
        variations: (t.equipmentVariations || []).map((v) => ({ id: v.id, name: v.name, equipment: v.equipment || null })),
      };
    }
  } catch {
    teaching = null;
  }
  let classification = null;
  try {
    classification = classifyExercise(ex) || null;
  } catch {
    classification = null;
  }
  return {
    ...exerciseSummary(ex),
    cues: Array.isArray(text.cues) && text.cues.length ? text.cues : ex.cues || [],
    instructions: Array.isArray(text.instructions) ? text.instructions : [],
    commonMistakes: Array.isArray(text.mistakes) ? text.mistakes : [],
    substitutions: (ex.substitution || []).filter((id) => EXERCISE_BY_ID[id]),
    aliases: ex.aliases || [],
    progression: ex.progression || null,
    hasRom: Boolean(ex.rom),
    classification,
    teaching,
    threeD: has3d(ex.id) ? { available: true, talktofitId: threeDIdFor(ex.id) } : { available: false },
  };
}

export function listExerciseLibrary(params = {}) {
  const kit = Array.isArray(params.availableEquipment) && params.availableEquipment.length ? params.availableEquipment : null;
  const raw = searchLibrary({
    q: params.query || '',
    muscle: params.muscle || '',
    equipment: params.equipment || '',
    level: params.level || '',
    tag: params.tag || '',
    availableEquipment: params.availableOnly ? kit : null,
  });
  return raw.filter((ex) => !isDeprecated(ex));
}

export function allProgrammes() {
  return PROGRAMS;
}

export { EXERCISE_BY_ID, PROGRAMS, PROGRAM_BY_ID, EXERCISES, exerciseAvailable };
