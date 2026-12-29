// exerciseDiscovery.js — pure helpers behind "Find by muscle" (warm-up /
// exercises / stretch tabs), the "Your week" strip and the dumbbell starter
// suggestions. No React, no storage: plain data in, new values out.

import { EXERCISES, exerciseFitsEquipment } from './data.js';

const LB_PER_KG = 2.2046226218;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LEVEL_RANK = { Beginner: 0, Intermediate: 1, Advanced: 2 };

// Dynamic drills that belong at the start of a session, each tagged with the
// muscles it prepares. 'all' means it belongs in every warm-up. Curated by
// hand from the Arise library — ids are checked by tests/exercise-discovery.
export const WARMUP_DRILLS = [
  { id: 'jumping-jack', muscles: 'all' },
  { id: 'inchworm', muscles: 'all' },
  { id: 'seal-jack', muscles: ['Chest', 'Shoulders'] },
  { id: 'plank-shoulder-tap', muscles: ['Core', 'Shoulders', 'Full body'] },
  { id: 'bear-crawl', muscles: ['Core', 'Full body', 'Back'] },
  { id: 'mountain-climbers', muscles: ['Core', 'Full body', 'Cardio'] },
  { id: 'plank-jack', muscles: ['Core', 'Full body'] },
  { id: 'high-knees', muscles: ['Legs', 'Cardio', 'Full body'] },
  { id: 'lateral-shuffle', muscles: ['Legs', 'Cardio', 'Full body'] },
  { id: 'skater-hop', muscles: ['Legs', 'Glutes'] },
  { id: 'band-pull-apart', muscles: ['Back', 'Shoulders'] },
  { id: 'crab-walk', muscles: ['Arms', 'Full body'] },
];

const WARMUP_IDS = new Set(WARMUP_DRILLS.map((d) => d.id));

// Cool-downs that suit any muscle when the library has no stretch tagged for it.
export const GENERAL_STRETCHES = ['cat-cow-stretch', 'worlds-greatest-stretch', 'seated-forward-fold-stretch'];

/** 'warmup' | 'stretch' | 'exercise' — what role an exercise plays in a session. */
export function discoveryKind(exercise) {
  if (!exercise) return 'exercise';
  if (WARMUP_IDS.has(exercise.id)) return 'warmup';
  if (exercise.isStretch) return 'stretch';
  return 'exercise';
}

function compareExercises(a, b) {
  const ca = (a.tags || []).includes('compound') ? 0 : 1;
  const cb = (b.tags || []).includes('compound') ? 0 : 1;
  if (ca !== cb) return ca - cb;
  const la = LEVEL_RANK[a.level] ?? 3;
  const lb = LEVEL_RANK[b.level] ?? 3;
  if (la !== lb) return la - lb;
  return String(a.name).localeCompare(String(b.name));
}

/**
 * Everything the "Find by muscle" tabs show for one muscle:
 * warm-up drills that prepare it, exercises that train it and stretches that
 * cool it down. `equipment` (when given) filters to exercises the kit can do.
 */
export function discoveryForMuscle(muscle, { exercises = EXERCISES, equipment = null } = {}) {
  const byId = new Map(exercises.map((ex) => [ex.id, ex]));
  const fits = (ex) => !equipment || !equipment.length || exerciseFitsEquipment(ex, equipment);
  const warmup = WARMUP_DRILLS
    .filter((drill) => drill.muscles === 'all' || drill.muscles.includes(muscle))
    .map((drill) => byId.get(drill.id))
    .filter((ex) => ex && fits(ex));
  const own = exercises.filter((ex) => ex.muscle === muscle && discoveryKind(ex) === 'stretch');
  const stretches = own.length ? own : GENERAL_STRETCHES.map((id) => byId.get(id)).filter(Boolean);
  const pool = exercises.filter((ex) => ex.muscle === muscle && discoveryKind(ex) === 'exercise');
  return {
    muscle,
    warmup,
    exercises: [...pool].sort(compareExercises).filter(fits),
    stretch: [...stretches].sort((a, b) => String(a.name).localeCompare(String(b.name))).filter(fits),
    stretchIsGeneral: own.length === 0,
  };
}

// ── Dumbbell starter weights ────────────────────────────────────────────────
// Rough per-hand fractions of body weight for a working set of 8–12 reps.
// They are a starting guess for the first session, nothing more: the honest
// signal is the set you actually do.
export const DUMBBELL_EXPERIENCE = [
  { id: 'new', label: 'New to lifting', ratios: [0.04, 0.07, 0.12] },
  { id: 'some', label: 'A few months in', ratios: [0.06, 0.1, 0.17] },
  { id: 'experienced', label: 'A year or more', ratios: [0.08, 0.14, 0.24] },
];

export const DUMBBELL_LEVELS = ['light', 'medium', 'heavy'];

export const DUMBBELL_USES = {
  light: 'Lateral raises, curls, overhead presses',
  medium: 'Rows, bench press, lunges',
  heavy: 'Goblet squats, Romanian deadlifts, split squats',
};

export function experienceFromLevel(level) {
  if (level === 'Advanced') return 'experienced';
  if (level === 'Intermediate') return 'some';
  return 'new';
}

