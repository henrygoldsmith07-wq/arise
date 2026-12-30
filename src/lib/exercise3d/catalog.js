// Arise exercise id → TalktoFit 3D clip id, and the small slice of the
// TalktoFit catalog (muscle names/shares, common mistakes) the player UI shows.
//
// map.json is curated: every key is an Arise exercise id and every value is a
// TalktoFit catalog id. tests/exercise-3d.test.js checks both sides against the
// real exercise library and the pinned catalog snapshot.

import map from './map.json' with { type: 'json' };
import { DATA_BASE } from './config.js';

const BY_EXERCISE = new Map(Object.entries(map));

/** TalktoFit clip id for an Arise exercise, or null when no 3D demo exists. */
export function threeDId(exerciseId) {
  return BY_EXERCISE.get(exerciseId) || null;
}

export function has3d(exerciseId) {
  return BY_EXERCISE.has(exerciseId);
}

export function mappedExerciseIds() {
  return [...BY_EXERCISE.keys()];
}

export function mappedClipIds() {
  return [...new Set(BY_EXERCISE.values())];
}

let catalogPromise = null;

/** The pinned TalktoFit catalog as a Map id → entry. One fetch per page load. */
export function loadCatalog(base = DATA_BASE) {
  if (!catalogPromise) {
    catalogPromise = fetch(`${base}/catalog.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`3D catalog request failed (${res.status})`);
        return res.json();
      })
      .then((list) => new Map((Array.isArray(list) ? list : []).map((entry) => [entry.id, entry])))
      .catch((error) => {
        catalogPromise = null;
        throw error;
      });
  }
  return catalogPromise;
}

/** What the Exercise3D panel needs for one Arise exercise, or null. */
export async function threeDMeta(exerciseId, base = DATA_BASE) {
  const id = threeDId(exerciseId);
  if (!id) return null;
  const catalog = await loadCatalog(base);
  const entry = catalog.get(id);
  if (!entry) return null;
  return {
    id,
    name: entry.name || exerciseId,
    muscles: (entry.muscles || []).map((m) => ({ name: m.name, share: Number(m.share) || 0 })),
    mistakes: (entry.mistakes || []).map((m) => ({ id: m.id, region: m.region, label: m.label || m.id })),
    frames: entry.frames || 0,
    fps: entry.fps || 30,
  };
}
