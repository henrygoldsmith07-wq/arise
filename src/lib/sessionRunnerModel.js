// Deterministic state/payload logic for SessionRunner.
// React owns rendering and side effects; this module owns the pure transitions
// that are easiest to regression-test and most dangerous to duplicate inline.

import { EXERCISE_BY_ID, isLoadedKitLift } from "./data.js";
import { supersetPartner } from "./superset.js";
import { lastExerciseSets } from "./store.js";
import {
  applySwapToBlocks,
  attachPrescription,
  attributePrescribedSets,
  buildPrescriptionSnapshot,
  carryPrescription,
  e1rm,
  epleyToLoad,
  equipmentForExercise,
  freezePrescriptionBlock,
  removeSetAt,
  snapLoad,
  userAddedSet,
} from "./progression.js";
import { nearestAchievableLoad } from "./plates.js";
import { runnerRecommendationForBlock } from "./runnerRecommendations.js";
import { NOTE_PROMPTS } from "./sessionNotes.js";
import { fmtWeight, weightInputValue } from "./units.ts";
import { localDateISO } from "./dateOnly.js";
import { setupField } from "./setupNotes.js";

export function parseRunnerNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

// NOTE — deliberately NOT sessionRunnerModel/engine's rirFromRpe. This is the
// RUNNER layer: the result fills a text field, so it is a STRING (callers call
// .trim() on it) and is rounded to the nearest half step, which is what the RIR
// suggestion picker offers. The engine's copy returns a NUMBER with a null
// sentinel because progressionPolicies compares it numerically. Merging the two
// would break one of them; see progression.js for its half.
export function rirFromRpe(rpe) {
  const text = String(rpe ?? "").trim();
  if (text === "") return "";
  const number = Number(text);
  if (!Number.isFinite(number)) return "";
  return String(Math.max(0, Math.min(10, Math.round((10 - number) * 2) / 2)));
}

export function rpeFromRir(rir) {
  const text = String(rir ?? "").trim();
  if (text === "") return "";
  const number = Number(text);
  if (!Number.isFinite(number)) return "";
  return String(Math.max(0, Math.min(10, Math.round((10 - number) * 2) / 2)));
}

export function stepRir(rir, delta) {
  const number = Number(rir);
  if (!Number.isFinite(number)) return rir;
  return String(
    Math.max(0, Math.min(10, Math.round((number + delta) * 2) / 2)),
  );
}

export function formatRest(seconds) {
  // Rest labels are read aloud and shown in the runner; a malformed preset or
  // imported plan must not produce "NaNs" or "-1:-5".
  const n = Number(seconds);
  if (!Number.isFinite(n) || n <= 0) return "0s";
  const total = Math.ceil(n);
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return minutes
    ? `${minutes}:${String(remainder).padStart(2, "0")}`
    : `${remainder}s`;
}

export function firstRep(reps) {
  const match = String(reps).match(/\d+/);
  return match ? match[0] : "";
}

export function newRunnerSet(reps, unilateral, previous = null) {
  return {
    reps: previous?.reps != null ? String(previous.reps) : firstRep(reps),
    weightKg: previous?.weightKg != null ? String(previous.weightKg) : "",
    rpe: "",
    side: unilateral ? previous?.side || "L" : "",
    rom: previous?.rom || "",
    assistedKg: previous?.assistedKg || "",
    tempo: "",
    completed: false,
  };
}

