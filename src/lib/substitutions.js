// substitutions.js — equipment/muscle/pattern/difficulty-aware substitution.
// Uses movement pattern + muscle + difficulty, plus history-driven performance.
// When history is supplied, prefers variants user has progressed on.

import { EXERCISES, EXERCISE_BY_ID, exerciseFitsEquipment } from "./data.js";
import { isDeprecated } from "./exerciseTaxonomy.js";
// Derived pattern fallbacks: the curated PATTERN map stays authoritative for
// the exercises it names; the taxonomy fills every remaining exercise so the
// pattern term of the score never silently reads 0 for an unmapped row.
import { patternFor } from "./exerciseTaxonomy.js";

const PATTERN = {
  "push-up": "horizontal-push", "bench-press-barbell": "horizontal-push", "bench-press-dumbbell": "horizontal-push", "chest-press-machine": "horizontal-push", "incline-push-up": "horizontal-push", "incline-dumbbell-press": "horizontal-push",
  "pull-up": "vertical-pull", "lat-pulldown": "vertical-pull", "cable-row": "horizontal-pull", "band-row": "horizontal-pull", "dumbbell-row": "horizontal-pull",
  "bodyweight-squat": "squat", "goblet-squat": "squat", "barbell-squat": "squat", "split-squat": "squat", "bulgarian-split-squat": "squat", "lunge": "lunge",
  "romanian-deadlift": "hinge", "hip-thrust": "hip-extension", "glute-bridge": "hip-extension", "kettlebell-swing": "hinge",
  "overhead-press-dumbbell": "vertical-push", "pike-push-up": "vertical-push", "lateral-raise": "isolation-shoulder", "band-lateral-raise": "isolation-shoulder",
  "bicep-curl": "isolation-arm", "band-curl": "isolation-arm", "tricep-dip-bench": "isolation-arm", "face-pull": "isolation-shoulder",
  "plank": "core-isometric", "dead-bug": "core-control", "hanging-knee-raise": "core-flexion", "leg-raise": "core-flexion", "farmer-carry": "carry",
  "run-easy": "cardio", "brisk-walk": "cardio", "cycle": "cardio", "jump-rope": "cardio", "burpee": "conditioning",
};
const DIFF = { Beginner: 1, Intermediate: 2, Advanced: 3 };

// Public read-only access to the movement-pattern map (e.g. for longitudinal
// segmentation). Returns null for unknown exercises.
export function movementPatternFor(exerciseId){
  return patternFor(exerciseId);
}

// Exported so the real-world validation layer can audit pattern preservation
// without duplicating the mapping. Read-only consumers; keep keys in sync.
export const MOVEMENT_PATTERNS = PATTERN;

function patternScore(a, b){
  if(!a || !b) return 0;
  // Exact pattern preservation is the strongest movement-specific signal.
  // Previously exact matches received 0 while only "near" patterns received
  // a bonus, which could make a less faithful swap outrank an equivalent one.
  if(a === b) return 2.5;
  const near = new Set(["squat|lunge","horizontal-push|vertical-push","horizontal-pull|vertical-pull","hinge|hip-extension","core-isometric|core-control"]);
  const key = [a,b].sort().join("|");
  if(near.has(key)) return 1.5;
  return 0;
}

// Blocks the athlete actually did something in. A block whose sets were all
// skipped, failed or left unfinished is not training history: it must not earn
// the "you have logged it before" reason or the history score boost. Legacy
// blocks with no set detail at all still count.
function performedHistoryCounts(history){
  const counts = {};
  for(const h of history || []) for(const b of h.blocks || []){
    const sets = b?.sets;
    if(Array.isArray(sets) && !sets.some(s => s && !s.skipped && !s.failed && s.completed !== false)) continue;
    counts[b.exerciseId] = (counts[b.exerciseId] || 0) + 1;
  }
  return counts;
}