function roundForUnit(kg, units) {
  if (units === 'lb') {
    const lb = Math.max(5, Math.round((kg * LB_PER_KG) / 5) * 5);
    return lb / LB_PER_KG;
  }
  return Math.max(1, Math.round(kg));
}

function snapToRack(raw, rack) {
  let best = rack[0];
  let bestDiff = Math.abs(rack[0] - raw);
  for (const weight of rack) {
    const diff = Math.abs(weight - raw);
    if (diff < bestDiff) {
      best = weight;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Starting dumbbell weights (per hand) from body weight and experience.
 * When `rackKg` (the dumbbells the user actually owns) is given, each guess
 * snaps to a real weight on that rack and the three stay distinct.
 * Returns kg values plus how they were chosen, or null for an unusable body weight.
 */
export function starterDumbbellWeights({ bodyKg, experience = 'new', units = 'kg', rackKg = null } = {}) {
  const kg = Number(bodyKg);
  if (!Number.isFinite(kg) || kg < 30 || kg > 300) return null;
  const exp = DUMBBELL_EXPERIENCE.find((row) => row.id === experience) || DUMBBELL_EXPERIENCE[0];
  const rack = Array.isArray(rackKg)
    ? rackKg.map(Number).filter((w) => Number.isFinite(w) && w > 0).sort((a, b) => a - b)
    : [];
  const out = {};
  let previous = 0;
  for (let i = 0; i < DUMBBELL_LEVELS.length; i++) {
    const raw = kg * exp.ratios[i];
    let value;
    if (rack.length) {
      const heavier = rack.filter((w) => w > previous);
      value = heavier.length ? snapToRack(raw, heavier) : previous;
    } else {
      value = roundForUnit(raw, units);
      if (value <= previous) value = units === 'lb' ? previous + 5 / LB_PER_KG : previous + 1;
    }
    out[DUMBBELL_LEVELS[i]] = Math.round(value * 100) / 100;
    previous = value;
  }
  return { ...out, basis: rack.length ? 'rack' : 'rounded', experience: exp.id, bodyKg: kg, units };
}

// ── Week view ───────────────────────────────────────────────────────────────

function parseDateOnly(dateISO) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateISO || ''));
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

function toDateOnly(date) {
  return date.toISOString().slice(0, 10);
}

export function addDaysISO(dateISO, days) {
  const date = parseDateOnly(dateISO);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return toDateOnly(date);
}

/** Monday of the week containing dateISO (UTC date arithmetic, no timezone drift). */
export function weekStartISO(dateISO) {
  const date = parseDateOnly(dateISO);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return toDateOnly(date);
}

/**
 * Monday-to-Sunday plan for the week containing `todayISO`, merged with the
 * active schedule and logged history. Each day: { dateISO, weekday,
 * dayOfMonth, isToday, status, session } where status is 'done' | 'missed' |
 * 'today' | 'planned' | 'rest' and session carries title, exercises, set
 * count and the top muscle focus.
 */
export function weekPlan(activeSchedule, history = [], todayISO, exercises = EXERCISES) {
  const start = weekStartISO(todayISO);
  if (!start) return [];
  const byId = new Map(exercises.map((ex) => [ex.id, ex]));
  const sessions = new Map();
  for (const session of activeSchedule?.sessions || []) {
    if (session && session.dateISO) sessions.set(String(session.dateISO).slice(0, 10), session);
  }
  const doneIds = new Set((history || []).filter((h) => h && !h.deletedAt).map((h) => h.id));
  const days = [];
  for (let i = 0; i < 7; i++) {
    const dateISO = addDaysISO(start, i);
    const session = sessions.get(dateISO) || null;
    let status = 'rest';
    let detail = null;
    if (session) {
      const blocks = Array.isArray(session.blocks) ? session.blocks : [];
      const focusCounts = new Map();
      let setCount = 0;
      for (const block of blocks) {
        const info = byId.get(block.exerciseId);
        const sets = Number(block.sets) || 0;
        setCount += sets;
        if (info?.muscle) focusCounts.set(info.muscle, (focusCounts.get(info.muscle) || 0) + Math.max(1, sets));
      }
      const done = session.status === 'done' || doneIds.has(session.id);
      status = done ? 'done' : dateISO < todayISO ? 'missed' : dateISO === todayISO ? 'today' : 'planned';
      detail = {
        id: session.id,
        title: session.title || 'Session',
        exercises: blocks.map((block) => byId.get(block.exerciseId)?.name || block.exerciseId),
        exerciseCount: blocks.length,
        setCount,
        focus: [...focusCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([muscle]) => muscle),
      };
    }
    days.push({
      dateISO,
      weekday: WEEKDAYS[i],
      dayOfMonth: Number(dateISO.slice(8, 10)),
      isToday: dateISO === todayISO,
      status,
      session: detail,
    });
  }
  return days;
}

/** Counts for the week header: sessions planned in the schedule, done, and days trained. */
export function weekTally(days) {
  const planned = days.filter((day) => day.session).length;
  const done = days.filter((day) => day.status === 'done').length;
  return { planned, done, rest: 7 - planned };
}