export function normaliseRunnerBlock(
  block,
  history,
  draftBlock,
  planIndex = 0,
) {
  const source = draftBlock || block;
  const unilateral =
    !!source.unilateral || !!EXERCISE_BY_ID[source.exerciseId]?.unilateral;
  const previous = draftBlock
    ? null
    : lastExerciseSets(history, source.exerciseId);
  const count = Math.max(1, Number(source.sets) || source.sets?.length || 1);
  const sets = Array.isArray(source.sets)
    ? source.sets.map((set) => ({
        ...newRunnerSet(source.reps, unilateral),
        ...set,
        completed: !!set.completed,
      }))
    : Array.from({ length: count }, (_, index) =>
        newRunnerSet(
          source.reps,
          unilateral,
          previous?.sets?.[index] || previous?.sets?.[previous.sets.length - 1],
        ),
      );

  return freezePrescriptionBlock({
    exerciseId: source.exerciseId,
    reps: source.reps || "",
    sets,
    restSec: Number(source.restSec) || 0,
    unilateral,
    warmups: source.warmups || [],
    loadHint: source.loadHint || "",
    why: source.why || "",
    substitutionFrom: source.substitutionFrom || "",
    substitutionReason: source.substitutionReason || "",
    planIndex: Number.isInteger(source.planIndex)
      ? source.planIndex
      : planIndex,
    governedSlots: Array.isArray(source.governedSlots)
      ? source.governedSlots
      : null,
    removedSlots: Array.isArray(source.removedSlots)
      ? source.removedSlots
      : null,
    prescriptionOverridden: source.prescriptionOverridden === true,
    // Superset pairing (programme editor): kept so Gym Mode can alternate.
    ...(typeof source.supersetWith === "string" && source.supersetWith
      ? { supersetWith: source.supersetWith }
      : {}),
    // A rest set in the programme editor is used to the second (no snapping).
    ...(source.userEdited === true || source.restExact === true
      ? { restExact: true }
      : {}),
    prescription: source.prescription || null,
    prescriptionHistory: Array.isArray(source.prescriptionHistory)
      ? source.prescriptionHistory
      : null,
  });
}

export function clearTargetParts(recommendation, block, unit = "kg") {
  const reps =
    recommendation?.reps != null && String(recommendation.reps).trim() !== ""
      ? recommendation.reps
      : firstRep(block.reps) || null;
  if (recommendation?.assistKg != null)
    return {
      text: `${reps ?? "—"} reps @ ${fmtWeight(recommendation.assistKg, unit)} assist`,
    };
  let load = null;
  if (recommendation?.load != null && Number(recommendation.load) > 0)
    load = fmtWeight(recommendation.load, unit);
  else if (block.loadHint && /\d/.test(String(block.loadHint)))
    load = block.loadHint;
  const text = [load, reps ? `× ${reps}` : null].filter(Boolean).join(" ");
  return { text: text || "working set" };
}

export function previousPerformanceSummary(previous, unit = "kg") {
  if (!previous?.sets?.length) return null;
  const performed = previous.sets.filter(
    (set) => set && !set.skipped && !set.failed && set.completed !== false,
  );
  if (!performed.length) return null;
  const firstWeight =
    performed.find(
      (set) => set.weightKg != null && String(set.weightKg).trim() !== "",
    )?.weightKg || null;
  const detail = performed
    .map(
      (set) =>
        `${set.reps}${set.side ? ` ${set.side}` : ""}${set.assistedKg ? ` (-${weightInputValue(set.assistedKg, unit)} ${unit})` : ""}`,
    )
    .join(", ");
  const totalReps = performed.reduce(
    (total, set) => total + parseRunnerNumber(set.reps),
    0,
  );
  const bestKg = performed.reduce(
    (best, set) => Math.max(best, parseRunnerNumber(set.weightKg)),
    0,
  );
  const maxReps = performed.reduce(
    (best, set) => Math.max(best, parseRunnerNumber(set.reps)),
    0,
  );
  return {
    summary: firstWeight
      ? `${fmtWeight(firstWeight, unit)} × ${detail}`
      : detail,
    totalReps,
    bestKg,
    maxReps,
    dateISO: previous.dateISO,
  };
}