export function scoreSubstitution(target, candidate, opts={}){
  let s=0;
  if(target.muscle===candidate.muscle) s+=3;
  const overlap = target.equipment.filter(e=> candidate.equipment.includes(e)).length;
  s += overlap * 0.6;
  // Use the complete taxonomy, not only the small curated map. Curated
  // overrides still win inside patternFor(), while derived rules cover the
  // rest of the exercise library.
  s += patternScore(patternFor(target.id), patternFor(candidate.id));
  const d = Math.abs((DIFF[target.level]||2) - (DIFF[candidate.level]||2)); if(d===0) s+=1; else if(d===1) s+=0.3;
  // unilateral match
  const tUni = !!(target.unilateral || isUnilateral(target.id));
  const cUni = !!(candidate.unilateral || isUnilateral(candidate.id));
  if(tUni === cUni) s+=0.5;
  // prefer candidates user has performed well on
  if(opts.historyCounts && opts.historyCounts[candidate.id]) s += Math.min(1, opts.historyCounts[candidate.id]/5);
  if(opts.declared) s += 2;
  // user preference
  if(opts.preferred && opts.preferred.has(candidate.id)) s += 1.2;
  if(opts.disliked && opts.disliked.has(candidate.id)) s -= 5;
  // loadability: can we progress this candidate with available plates?
  if(opts.loadability && opts.loadability[candidate.id] != null) {
    s += opts.loadability[candidate.id] ? 0.6 : -0.8;
  }
  // session duration bias: short sessions prefer efficient compounds
  if(opts.shortSession) {
    const compound = ['Chest','Back','Legs','Glutes','Shoulders'].includes(candidate.muscle) && candidate.equipment.length <= 2;
    s += compound ? 0.4 : -0.2;
  }
  // achievable progression: candidates with known personalised rate slightly preferred
  if(opts.progressionAchievable && opts.progressionAchievable[candidate.id]) s += 0.3;
  if(target.id===candidate.id) s-=10;
  return s;
}

export function rankedSubstitutions(targetId, availableEquipment=null, limit=4, history=null){
  // Backwards-compatible: 2nd arg may be options object, history may be object with preferences
  let opts = {};
  if(availableEquipment && typeof availableEquipment === 'object' && !Array.isArray(availableEquipment) && !(availableEquipment instanceof Set)){
    opts = availableEquipment;
    availableEquipment = opts.availableEquipment ?? opts.equipment ?? null;
    history = opts.history ?? history;
    limit = opts.limit ?? limit;
  } else if(history && typeof history === 'object' && !Array.isArray(history) && history.preferredExerciseIds){
    opts = { preferredExerciseIds: history.preferredExerciseIds, dislikedExerciseIds: history.dislikedExerciseIds, plateConfig: history.plateConfig, targetMinutes: history.targetMinutes, history: history.history };
    history = opts.history;
  }
  const target = EXERCISE_BY_ID[targetId]; if(!target) return [];
  const has = availableEquipment ? new Set(availableEquipment) : null;
  // Deprecated rows resolve for historical data but never surface as swaps.
  let pool = EXERCISES.filter(e=> e.id!==targetId && !isDeprecated(e));
  if(has) pool = pool.filter(e=> exerciseFitsEquipment(e, has));
  let historyCounts=null;
  if(history){
    const histArray = Array.isArray(history) ? history : (history.history || []);
    historyCounts = performedHistoryCounts(histArray);
  }
  // preference
  const preferred = opts.preferredExerciseIds ? new Set(opts.preferredExerciseIds) : (opts.preferred ? opts.preferred : null);
  const disliked = opts.dislikedExerciseIds ? new Set(opts.dislikedExerciseIds) : (opts.disliked ? opts.disliked : null);
  // loadability heuristic: if plateConfig supplied, check if progression load would be achievable
  const loadability = {};
  if(opts.plateConfig && has) {
    for(const ex of pool){
      const equip = (ex.equipment||[]).join(' ');
      if(equip.includes('dumbbell') || equip.includes('barbell') || equip.includes('machine') || equip.includes('cable')){
        loadability[ex.id] = true;
      }
    }
  }
  const shortSession = opts.targetMinutes != null && Number(opts.targetMinutes) < 20;
  const progressionAchievable = historyCounts ? Object.fromEntries(Object.keys(historyCounts).map(id=> [id, true])) : null;

  const ranked = pool
    .filter(candidate=> !(disliked && disliked.has(candidate.id)))
    .map(c=> ({ ex: c, score: scoreSubstitution(target, c, { historyCounts, preferred, disliked, loadability, shortSession, progressionAchievable }) }))
    .sort((a,b)=> b.score - a.score).map(r=> r.ex);
  const declaredRaw = (target.substitution||[]).filter(id => EXERCISE_BY_ID[id] && !isDeprecated(EXERCISE_BY_ID[id])).map(id=> EXERCISE_BY_ID[id])
    .filter(c=> !has || exerciseFitsEquipment(c, has))
    .filter(c=> !(disliked && disliked.has(c.id)));
  // Prefer declared that matches user preference
  const declared = declaredRaw.sort((a,b)=>{
    const aPref = preferred && preferred.has(a.id) ? 1 : 0;
    const bPref = preferred && preferred.has(b.id) ? 1 : 0;
    return bPref - aPref;
  });
  const merged = [...declared];
  for(const ex of ranked) if(!merged.some(m=> m.id===ex.id)) merged.push(ex);
  // Preferred movements float to the top of the final list (stable), so a liked
  // exercise is surfaced even when a non-preferred declared alternative exists.
  // Float BEFORE limiting: slicing first would drop liked movements entirely
  // whenever the exercise pool grows.
  const ordered = preferred
    ? [...merged.filter(ex=> preferred.has(ex.id)), ...merged.filter(ex=> !preferred.has(ex.id))]
    : merged;
  // Chain validation: ensure result does not require missing equipment after substitution
  const validated = ordered.filter(ex=> !has || exerciseFitsEquipment(ex, has));
  return validated.slice(0, limit);
}

// UI-ready alternatives. Keep rankedSubstitutions' small exercise-only return
// shape for existing callers, while exposing the evidence behind each choice
// to the in-session swap control.
export function substitutionOptions(targetId, { availableEquipment = null, history = null, limit = 4, preferredExerciseIds = [], dislikedExerciseIds = [], plateConfig = null, targetMinutes = null } = {}){
  const target = EXERCISE_BY_ID[targetId]; if(!target) return [];
  const has = availableEquipment ? new Set(availableEquipment) : null;
  // Never offer deprecated rows (declared edges included).
  const declaredAlive = ids => (ids||[]).filter(id => EXERCISE_BY_ID[id] && !isDeprecated(EXERCISE_BY_ID[id]));
  const fits = ex => !has || exerciseFitsEquipment(ex, has);
  const historyCounts = performedHistoryCounts(history);
  const declared = new Set((target.substitution||[]).filter(id => EXERCISE_BY_ID[id] && !isDeprecated(EXERCISE_BY_ID[id])));
  const preferred = new Set(preferredExerciseIds || []);
  const disliked = new Set(dislikedExerciseIds || []);
  const shortSession = targetMinutes != null && Number(targetMinutes) < 20;
  return EXERCISES
    .filter(ex=> ex.id!==targetId && fits(ex) && !disliked.has(ex.id))
    .map(ex=> {
      const score = scoreSubstitution(target, ex, { historyCounts, declared: declared.has(ex.id), preferred, disliked, shortSession });
      const reasons = [];
      if(ex.muscle===target.muscle) reasons.push(`same ${target.muscle.toLowerCase()} focus`);
      const targetPattern = patternFor(target.id);
      const candidatePattern = patternFor(ex.id);
      if(targetPattern && targetPattern===candidatePattern) reasons.push('same movement pattern');
      if(has) reasons.push('fits your available kit');
      if(historyCounts[ex.id]) reasons.push('you have logged it before');
      if(declared.has(ex.id)) reasons.push('listed programme alternative');
      if(preferred.has(ex.id)) reasons.push('preferred movement');
      if(shortSession && ['Chest','Back','Legs'].includes(ex.muscle)) reasons.push('efficient for short session');
      return {
        ...ex,
        score: Math.round(score*10)/10,
        reason: reasons.slice(0,2).join(' · ') || 'closest movement match',
        equipmentFit: !has || fits(ex),
      };
    })
    .sort((a,b)=> b.score-a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// Validate a full substitution chain: every target with missing kit must resolve to an available exercise.
export function validateSubstitutionChain(sessions, availableEquipment){
  const has = new Set([...(availableEquipment||[]), 'bodyweight']);
  const fits = exId => {
    const ex = EXERCISE_BY_ID[exId];
    if(!ex) return false;
    return exerciseFitsEquipment(ex, has);
  };
  const issues = [];
  for(const session of sessions||[]){
    for(const block of session.blocks||[]){
      if(!fits(block.exerciseId)){
        const alternatives = rankedSubstitutions(block.exerciseId, availableEquipment, 3, []);
        const resolvable = alternatives.some(ex=> fits(ex.id));
        if(!resolvable) issues.push({ sessionId: session.id, exerciseId: block.exerciseId, reason: 'No available substitution chain leads to kit-compatible exercise' });
      }
    }
  }
  return { valid: issues.length===0, issues };
}

// Convenience: substitution based on historical user performance (prefers high-volume variants)
export function substitutionByPerformance(targetId, history, availableEquipment=null){
  return rankedSubstitutions(targetId, availableEquipment, 4, history);
}

function isUnilateral(id){ return /lunge|split|single|unilateral|bulgarian/i.test(id || ""); }