export function transitionChip(recommendation, previousSummary, unit = "kg") {
  if (!recommendation || !previousSummary) return null;
  const recommendedLoad =
    Number(recommendation.load) > 0 ? Number(recommendation.load) : null;
  const recommendedReps =
    recommendation.reps != null && String(recommendation.reps).trim() !== ""
      ? parseRunnerNumber(recommendation.reps)
      : null;
  if (recommendedLoad != null && previousSummary.bestKg > 0) {
    if (recommendedLoad > previousSummary.bestKg)
      return `↑ ${fmtWeight(previousSummary.bestKg, unit)} → ${fmtWeight(recommendedLoad, unit)}`;
    if (recommendedLoad < previousSummary.bestKg)
      return `↓ ${fmtWeight(previousSummary.bestKg, unit)} → ${fmtWeight(recommendedLoad, unit)}`;
    return `holds ${fmtWeight(recommendedLoad, unit)}`;
  }
  if (recommendedReps != null && previousSummary.maxReps > 0) {
    if (recommendedReps > previousSummary.maxReps)
      return `↑ ${previousSummary.maxReps} → ${recommendedReps} reps`;
    if (recommendedReps < previousSummary.maxReps)
      return `↓ ${previousSummary.maxReps} → ${recommendedReps} reps`;
    return `holds ${recommendedReps} reps`;
  }
  return null;
}

// Working-set guide: the Alpha-Progression-style line every working set logs
// against — target (clearTargetParts), the plan's rep range, and the effort
// contract. The effort text is NOT a new prescription: it restates the engine's
// existing room rule (progression only moves when ~2 reps are left in reserve;
// the policy layer clamps loads when a set lands below that), in plain language.
export function workingSetGuide(block, recommendation) {
  const planned = String(block?.reps ?? "").trim();
  const rangeMatch = planned.match(/\d+\s*[–\-]\s*\d+/);
  const rangeText = rangeMatch ? rangeMatch[0].replace(/\s+/g, "") : null;
  const recRepsRaw = recommendation?.reps;
  const recReps =
    recRepsRaw != null && String(recRepsRaw).trim() !== ""
      ? String(recRepsRaw)
      : null;
  return {
    rangeText,
    recReps,
    effortText: "leave ~2 in the tank",
  };
}

export function hasUnfinishedSet(blocks, blockIndex, setIndex) {
  for (let index = blockIndex; index < blocks.length; index++) {
    const start = index === blockIndex ? setIndex + 1 : 0;
    if (
      blocks[index].sets
        .slice(start)
        .some((set) => !set.completed && !set.failed && !set.skipped)
    )
      return true;
  }
  return false;
}

export function patchRunnerSet(
  blocks,
  blockIndex,
  setIndex,
  patch,
  { prescriptionOverridden = false } = {},
) {
  if (!blocks[blockIndex]?.sets?.[setIndex]) return blocks;
  return blocks.map((block, index) =>
    index !== blockIndex
      ? block
      : {
          ...block,
          ...(prescriptionOverridden ? { prescriptionOverridden: true } : {}),
          sets: block.sets.map((set, innerIndex) =>
            innerIndex !== setIndex ? set : { ...set, ...patch },
          ),
        },
  );
}

export function isManualLoadOverride(value, recommendation) {
  const shownLoad =
    recommendation?.load != null && Number(recommendation.load) > 0
      ? Number(recommendation.load)
      : null;
  if (shownLoad == null) return false;
  const nextWeight = Number(String(value).match(/[\d.]+/)?.[0] ?? value) || 0;
  return Math.abs(nextWeight - shownLoad) > Math.max(0.5, shownLoad * 0.02);
}

export function carryForwardPlan(block, setIndex) {
  const set = block?.sets?.[setIndex];
  if (!set) return { nextIndex: -1, carry: {}, rirSuggestion: null };
  const nextIndex = block.sets.findIndex(
    (candidate, index) =>
      index > setIndex &&
      !candidate.completed &&
      !candidate.failed &&
      !candidate.skipped &&
      (String(candidate.reps).trim() === "" ||
        String(candidate.weightKg).trim() === ""),
  );
  if (nextIndex === -1) return { nextIndex, carry: {}, rirSuggestion: null };
  const next = block.sets[nextIndex];
  const carry = {};
  if (String(next.reps).trim() === "") carry.reps = set.reps;
  if (String(next.weightKg).trim() === "") carry.weightKg = set.weightKg;
  const rirSuggestion =
    rirFromRpe(next.rpe).trim() === "" &&
    !next.completed &&
    String(set.rpe ?? "").trim() !== ""
      ? rirFromRpe(set.rpe)
      : null;
  return { nextIndex, carry, rirSuggestion };
}

export function addUserSetToBlock(block, makeId) {
  const previous = block.sets[block.sets.length - 1] || null;
  return {
    ...block,
    sets: [
      ...block.sets,
      userAddedSet(newRunnerSet("", block.unilateral, previous), makeId),
    ],
  };
}

export function addBackoffSetToBlock(block, loadKg, makeId) {
  const withSet = addUserSetToBlock(block, makeId);
  const i = withSet.sets.length - 1;
  return {
    ...withSet,
    sets: withSet.sets.map((s, k) => (k === i ? { ...s, weightKg: String(loadKg) } : s)),
  };
}

/** Add a user set already tagged as a set type ('' regular, 'drop', 'failure'). */
export function addTypedSetToBlock(block, setType, makeId) {
  const withSet = addUserSetToBlock(block, makeId);
  const i = withSet.sets.length - 1;
  return {
    ...withSet,
    sets: withSet.sets.map((s, k) => (k === i ? { ...s, ...(setType ? { setType } : {}) } : s)),
  };
}

export function duplicateUnilateralSetInBlock(block, makeId) {
  if (!block?.unilateral) return block;
  const last = block.sets[block.sets.length - 1];
  if (!last) return block;
  return {
    ...block,
    sets: [
      ...block.sets,
      userAddedSet(
        {
          ...last,
          side: last.side === "L" ? "R" : "L",
          completed: false,
          failed: false,
          skipped: false,
        },
        makeId,
      ),
    ],
  };
}

export function removeRunnerSet(block, setIndex) {
  return removeSetAt(block, setIndex).block;
}

export function nextActionableBlockIndex(blocks, currentIndex) {
  if (!blocks.length) return currentIndex;
  // Supersets: an open partner always comes next, so a pair alternates
  // A1 → B1 → A2 → B2 instead of running A's sets back to back.
  const partner = supersetPartner(blocks, currentIndex);
  if (
    partner != null &&
    blocks[partner]?.sets.some(
      (set) => !set.completed && !set.failed && !set.skipped,
    )
  )
    return partner;
  for (let step = 1; step <= blocks.length; step++) {
    const next = (currentIndex + step) % blocks.length;
    if (
      blocks[next]?.sets.some(
        (set) => !set.completed && !set.failed && !set.skipped,
      )
    )
      return next;
  }
  return currentIndex;
}

export function captureVisiblePrescriptions({
  blocks = [],
  visibleIndexes = [],
  session,
  recommendations = new Map(),
  policy = "standard",
  shownAt,
  makeId,
} = {}) {
  const visible = new Set(visibleIndexes);
  let changed = false;
  const next = blocks.map((block, index) => {
    if (block?.prescription || !visible.has(index)) return block;
    const planIndex = Number.isInteger(block.planIndex)
      ? block.planIndex
      : index;
    const planned = session?.blocks?.[planIndex] || {};
    const snapshot = buildPrescriptionSnapshot({
      session,
      block: { ...planned, exerciseId: block.exerciseId, sets: block.sets },
      blockIndex: planIndex,
      recommendation: recommendations.get(block.exerciseId) || null,
      shownAt,
      policy,
    });
    if (!snapshot) return block;
    changed = true;
    return attachPrescription(
      attributePrescribedSets(block, snapshot.prescriptionId, makeId),
      snapshot,
    );
  });
  return changed ? next : blocks;
}

// e1RM-equivalent carry for swaps (pure, deterministic).
// Source of truth is the ORIGINAL movement's best known performance — first
// the sets already in this session's block (what the user was about to do),
// then their logged history for that exercise. The load is re-expressed at the
// planned reps via Epley and rounded to the REPLACEMENT's own achievable
// increments (its equipment class + the user's plate config), so a barbell 60kg
// becomes a plate-legal dumbbell/machine load, never an unbuildable number.
// Returns { loadKg: 0 } when there is nothing honest to carry: bodyweight
// replacements, bodyweight-only source work, or no known performance.
export function swapCarryPlan({
  target,
  option,
  history = [],
  plateConfig = null,
} = {}) {
  if (!target || !option?.id || option.id === target.exerciseId)
    return { loadKg: 0, fromE1rmKg: 0 };
  // Carry only onto kit-loaded lifts (barbell/dumbbell/machine/cable). The
  // catalogue's `supportsWeighted` marks weightable BODYWEIGHT moves and is
  // false for nearly every barbell/machine lift, so gating on it silently
  // dropped the carry for the swaps that need it most (squat → leg press).
  if (!isLoadedKitLift(option)) return { loadKg: 0, fromE1rmKg: 0 };
  const candidates = [];
  for (const set of target.sets || []) {
    const reps =
      Number(String(set?.reps ?? "").match(/\d+/)?.[0] ?? set?.reps) || 0;
    const weightKg = Number(set?.weightKg) || 0;
    if (reps > 0 && weightKg > 0) candidates.push(e1rm(weightKg, reps));
  }
  if (!candidates.length) {
    for (const set of lastExerciseSets(history, target.exerciseId)?.sets ||
      []) {
      const reps =
        Number(String(set?.reps ?? "").match(/\d+/)?.[0] ?? set?.reps) || 0;
      const weightKg = Number(set?.weightKg) || 0;
      if (reps > 0 && weightKg > 0) candidates.push(e1rm(weightKg, reps));
    }
  }
  const fromE1rmKg = candidates.length ? Math.max(...candidates) : 0;
  if (!(fromE1rmKg > 0)) return { loadKg: 0, fromE1rmKg: 0 };
  const reps = Number(String(target.reps ?? "").match(/\d+/)?.[0]) || 8;
  const equivalent = epleyToLoad(fromE1rmKg, reps);
  if (!(equivalent > 0)) return { loadKg: 0, fromE1rmKg };
  // Plate-legal for the replacement's own equipment; without a plate config,
  // fall back to the engine's generic increment grid.
  const rounded = plateConfig
    ? nearestAchievableLoad(equivalent, {
        equipment: equipmentForExercise(option.id),
        config: plateConfig,
      })?.loadKg
    : snapLoad(equivalent, null);
  return { loadKg: rounded > 0 ? rounded : 0, fromE1rmKg };
}

export function buildRunnerSwapTransition({
  blocks = [],
  index,
  option,
  session,
  history = [],
  dateISO,
  plateConfig = null,
  study = null,
  studyEnrollment = null,
  policy = "standard",
  nowISO,
  makeId,
} = {}) {
  const target = blocks[index];
  if (!target || !option?.id || option.id === target.exerciseId) {
    return { blocks, replacementIndex: null, changed: false };
  }
  const planIndex = Number.isInteger(target.planIndex)
    ? target.planIndex
    : index;
  const { recommendation } = runnerRecommendationForBlock({
    block: {
      exerciseId: option.id,
      reps: target.reps || session?.blocks?.[planIndex]?.reps,
    },
    history,
    dateISO: dateISO || session?.dateISO,
    plateConfig,
    study,
    studyEnrollment,
    policy,
  });
  // e1RM-equivalent carry: a swap must not throw away the work the session was
  // built around. When the replacement has no history of its own, its fresh
  // rows are seeded with the ORIGINAL movement's estimated 1RM expressed at the
  // planned reps — rounded to the REPLACEMENT's own achievable increments.
  // Rows with a real prior performance, and bodyweight replacements, stay as
  // the generic factory made them.
  const carry = swapCarryPlan({ target, option, history, plateConfig });
  const newSet =
    carry.loadKg > 0
      ? (reps, unilateral, previous) => {
          const base = newRunnerSet(reps, unilateral, previous);
          if (String(base.weightKg ?? "").trim() !== "") return base;
          return { ...base, weightKg: String(carry.loadKg) };
        }
      : newRunnerSet;
  const next = applySwapToBlocks({
    blocks,
    index,
    option,
    session,
    recommendation: recommendation || null,
    priorSets: lastExerciseSets(history, option.id)?.sets || [],
    planIndex,
    policy,
    nowISO,
    newSet,
    makeId,
  });
  const replacementIndex = next.findIndex(
    (block) =>
      block && block.exerciseId === option.id && block.substitutedAt === nowISO,
  );
  return {
    blocks: next,
    replacementIndex: replacementIndex === -1 ? null : replacementIndex,
    changed: next !== blocks,
  };
}

export function applyRecommendationToBlock(block, recommendation) {
  if (!block || !recommendation) return block;
  return {
    ...block,
    sets: block.sets.map((set) =>
      set.completed || set.failed || set.skipped
        ? set
        : {
            ...set,
            reps:
              recommendation.reps != null
                ? String(recommendation.reps)
                : set.reps,
            weightKg:
              recommendation.load != null && recommendation.load > 0
                ? String(recommendation.load)
                : set.weightKg,
            assistedKg:
              recommendation.assistKg != null
                ? String(recommendation.assistKg)
                : set.assistedKg,
          },
    ),
  };
}

export function applyAllRecommendations(blocks, recommendations) {
  const applied = [];
  const nextBlocks = blocks.map((block, index) => {
    if (
      block.sets.some(
        (set) =>
          set.completed ||
          set.failed ||
          set.skipped ||
          String(set.reps).trim() !== "",
      )
    )
      return block;
    const recommendation = recommendations.get(block.exerciseId);
    if (!recommendation) return block;
    const hasLoad = recommendation.load != null && recommendation.load > 0;
    const hasReps =
      recommendation.reps != null && String(recommendation.reps).trim() !== "";
    if (!hasLoad && !hasReps) return block;
    applied.push({ index, exerciseId: block.exerciseId });
    return applyRecommendationToBlock(block, recommendation);
  });
  return { blocks: nextBlocks, applied };
}

export function sessionSaveState(blocks) {
  const totalSets = blocks.reduce(
    (total, block) => total + block.sets.length,
    0,
  );
  const completedSets = blocks.reduce(
    (total, block) => total + block.sets.filter((set) => set.completed).length,
    0,
  );
  const failedSets = blocks.reduce(
    (total, block) =>
      total + block.sets.filter((set) => !set.completed && set.failed).length,
    0,
  );
  const skippedSets = blocks.reduce(
    (total, block) =>
      total +
      block.sets.filter((set) => !set.completed && !set.failed && set.skipped)
        .length,
    0,
  );
  const loggedSets = completedSets + failedSets + skippedSets;
  const canSave =
    blocks.length > 0 &&
    blocks.every(
      (block) =>
        block.sets.length > 0 &&
        block.sets.every((set) => String(set.reps).trim() !== ""),
    ) &&
    loggedSets > 0;
  const pendingSets = totalSets - loggedSets;
  if (canSave)
    return { totalSets, completedSets, pendingSets, canSave, blocker: null };
  const missingReps = blocks.reduce(
    (total, block) =>
      total + block.sets.filter((set) => String(set.reps).trim() === "").length,
    0,
  );
  let blocker;
  // Blocker copy names what is still missing. It is reachable whenever canSave
  // is false — including when some sets are already logged — so it only claims
  // nothing is logged when nothing actually is.
  if (missingReps)
    blocker = `Enter reps for ${missingReps} remaining set${missingReps === 1 ? "" : "s"}${loggedSets ? "" : " — nothing is logged yet"}.`;
  else if (pendingSets)
    blocker = `Tap Done for ${pendingSets} set${pendingSets === 1 ? "" : "s"} to log ${pendingSets === 1 ? "it" : "them"} — Save logs unfinished sets as skipped.`;
  else blocker = "Add at least one set to each exercise.";
  return { totalSets, completedSets, pendingSets, canSave, blocker };
}

// Set types (Hevy-style): a warm-up is logged but never a work set, a drop
// set is a work set at a cut load, a failure set went to failure (RPE 10).
export const SET_TYPES = ["", "warmup", "drop", "failure"];
export const SET_TYPE_LABEL = { "": "Normal", warmup: "Warm-up", drop: "Drop set", failure: "To failure" };
export const nextSetType = (t) => SET_TYPES[(SET_TYPES.indexOf(t || "") + 1) % SET_TYPES.length];

/** Gym name as stored: one line, at most 40 characters. */
export const cleanGym = (v) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);

/** Gyms you have tagged, most recently used first (case-blind de-dupe). */
export function knownGyms(history) {
  const seen = new Map();
  const list = Array.isArray(history) ? history : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const g = cleanGym(list[i]?.gym);
    if (g && !seen.has(g.toLowerCase())) seen.set(g.toLowerCase(), g);
  }
  return [...seen.values()];
}

function warmupField(block) {
  const warmupSets = (block?.sets || [])
    .filter((set) => set.setType === "warmup" && set.completed)
    .map((set) => ({ reps: String(set.reps).trim(), weightKg: String(set.weightKg).trim() }));
  return warmupSets.length ? { warmupSets } : {};
}

export function buildSessionHistoryPayload({
  session,
  blocks,
  availableEquipment = [],
  note = "",
  noteTags = [],
  gym = "",
  quality = null,
  startedAt,
  nowISO,
  performedDateISO = null,
  gymPrefs = null,
}) {
  // Logged warm-ups leave the work sets, so volume, fatigue, follow-through
  // and PR math never see them; they ride along as block.warmupSets.
  const allBlocks = blocks;
  blocks = blocks.map((block) =>
    block.sets.some((set) => set.setType === "warmup")
      ? { ...block, sets: block.sets.filter((set) => set.setType !== "warmup") }
      : block,
  );
  const labels = noteTags
    .map((id) => NOTE_PROMPTS.find((tag) => tag.id === id)?.label)
    .filter(Boolean);
  const finalNote = [labels.join(", "), String(note).trim()]
    .filter(Boolean)
    .join(" · ");
  // A recovered draft can carry a malformed timestamp. Without the finite
  // guard the round yields NaN, which then leaks into the save toast, CSV and
  // duration-based engine flags as "NaN min".
  const startMs = Date.parse(startedAt), endMs = Date.parse(nowISO);
  const durationMinutes = Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.max(1, Math.round((endMs - startMs) / 60000))
    : 1;
  const painDiscomfort = noteTags.includes("pain-discomfort");
  const actualDateISO =
    performedDateISO ||
    localDateISO(startedAt) ||
    localDateISO(nowISO) ||
    session.dateISO;
  const scheduledDateISO = session.scheduledDateISO || session.dateISO || null;
  const substitutions = blocks
    .filter((block) => block.substitutionFrom)
    .map((block) => ({
      from: block.substitutionFrom,
      to: block.exerciseId,
      reason: block.substitutionReason,
    }));

  return {
    id: session.id,
    dateISO: actualDateISO,
    ...(scheduledDateISO && scheduledDateISO !== actualDateISO
      ? { scheduledDateISO }
      : {}),
    programId: session.programId,
    programVersion: session.programVersion || null,
    templateVersion: session.templateVersion || null,
    week: session.week,
    day: session.day,
    title: session.title,
    mode: session.mode || "standard",
    targetMinutes: session.targetMinutes || null,
    originalDurationMin: session.originalDurationMin || null,
    // Time-budget adaptation (P2.5): why this session differs from the plan
    // — target minutes, what was set aside, the engine's own reason.
    timeAdaptation: session.timeAdaptation || null,
    rescheduledFrom: session.rescheduledFrom || null,
    durationMinutes,
    startedAt,
    finishedAt: nowISO,
    savedAt: nowISO,
    equipmentSnapshot: [...(availableEquipment || [])],
    substitutions: substitutions.length ? substitutions : undefined,
    exerciseOrder: blocks.map((block) => block.exerciseId),
    painDiscomfort,
    blocks: blocks.map((block, index) => ({
      exerciseId: block.exerciseId,
      exerciseOrder: index,
      ...(Number(block.restSec) > 0 ? { restSec: Number(block.restSec) } : {}),
      ...(block.substitutionFrom
        ? {
            substitutionFrom: block.substitutionFrom,
            substitutionReason: block.substitutionReason,
          }
        : {}),
      ...(Array.isArray(block.governedSlots) && block.governedSlots.length
        ? { governedSlots: block.governedSlots }
        : {}),
      ...(Array.isArray(block.removedSlots) && block.removedSlots.length
        ? { removedSlots: block.removedSlots }
        : {}),
      ...(block.prescriptionOverridden ? { prescriptionOverridden: true } : {}),
      ...setupField(gymPrefs, block.exerciseId),
      ...carryPrescription(block),
      ...warmupField(allBlocks[index]),
      equipment: EXERCISE_BY_ID[block.exerciseId]?.equipment || null,
      sets: block.sets.map((set) => {
        const completed = !!set.completed;
        const skipped = !completed && (!!set.skipped || String(set.reps).trim() !== "");
        const failed = !!set.failed;
        const out = {
          reps: String(set.reps).trim(),
          weightKg: String(set.weightKg).trim(),
          rpe: String(set.rpe).trim() || (set.setType === "failure" && completed ? "10" : ""),
          completed,
          skipped,
          failed,
        };
        if (set.setType === "drop" || set.setType === "failure") out.setType = set.setType;
        if (set.setId) out.setId = set.setId;
        if (completed && Number.isFinite(Number(set.doneAtMs)) && Number(set.doneAtMs) > 0)
          out.doneAtMs = Math.round(Number(set.doneAtMs));
        if (set.origin) out.origin = set.origin;
        if (Number.isInteger(set.plannedSlot))
          out.plannedSlot = set.plannedSlot;
        else if (set.origin === "user-added") out.plannedSlot = null;
        if (set.governingPrescriptionId)
          out.governingPrescriptionId = set.governingPrescriptionId;
        else if (set.origin === "user-added")
          out.governingPrescriptionId = null;
        if (painDiscomfort) out.pain = true;
        if (block.unilateral && set.side) out.side = set.side;
        if (set.rom && String(set.rom).trim()) out.rom = String(set.rom).trim();
        if (set.assistedKg && String(set.assistedKg).trim())
          out.assistedKg = String(set.assistedKg).trim();
        if (set.tempo && String(set.tempo).trim())
          out.tempo = String(set.tempo).trim();
        return out;
      }),
    })),
    skippedSetsCount: blocks.reduce(
      (total, block) =>
        total + block.sets.filter((set) => !set.completed).length,
      0,
    ),
    note: finalNote || undefined,
    noteTags: noteTags.length ? noteTags : undefined,
    gym: cleanGym(gym) || undefined,
    sessionDuration: durationMinutes,
    quality: quality || undefined,
  };
}

/**
 * Chip for the target row when the engine held the load because the next
 * stack step is a coarse jump (recommendNext().coarseJump). Returns null for
 * ordinary recommendations so no row gains clutter.
 */
export function coarseJumpChip(recommendation, fmt = (kg) => `${kg} kg`) {
  const cj = recommendation?.coarseJump;
  if (
    !cj ||
    !Number.isFinite(Number(recommendation.load)) ||
    !Number.isFinite(Number(cj.ceiling))
  )
    return null;
  const jump = fmt(cj.jumpKg);
  return {
    label: `Stay at ${fmt(recommendation.load)} — add reps up to ${cj.ceiling}`,
    detail: `Next stack step is +${jump} (${cj.jumpPct}%). Reps first, then step up.`,
  };
}
