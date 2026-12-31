// engine.mjs — Arise's training domain for the MCP server.
//
// Every function reads and returns plain data in the app's canonical shapes
// (store.js, domain.js, scheduleProgram). Pure engine modules from src/lib are
// imported directly — the same exercise library, e1RM formula, progression
// recommendation, volume landmarks, PR events and programme generator the app
// uses — so the MCP server never drifts from the product's own maths.

import crypto from 'node:crypto';
import {
  EXERCISE_BY_ID,
  PROGRAMS,
  PROGRAM_BY_ID,
  GOALS,
  LOCATIONS,
  LEVELS,
  MUSCLES,
  EQUIPMENT,
  scheduleProgram,
  exerciseAvailable,
} from '../../src/lib/data.js';
import { e1rm } from '../../src/lib/trainingMath.js';
import { recommendNext } from '../../src/lib/progression.js';
import { prEvents, sessionPrs } from '../../src/lib/personalRecords.js';
import { daysSinceByMuscle } from '../../src/lib/quickWorkout.js';
import { volumeLandmarks, volumeBalanceAdvice } from '../../src/lib/analytics.js';
import { adaptScheduleForEquipment } from '../../src/lib/programming.js';
import { makeTombstone } from '../../src/lib/domain.js';
import { generateProgramme as generateProgrammePlan } from '../../src/lib/programmeGenerator.js';
import { localDateISO, isDateOnly, daysBetweenDateOnly } from '../../src/lib/dateOnly.js';
import { EXPERIENCE_LEVELS } from '../../src/lib/experienceMode.js';
import { liveCustomExercises } from '../../src/lib/customExercises.js';
import { normaliseHistoryEntry, normaliseSet } from './store.mjs';
import {
  exerciseSummary,
  exerciseDetail,
  listExerciseLibrary,
  has3d,
  threeDIdFor,
  TAXONOMY,
} from './catalog.mjs';
import { methodologyGuide } from './guide.mjs';

export class ToolError extends Error {
  constructor(message, details = null) {
    super(message);
    this.name = 'ToolError';
    this.details = details;
  }
}

export function resolveToday(env = process.env) {
  const forced = env.ARISE_MCP_TODAY;
  if (forced && isDateOnly(forced)) return forced;
  return localDateISO(new Date());
}

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

function addDays(dateISO, days) {
  const d = new Date(`${dateISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function monthRange(month) {
  const m = String(month || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const mon = Number(m[2]);
  if (mon < 1 || mon > 12) return null;
  const from = `${m[1]}-${m[2]}-01`;
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { from, to: `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}` };
}

function makeId(prefix, dateISO) {
  return `${prefix}-${dateISO}-${crypto.randomBytes(3).toString('hex')}`;
}

function liveHistory(store) {
  return (store.history || []).filter((h) => h && !h.deletedAt && h.dateISO && Array.isArray(h.blocks));
}

function customLifts(store) {
  try {
    return liveCustomExercises(store.gymPrefs);
  } catch {
    return [];
  }
}

export function exerciseInfo(store, exerciseId) {
  const builtin = EXERCISE_BY_ID[exerciseId];
  if (builtin) return { id: builtin.id, name: builtin.name, muscle: builtin.muscle, equipment: builtin.equipment || [], custom: false };
  const custom = customLifts(store).find((c) => c.id === exerciseId);
  if (custom) return { id: custom.id, name: custom.name, muscle: custom.muscle, equipment: [custom.equipment], custom: true };
  return null;
}

function requireExercise(store, exerciseId) {
  const info = typeof exerciseId === 'string' ? exerciseInfo(store, exerciseId.trim()) : null;
  if (!info) {
    throw new ToolError(`Unknown exercise "${exerciseId}". Use search_exercises to find a valid exercise id.`);
  }
  return info;
}

function performed(set) {
  return Boolean(set) && !set.skipped && !set.failed && set.completed !== false && (set.completed || set.done || Number(set.reps) > 0);
}

function setVolumeKg(set) {
  if (!performed(set)) return 0;
  return (Number(set.reps) || 0) * Math.max(0, (Number(set.weightKg) || 0) - (Number(set.assistedKg) || 0));
}

function setE1rmKg(set) {
  if (!performed(set)) return 0;
  const w = Number(set.weightKg) || 0;
  return w > 0 ? e1rm(w, set.reps) : 0;
}

function setSummary(set, index) {
  const weight = set.weightKg === '' || set.weightKg == null ? null : Number(set.weightKg);
  const rpe = set.rpe === '' || set.rpe == null ? null : Number(set.rpe);
  const est = setE1rmKg(set);
  return {
    index,
    reps: Number(set.reps) || 0,
    weightKg: Number.isFinite(weight) ? weight : null,
    rpe: Number.isFinite(rpe) ? rpe : null,
    failed: Boolean(set.failed),
    skipped: Boolean(set.skipped),
    performed: performed(set),
    e1rmKg: est > 0 ? round1(est) : null,
  };
}

function blockStats(block) {
  const sets = Array.isArray(block.sets) ? block.sets : [];
  const done = sets.filter(performed);
  let best = null;
  let volume = 0;
  for (const set of done) {
    volume += setVolumeKg(set);
    const est = setE1rmKg(set);
    const weight = Number(set.weightKg) || 0;
    if (!best || est > best.e1rmKg || (est === best.e1rmKg && weight > best.weightKg)) {
      best = { reps: Number(set.reps) || 0, weightKg: weight, rpe: set.rpe === '' || set.rpe == null ? null : Number(set.rpe), e1rmKg: est };
    }
  }
  return { performedSets: done.length, totalSets: sets.length, volumeKg: round1(volume), best };
}

function sessionSummary(store, entry) {
  const blocks = (entry.blocks || []).map((block) => {
    const info = exerciseInfo(store, block.exerciseId);
    const stats = blockStats(block);
    return {
      exerciseId: block.exerciseId,
      name: info?.name || block.exerciseId,
      muscle: info?.muscle || null,
      sets: stats.totalSets,
      performedSets: stats.performedSets,
      volumeKg: stats.volumeKg,
      topSet: stats.best && stats.best.weightKg > 0 ? { reps: stats.best.reps, weightKg: stats.best.weightKg, e1rmKg: round1(stats.best.e1rmKg) } : stats.best ? { reps: stats.best.reps, weightKg: 0, e1rmKg: 0 } : null,
    };
  });
  const totalSets = blocks.reduce((n, b) => n + b.sets, 0);
  const performedSets = blocks.reduce((n, b) => n + b.performedSets, 0);
  const volumeKg = round1(blocks.reduce((n, b) => n + b.volumeKg, 0));
  return {
    id: entry.id,
    dateISO: entry.dateISO,
    title: entry.title || 'Workout',
    programId: entry.programId || null,
    exerciseCount: blocks.length,
    totalSets,
    performedSets,
    volumeKg,
    durationMinutes: entry.durationMinutes ?? null,
    exercises: blocks,
    note: entry.note ? String(entry.note).slice(0, 500) : '',
  };
}

function scheduledSummary(store, session) {
  const blocks = (session.blocks || []).map((block) => {
    const info = exerciseInfo(store, block.exerciseId);
    return {
      exerciseId: block.exerciseId,
      name: info?.name || block.exerciseId,
      muscle: info?.muscle || null,
      sets: Array.isArray(block.sets) ? block.sets.length : Number(block.sets) || 0,
      reps: block.reps ?? null,
      restSec: block.restSec ?? null,
      loadHint: block.loadHint ?? null,
    };
  });
  return {
    id: session.id,
    dateISO: session.dateISO,
    title: session.title || 'Workout',
    status: session.status || 'planned',
    programId: session.programId || null,
    week: session.week ?? null,
    day: session.day ?? null,
    exerciseCount: blocks.length,
    totalSets: blocks.reduce((n, b) => n + b.sets, 0),
    exercises: blocks,
  };
}

function nextPlanned(schedule, today) {
  const sessions = schedule?.sessions || [];
  return sessions.find((s) => s.dateISO >= today && s.status !== 'done') || sessions.find((s) => s.status !== 'done') || null;
}

function plannedOn(schedule, dateISO) {
  return (schedule?.sessions || []).find((s) => s.dateISO === dateISO && s.status !== 'done') || null;
}

function currentStreak(history, today) {
  const dates = [...new Set((history || []).filter((h) => h && !h.deletedAt && h.dateISO).map((h) => h.dateISO))].sort();
  if (!dates.length) return { current: 0, longest: 0 };
  const dayMs = 86400000;
  let longest = 1;
  let run = 1;
  for (let i = 1; i < dates.length; i++) {
    const gap = Math.round((Date.parse(`${dates[i]}T00:00:00Z`) - Date.parse(`${dates[i - 1]}T00:00:00Z`)) / dayMs);
    run = gap === 1 ? run + 1 : 1;
    if (run > longest) longest = run;
  }
  const set = new Set(dates);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  return { current, longest };
}

function exerciseHistoryStats(history) {
  const stats = new Map();
  for (const h of history) {
    for (const block of h.blocks || []) {
      const done = (block.sets || []).filter(performed);
      if (!done.length) continue;
      const prev = stats.get(block.exerciseId) || { sessions: 0, lastDate: null, bestE1rmKg: 0, heaviestKg: 0, totalSets: 0 };
      prev.sessions += 1;
      prev.totalSets += done.length;
      if (!prev.lastDate || String(h.dateISO) > prev.lastDate) prev.lastDate = h.dateISO;
      for (const set of done) {
        const est = setE1rmKg(set);
        if (est > prev.bestE1rmKg) prev.bestE1rmKg = est;
        const w = Number(set.weightKg) || 0;
        if (w > prev.heaviestKg) prev.heaviestKg = w;
      }
      stats.set(block.exerciseId, prev);
    }
  }
  return stats;
}

function nextTargetFor(store, exerciseId) {
  try {
    const onboarding = store.onboarding || {};
    const rec = recommendNext({
      exerciseId,
      history: store.history || [],
      plateConfig: onboarding.plateConfig || null,
    });
    return {
      loadKg: rec.load ?? null,
      reps: rec.reps ?? null,
      reason: rec.reason || '',
      strategy: rec.strategy || null,
    };
  } catch {
    return null;
  }
}

// ── Reads ───────────────────────────────────────────────────────────────────

export function getTrainingContext(store, args = {}, ctx) {
  const days = Math.min(365, Math.max(1, Number(args.days) || 28));
  const today = ctx.today;
  const history = liveHistory(store);
  const windowStart = addDays(today, -(days - 1));
  const recent = history.filter((h) => h.dateISO >= windowStart);
  const volume = round1(recent.reduce((sum, h) => sum + sessionSummary(store, h).volumeKg, 0));
  const streak = currentStreak(store.history || [], today);
  const schedule = store.activeSchedule;
  const doneIds = new Set(history.map((h) => h.id));
  const plannedSessions = (schedule?.sessions || []).filter((s) => s.status !== 'done' && !doneIds.has(s.id));
  const next = nextPlanned(schedule, today);
  const todaySession = plannedOn(schedule, today);
  const readiness = [...(store.readinessLog || [])]
    .filter((r) => r && r.dateISO)
    .sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)))
    .pop();
  let landmarks = null;
  try {
    landmarks = volumeLandmarks(store.history || [], EXERCISE_BY_ID, { weeks: 4 });
  } catch {
    landmarks = null;
  }
  const since = daysSinceByMuscle(store.history || [], today);
  const onboarding = store.onboarding || null;
  const last = [...history].sort((a, b) => String(b.dateISO).localeCompare(String(a.dateISO)))[0] || null;
  return {
    today,
    profile: onboarding
      ? {
          goal: onboarding.goal || null,
          level: onboarding.level || null,
          location: onboarding.location || null,
          daysPerWeek: onboarding.daysPerWeek ?? null,
          availableMinutes: onboarding.availableMinutes ?? null,
          equipment: onboarding.equipment || [],
          units: store.preferences?.units || 'kg',
        }
      : null,
    schedule: schedule
      ? {
          programId: schedule.programId || null,
          name: schedule.name || PROGRAM_BY_ID[schedule.programId]?.name || schedule.programId || 'Custom schedule',
          startDateISO: schedule.startDateISO || null,
          done: (schedule.sessions || []).filter((s) => s.status === 'done' || doneIds.has(s.id)).length,
          total: (schedule.sessions || []).length,
          upcoming: plannedSessions.length,
          todaySession: todaySession ? scheduledSummary(store, todaySession) : null,
          nextSession: next ? scheduledSummary(store, next) : null,
        }
      : null,
    recent: {
      days,
      sessions: recent.length,
      sessionsLast7Days: history.filter((h) => h.dateISO >= addDays(today, -6)).length,
      volumeKg: volume,
      streakDays: streak.current,
      longestStreakDays: streak.longest,
      lastSession: last ? sessionSummary(store, last) : null,
    },
    muscleVolume: Object.entries(since)
      .map(([muscle, daysSince]) => ({
        muscle,
        daysSinceLastTrained: daysSince,
        avgWeeklySets: landmarks?.[muscle]?.avgWeeklySets ?? null,
        band: landmarks?.[muscle]?.band ?? null,
      }))
      .sort((a, b) => (b.avgWeeklySets ?? 0) - (a.avgWeeklySets ?? 0)),
    readiness: readiness
      ? {
          dateISO: readiness.dateISO,
          score: readiness.score ?? null,
          sleep: readiness.sleep ?? null,
          soreness: readiness.soreness ?? null,
          motivation: readiness.motivation ?? null,
          daysAgo: Math.max(0, daysBetweenDateOnly(readiness.dateISO, today) ?? 0),
        }
      : null,
    hints: [
      plannedSessions.length ? `${plannedSessions.length} planned session${plannedSessions.length === 1 ? '' : 's'} left in the schedule.` : 'No planned sessions in the schedule.',
      'Call get_schedule for dates, get_muscle_volume_report for the full breakdown, and log_workout or log_set to record training.',
    ],
  };
}

export function listWorkouts(store, args = {}, ctx) {
  const limit = Math.min(100, Math.max(1, Number(args.limit) || 20));
  const offset = Math.max(0, Number(args.offset) || 0);
  if (args.from && !isDateOnly(args.from)) throw new ToolError('from must be a calendar date in YYYY-MM-DD form.');
  if (args.to && !isDateOnly(args.to)) throw new ToolError('to must be a calendar date in YYYY-MM-DD form.');
  let rows = liveHistory(store);
  if (args.from) rows = rows.filter((h) => h.dateISO >= args.from);
  if (args.to) rows = rows.filter((h) => h.dateISO <= args.to);
  if (args.exerciseId) {
    requireExercise(store, args.exerciseId);
    rows = rows.filter((h) => (h.blocks || []).some((b) => b.exerciseId === args.exerciseId && (b.sets || []).some(performed)));
  }
  rows.sort((a, b) => String(b.dateISO).localeCompare(String(a.dateISO)) || Date.parse(b.savedAt || 0) - Date.parse(a.savedAt || 0));
  const total = rows.length;
  const page = rows.slice(offset, offset + limit).map((h) => sessionSummary(store, h));
  return { today: ctx.today, total, offset, count: page.length, hasMore: offset + page.length < total, workouts: page };
}

export function getWorkout(store, args = {}) {
  const id = String(args.id || '').trim();
  if (!id) throw new ToolError('Pass the workout or session id (see list_workouts or get_schedule).');
  const entry = liveHistory(store).find((h) => h.id === id);
  if (entry) {
    const summary = sessionSummary(store, entry);
    const prs = sessionPrs(store.history || [], entry.id).map((pr) => ({
      exerciseId: pr.exerciseId,
      name: exerciseInfo(store, pr.exerciseId)?.name || pr.exerciseId,
      band: pr.band,
      weightKg: pr.kg,
      reps: pr.reps,
      previousKg: pr.previousKg,
    }));
    return {
      source: 'history',
      ...summary,
      savedAt: entry.savedAt || null,
      finishedAt: entry.finishedAt || null,
      blocks: (entry.blocks || []).map((block) => {
        const info = exerciseInfo(store, block.exerciseId);
        return {
          exerciseId: block.exerciseId,
          name: info?.name || block.exerciseId,
          muscle: info?.muscle || null,
          sets: (block.sets || []).map((set, index) => setSummary(set, index)),
        };
      }),
      prs,
    };
  }
  const session = (store.activeSchedule?.sessions || []).find((s) => s.id === id);
  if (session) {
    return {
      source: 'schedule',
      ...scheduledSummary(store, session),
      completed: (store.history || []).some((h) => h.id === id && !h.deletedAt),
    };
  }
  throw new ToolError(`No workout or scheduled session with id "${id}".`);
}

export function getSchedule(store, args = {}, ctx) {
  const schedule = store.activeSchedule;
  if (!schedule) {
    return { active: false, today: ctx.today, sessions: [], note: 'No active programme. Start one with start_programme or generate_programme.' };
  }
  const includeCompleted = args.includeCompleted !== false;
  const doneIds = new Set(liveHistory(store).map((h) => h.id));
  let sessions = [...(schedule.sessions || [])];
  if (args.from) sessions = sessions.filter((s) => s.dateISO >= args.from);
  if (args.to) sessions = sessions.filter((s) => s.dateISO <= args.to);
  if (!includeCompleted) sessions = sessions.filter((s) => s.status !== 'done' && !doneIds.has(s.id));
  sessions.sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)) || Number(a.week || 0) - Number(b.week || 0));
  const all = schedule.sessions || [];
  return {
    active: true,
    today: ctx.today,
    programId: schedule.programId || null,
    name: schedule.name || PROGRAM_BY_ID[schedule.programId]?.name || schedule.programId || 'Custom schedule',
    startDateISO: schedule.startDateISO || null,
    progress: {
      done: all.filter((s) => s.status === 'done' || doneIds.has(s.id)).length,
      total: all.length,
      planned: all.filter((s) => s.status !== 'done' && !doneIds.has(s.id)).length,
    },
    sessions: sessions.map((s) => ({ ...scheduledSummary(store, s), completed: doneIds.has(s.id) || s.status === 'done' })),
  };
}

export function listProgrammes(store) {
  const active = store.activeSchedule;
  const doneIds = new Set(liveHistory(store).map((h) => h.id));
  const builtin = PROGRAMS.map((p) => ({
    id: p.id,
    name: p.name,
    source: 'built-in',
    level: p.level || null,
    daysPerWeek: p.daysPerWeek || null,
    weeks: Array.isArray(p.weeks) ? p.weeks.length : null,
    tagline: p.tagline || '',
    equipment: p.equipment || [],
    version: p.version || 1,
    isActive: active?.programId === p.id,
  }));
  const custom = (store.customTemplates || [])
    .filter((t) => t && !t.deletedAt && t.isCustom && t.program)
    .map((t) => ({
      id: t.id,
      name: t.program.name || t.name || t.id,
      source: 'custom',
      level: t.program.level || t.level || null,
      goal: t.program.goal || t.goal || null,
      daysPerWeek: t.program.daysPerWeek || t.daysPerWeek || null,
      weeks: Array.isArray(t.program.weeks) ? t.program.weeks.length : null,
      description: t.program.description || t.description || '',
      version: t.version || 1,
      isActive: active?.programId === t.id,
    }));
  const sessions = active?.sessions || [];
  return {
    active: active
      ? {
          programId: active.programId || null,
          name: active.name || PROGRAM_BY_ID[active.programId]?.name || active.programId || 'Custom schedule',
          startDateISO: active.startDateISO || null,
          sessions: sessions.length,
          done: sessions.filter((s) => s.status === 'done' || doneIds.has(s.id)).length,
        }
      : null,
    programmes: [...builtin, ...custom],
    note: 'Call get_programme with an id for the week-by-week plan, or start_programme to make one active.',
  };
}

function programmeWeeks(program, store) {
  return (program?.weeks || []).map((wk) => ({
    week: wk.week,
    workouts: (wk.workouts || []).map((w) => ({
      day: w.day,
      title: w.title || `Day ${w.day}`,
      exercises: (w.blocks || []).map((b) => {
        const info = exerciseInfo(store, b.exerciseId);
        return {
          exerciseId: b.exerciseId,
          name: info?.name || b.exerciseId,
          muscle: info?.muscle || null,
          sets: Array.isArray(b.sets) ? b.sets.length : Number(b.sets) || 0,
          reps: b.reps ?? null,
          restSec: b.restSec ?? null,
          loadHint: b.loadHint ?? null,
        };
      }),
    })),
  }));
}

export function getProgramme(store, args = {}, ctx) {
  const active = store.activeSchedule;
  let id = args.programmeId || args.id || active?.programId || null;
  if (id === 'active') id = active?.programId || null;
  if (!id) throw new ToolError('No active programme. Pass programmeId (see list_programmes).');
  const custom = (store.customTemplates || []).find((t) => t && !t.deletedAt && t.id === id && t.program);
  const builtin = PROGRAM_BY_ID[id];
  if (!custom && !builtin) throw new ToolError(`Unknown programme "${id}". Call list_programmes for ids.`);
  const program = custom ? custom.program : builtin;
  const isActive = active?.programId === id;
  const out = {
    id,
    name: custom ? program.name || custom.name || id : builtin.name,
    source: custom ? 'custom' : 'built-in',
    level: program.level || null,
    goal: program.goal || null,
    daysPerWeek: program.daysPerWeek || null,
    tagline: builtin?.tagline || program.description || '',
    equipment: program.equipment || [],
    version: program.version || custom?.version || 1,
    isActive,
    weeks: programmeWeeks(program, store),
  };
  if (isActive && active) {
    const doneIds = new Set(liveHistory(store).map((h) => h.id));
    const sessions = [...(active.sessions || [])].sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
    out.schedule = {
      startDateISO: active.startDateISO || null,
      today: ctx.today,
      done: sessions.filter((s) => s.status === 'done' || doneIds.has(s.id)).length,
      total: sessions.length,
      sessions: sessions.map((s) => ({ ...scheduledSummary(store, s), completed: doneIds.has(s.id) || s.status === 'done' })),
    };
  }
  return out;
}

export function searchExercisesOp(store, args = {}) {
  const limit = Math.min(100, Math.max(1, Number(args.limit) || 20));
  const offset = Math.max(0, Number(args.offset) || 0);
  const kit = store.onboarding?.equipment || [];
  if (args.muscle && !MUSCLES.includes(args.muscle)) throw new ToolError(`Unknown muscle "${args.muscle}". Valid: ${MUSCLES.join(', ')}.`);
  const base = listExerciseLibrary({
    query: args.query || '',
    muscle: args.muscle || '',
    equipment: args.equipment || '',
    level: args.level || '',
    tag: args.tag || '',
    availableOnly: Boolean(args.availableOnly),
    availableEquipment: kit,
  });
  const stats = exerciseHistoryStats(liveHistory(store));
  let rows = base.map((ex) => {
    const s = stats.get(ex.id);
    return {
      ...exerciseSummary(ex, { kit: kit.length ? kit : null }),
      sessions: s?.sessions || 0,
      lastPerformed: s?.lastDate || null,
      bestE1rmKg: s?.bestE1rmKg ? round1(s.bestE1rmKg) : null,
    };
  });
  if (args.performedOnly) rows = rows.filter((r) => r.sessions > 0);
  const sort = args.sort || 'relevance';
  if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'recent') rows.sort((a, b) => String(b.lastPerformed || '').localeCompare(String(a.lastPerformed || '')) || a.name.localeCompare(b.name));
  else if (sort === 'never') rows.sort((a, b) => a.sessions - b.sessions || a.name.localeCompare(b.name));
  else if (sort === 'most-performed') rows.sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
  const total = rows.length;
  const page = rows.slice(offset, offset + limit);
  return {
    total,
    offset,
    count: page.length,
    hasMore: offset + page.length < total,
    kit: kit.length ? kit : null,
    exercises: page,
    vocabulary: sort === 'relevance' ? undefined : undefined,
  };
}

export function getExerciseOp(store, args = {}) {
  const exerciseId = String(args.exerciseId || '').trim();
  if (!exerciseId) throw new ToolError('Pass exerciseId (see search_exercises).');
  const detail = exerciseDetail(exerciseId);
  if (!detail) {
    const custom = customLifts(store).find((c) => c.id === exerciseId);
    if (!custom) throw new ToolError(`Unknown exercise "${exerciseId}". Use search_exercises to find one.`);
    const s = exerciseHistoryStats(liveHistory(store)).get(exerciseId);
    return {
      id: custom.id,
      name: custom.name,
      muscle: custom.muscle,
      equipment: [custom.equipment],
      custom: true,
      has3d: false,
      sessions: s?.sessions || 0,
      lastPerformed: s?.lastDate || null,
      bestE1rmKg: s?.bestE1rmKg ? round1(s.bestE1rmKg) : null,
    };
  }
  const kit = store.onboarding?.equipment || [];
  const s = exerciseHistoryStats(liveHistory(store)).get(exerciseId);
  return {
    ...detail,
    fitsKit: kit.length ? exerciseAvailable(exerciseId, kit) : null,
    sessions: s?.sessions || 0,
    lastPerformed: s?.lastDate || null,
    bestE1rmKg: s?.bestE1rmKg ? round1(s.bestE1rmKg) : null,
    nextTarget: s ? nextTargetFor(store, exerciseId) : null,
  };
}

function exerciseSessionRows(store, exerciseId, { from = null, to = null, limit = 20 } = {}) {
  const rows = [];
  for (const h of liveHistory(store)) {
    if (from && h.dateISO < from) continue;
    if (to && h.dateISO > to) continue;
    const block = (h.blocks || []).find((b) => b.exerciseId === exerciseId && (b.sets || []).length);
    if (!block) continue;
    const sets = (block.sets || []).map((set, index) => setSummary(set, index));
    const done = sets.filter((s) => s.performed);
    if (!done.length) continue;
    const best = [...done].sort((a, b) => (b.e1rmKg || 0) - (a.e1rmKg || 0) || (b.weightKg || 0) - (a.weightKg || 0))[0];
    rows.push({
      sessionId: h.id,
      dateISO: h.dateISO,
      title: h.title || 'Workout',
      sets,
      performedSets: done.length,
      topSet: best,
      volumeKg: round1(done.reduce((sum, s) => sum + (s.performed ? s.reps * Math.max(0, (s.weightKg || 0)) : 0), 0)),
      e1rmKg: best.e1rmKg || 0,
    });
  }
  rows.sort((a, b) => String(b.dateISO).localeCompare(String(a.dateISO)));
  return limit ? rows.slice(0, limit) : rows;
}

export function getExerciseHistory(store, args = {}) {
  const info = requireExercise(store, args.exerciseId);
  const limit = Math.min(50, Math.max(1, Number(args.limit) || 10));
  const all = exerciseSessionRows(store, info.id, { from: args.from || null, to: args.to || null, limit: null });
  const sessions = all.slice(0, limit);
  const bestE1rm = all.reduce((max, row) => Math.max(max, row.e1rmKg || 0), 0);
  const heaviest = all.reduce((max, row) => {
    for (const s of row.sets) if (s.performed && (s.weightKg || 0) > max) max = s.weightKg || 0;
    return max;
  }, 0);
  return {
    exercise: info,
    sessions: sessions.length,
    totalSessions: all.length,
    firstDate: all.length ? all[all.length - 1].dateISO : null,
    lastDate: all.length ? all[0].dateISO : null,
    bestE1rmKg: bestE1rm ? round1(bestE1rm) : null,
    heaviestKg: heaviest || null,
    nextTarget: all.length ? nextTargetFor(store, info.id) : null,
    history: sessions.map((row) => ({ ...row, e1rmKg: row.e1rmKg ? round1(row.e1rmKg) : null })),
  };
}

export function getExerciseProgress(store, args = {}) {
  const info = requireExercise(store, args.exerciseId);
  const limit = Math.min(100, Math.max(2, Number(args.limit) || 20));
  const rows = exerciseSessionRows(store, info.id, { limit: null }).slice(0, limit).reverse();
  const points = rows.map((row) => ({
    dateISO: row.dateISO,
    sessionId: row.sessionId,
    topSet: row.topSet ? { reps: row.topSet.reps, weightKg: row.topSet.weightKg, rpe: row.topSet.rpe } : null,
    e1rmKg: row.e1rmKg ? round1(row.e1rmKg) : null,
    volumeKg: row.volumeKg,
    performedSets: row.performedSets,
  }));
  const first = points.find((p) => p.e1rmKg);
  const last = [...points].reverse().find((p) => p.e1rmKg);
  let change = null;
  if (first && last) {
    const delta = round1(last.e1rmKg - first.e1rmKg);
    const pct = first.e1rmKg > 0 ? round1((delta / first.e1rmKg) * 100) : null;
    change = {
      e1rmKgDelta: delta,
      pct,
      direction: delta > 0.05 * first.e1rmKg ? 'up' : delta < -0.05 * first.e1rmKg ? 'down' : 'flat',
      fromDate: first.dateISO,
      toDate: last.dateISO,
    };
  }
  return {
    exercise: info,
    points,
    change,
    note: 'e1RM is the capped Epley estimate from the best performed set of each session; bodyweight sets carry no e1RM.',
  };
}

export function getMuscleVolumeReport(store, args = {}, ctx) {
  const days = Math.min(365, Math.max(1, Number(args.days) || 28));
  const today = ctx.today;
  const from = addDays(today, -(days - 1));
  const history = liveHistory(store);
  const since = daysSinceByMuscle(store.history || [], today);
  const perMuscle = Object.fromEntries(MUSCLES.map((m) => [m, { sets: 0, exercises: new Map(), lastDate: null }]));
  for (const h of history) {
    if (h.dateISO < from || h.dateISO > today) continue;
    for (const block of h.blocks || []) {
      const info = exerciseInfo(store, block.exerciseId);
      const muscle = info?.muscle;
      if (!muscle || !perMuscle[muscle]) continue;
      const done = (block.sets || []).filter(performed).length;
      if (!done) continue;
      const row = perMuscle[muscle];
      row.sets += done;
      row.exercises.set(info.id, (row.exercises.get(info.id) || 0) + done);
      if (!row.lastDate || h.dateISO > row.lastDate) row.lastDate = h.dateISO;
    }
  }
  let landmarks = null;
  let balance = null;
  try {
    landmarks = volumeLandmarks(store.history || [], EXERCISE_BY_ID, { weeks: 4 });
  } catch {
    landmarks = null;
  }
  try {
    balance = volumeBalanceAdvice(store.history || [], EXERCISE_BY_ID, { goal: store.onboarding?.goal || 'general', weeks: 4 });
  } catch {
    balance = null;
  }
  const weeks = days / 7;
  const muscles = MUSCLES.map((muscle) => {
    const row = perMuscle[muscle];
    const top = [...row.exercises.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, sets]) => ({ exerciseId: id, name: exerciseInfo(store, id)?.name || id, sets }));
    return {
      muscle,
      sets: row.sets,
      weeklyAvgSets: round1(row.sets / weeks),
      landmarkBand: landmarks?.[muscle]?.band ?? null,
      landmarkAvgWeeklySets: landmarks?.[muscle]?.avgWeeklySets ?? null,
      daysSinceLastTrained: since[muscle] ?? null,
      lastTrained: row.lastDate,
      topExercises: top,
    };
  }).sort((a, b) => b.sets - a.sets);
  return {
    today,
    days,
    from,
    totalSets: muscles.reduce((n, m) => n + m.sets, 0),
    muscles,
    landmarks: landmarks ? Object.entries(landmarks).map(([muscle, v]) => ({ muscle, ...v })) : [],
    balance,
    note: 'Sets are performed working sets of the exercise primary muscle in the window. Landmarks are rough context, not targets.',
  };
}

export function getConsistencyReport(store, args = {}, ctx) {
  const days = Math.min(365, Math.max(7, Number(args.days) || 28));
  const today = ctx.today;
  const from = addDays(today, -(days - 1));
  const history = liveHistory(store);
  const allDates = [...new Set(history.map((h) => h.dateISO))].sort();
  const windowDates = allDates.filter((d) => d >= from && d <= today);
  const streak = currentStreak(store.history || [], today);
  const gaps = [];
  for (let i = 1; i < allDates.length; i++) {
    const gap = daysBetweenDateOnly(allDates[i - 1], allDates[i]);
    if (gap != null && gap >= 7) gaps.push({ from: allDates[i - 1], to: allDates[i], days: gap });
  }
  let adherence = null;
  if (store.activeSchedule?.sessions?.length) {
    const doneIds = new Set(history.map((h) => h.id));
    const due = store.activeSchedule.sessions.filter((s) => s.dateISO <= today);
    const done = due.filter((s) => s.status === 'done' || doneIds.has(s.id));
    const missed = due.filter((s) => s.status !== 'done' && !doneIds.has(s.id));
    adherence = {
      plannedDue: due.length,
      completed: done.length,
      missed: missed.length,
      pct: due.length ? Math.round((done.length / due.length) * 100) : null,
      missedDates: missed.slice(-10).map((s) => ({ id: s.id, dateISO: s.dateISO, title: s.title || 'Workout' })),
    };
  }
  return {
    today,
    days,
    sessions: history.filter((h) => h.dateISO >= from && h.dateISO <= today).length,
    trainingDays: windowDates.length,
    sessionsPerWeek: round1(windowDates.length / (days / 7)),
    currentStreakDays: streak.current,
    longestStreakDays: streak.longest,
    gaps: gaps.slice(-10),
    adherence,
    recentDates: allDates.slice(-12).reverse(),
    firstSessionDate: allDates[0] || null,
  };
}

export function listPersonalBests(store, args = {}, ctx) {
  const limit = Math.min(100, Math.max(1, Number(args.limit) || 30));
  const history = liveHistory(store);
  const best = new Map();
  for (const h of history) {
    for (const block of h.blocks || []) {
      const info = exerciseInfo(store, block.exerciseId);
      if (args.muscle && info?.muscle !== args.muscle) continue;
      for (const set of block.sets || []) {
        if (!performed(set)) continue;
        const reps = Number(set.reps) || 0;
        const weight = Number(set.weightKg) || 0;
        const est = setE1rmKg(set);
        if (!reps) continue;
        const prev = best.get(block.exerciseId) || {
          exerciseId: block.exerciseId,
          name: info?.name || block.exerciseId,
          muscle: info?.muscle || null,
          bestE1rm: null,
          heaviest: null,
          bestBodyweightReps: null,
        };
        if (est > 0 && (!prev.bestE1rm || est > prev.bestE1rm.e1rmKg)) {
          prev.bestE1rm = { weightKg: weight, reps, dateISO: h.dateISO, e1rmKg: round1(est) };
        }
        if (weight > 0 && (!prev.heaviest || weight > prev.heaviest.weightKg || (weight === prev.heaviest.weightKg && reps > prev.heaviest.reps))) {
          prev.heaviest = { weightKg: weight, reps, dateISO: h.dateISO };
        }
        if (weight === 0 && (!prev.bestBodyweightReps || reps > prev.bestBodyweightReps.reps)) {
          prev.bestBodyweightReps = { reps, dateISO: h.dateISO };
        }
        best.set(block.exerciseId, prev);
      }
    }
  }
  const rows = [...best.values()].sort((a, b) => (b.bestE1rm?.e1rmKg || 0) - (a.bestE1rm?.e1rmKg || 0) || a.name.localeCompare(b.name)).slice(0, limit);
  const events = prEvents(history)
    .slice(-12)
    .reverse()
    .map((e) => ({
      exerciseId: e.exerciseId,
      name: exerciseInfo(store, e.exerciseId)?.name || e.exerciseId,
      dateISO: e.dateISO,
      sessionId: e.sessionId,
      band: e.band,
      weightKg: e.kg,
      reps: e.reps,
      previousKg: e.previousKg,
    }));
  return {
    today: ctx.today,
    count: rows.length,
    personalBests: rows,
    recentPrEvents: events,
    note: 'Bests are from logged performed sets. e1RM uses the capped Epley formula (reps capped at 12).',
  };
}

export function getRecoveryReadiness(store, args = {}, ctx) {
  const today = ctx.today;
  const log = [...(store.readinessLog || [])].filter((r) => r && r.dateISO).sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
  const latest = log.pop() || null;
  const since = daysSinceByMuscle(store.history || [], today);
  const muscles = MUSCLES.filter((m) => m !== 'Cardio').map((muscle) => {
    const days = since[muscle] ?? null;
    const status = days == null ? 'fresh' : days <= 1 ? 'recovering' : 'ready';
    return { muscle, daysSinceLastTrained: days, status };
  });
  return {
    today,
    readiness: latest
      ? {
          dateISO: latest.dateISO,
          score: latest.score ?? null,
          sleep: latest.sleep ?? null,
          soreness: latest.soreness ?? null,
          motivation: latest.motivation ?? null,
          daysAgo: Math.max(0, daysBetweenDateOnly(latest.dateISO, today) ?? 0),
        }
      : null,
    muscles,
    ready: muscles.filter((m) => m.status === 'ready').map((m) => m.muscle),
    recovering: muscles.filter((m) => m.status === 'recovering').map((m) => m.muscle),
    note: 'Heuristic from logged sets only (0–1 days = recently trained, 2+ = ready, never = fresh). It is training guidance, not medical advice.',
  };
}

export function getTrainingCalendar(store, args = {}, ctx) {
  const today = ctx.today;
  let from;
  let to;
  if (args.month) {
    const range = monthRange(args.month);
    if (!range) throw new ToolError('month must look like "2026-12".');
    from = range.from;
    to = range.to;
  } else if (args.from || args.to) {
    if (args.from && !isDateOnly(args.from)) throw new ToolError('from must be YYYY-MM-DD.');
    if (args.to && !isDateOnly(args.to)) throw new ToolError('to must be YYYY-MM-DD.');
    from = args.from || `${today.slice(0, 8)}01`;
    to = args.to || addDays(from, 30);
  } else {
    const range = monthRange(today.slice(0, 7));
    from = range.from;
    to = range.to;
  }
  if (from > to) throw new ToolError('from must be on or before to.');
  const days = new Map();
  const ensure = (dateISO) => {
    if (!days.has(dateISO)) days.set(dateISO, { dateISO, completed: [], planned: [] });
    return days.get(dateISO);
  };
  const doneIds = new Set();
  for (const h of liveHistory(store)) {
    if (h.dateISO < from || h.dateISO > to) continue;
    doneIds.add(h.id);
    ensure(h.dateISO).completed.push({
      id: h.id,
      title: h.title || 'Workout',
      exercises: (h.blocks || []).length,
      volumeKg: sessionSummary(store, h).volumeKg,
    });
  }
  for (const s of store.activeSchedule?.sessions || []) {
    if (s.dateISO < from || s.dateISO > to) continue;
    if (s.status === 'done' || doneIds.has(s.id)) continue;
    ensure(s.dateISO).planned.push({ id: s.id, title: s.title || 'Workout', exercises: (s.blocks || []).length });
  }
  return {
    from,
    to,
    today,
    days: [...days.values()].sort((a, b) => a.dateISO.localeCompare(b.dateISO)),
    note: 'Completed sessions come from history; planned sessions from the active schedule.',
  };
}

export function getTrainingSetup(store, args = {}, ctx) {
  const onboarding = store.onboarding || null;
  const gymPrefs = store.gymPrefs || {};
  const weights = (store.bodyweightLog || [])
    .filter((r) => r && !r.deleted && r.dateISO && Number(r.kg) > 0)
    .sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
  const latestWeight = weights.pop() || null;
  return {
    today: ctx.today,
    onboarding,
    preferences: {
      units: store.preferences?.units || 'kg',
      theme: store.preferences?.theme ?? null,
      experience: store.preferences?.experience || 'standard',
      autoRest: store.preferences?.autoRest ?? true,
    },
    equipment: onboarding?.equipment || [],
    plateConfig: onboarding?.plateConfig || null,
    customExercises: customLifts(store).map((c) => ({ id: c.id, name: c.name, muscle: c.muscle, equipment: c.equipment })),
    bodyweight: latestWeight ? { dateISO: latestWeight.dateISO, kg: Number(latestWeight.kg) } : null,
    gymPrefs: {
      setupNotes: Object.keys(gymPrefs.setupNotes || {}).length,
      restPresets: Object.keys(gymPrefs.restPresets || {}).length,
    },
    templates: (store.customTemplates || []).filter((t) => t && !t.deletedAt && t.isCustom).map((t) => ({ id: t.id, name: t.program?.name || t.name || t.id })),
    counts: { sessions: liveHistory(store).length, customTemplates: (store.customTemplates || []).filter((t) => t && !t.deletedAt).length },
    vocabulary: {
      goals: GOALS.map((g) => ({ id: g.id, label: g.label })),
      levels: LEVELS,
      locations: LOCATIONS.map((l) => ({ id: l.id, label: l.label })),
      muscles: MUSCLES,
      equipment: EQUIPMENT.map((e) => ({ id: e.id, label: e.label })),
      experience: EXPERIENCE_LEVELS,
    },
  };
}

export function getAriseMethod(args = {}) {
  return methodologyGuide(args.topic || null);
}

// ── Writes ──────────────────────────────────────────────────────────────────

function validDateOrThrow(value, label, ctx) {
  if (value == null) return ctx.today;
  if (!isDateOnly(value)) throw new ToolError(`${label} must be a calendar date in YYYY-MM-DD form (got "${value}").`);
  return value;
}

function cleanText(value, max = 200) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function startProgramme(store, args = {}, ctx) {
  const programmeId = String(args.programmeId || '').trim();
  if (!programmeId) throw new ToolError('Pass programmeId (see list_programmes).');
  const custom = (store.customTemplates || []).find((t) => t && !t.deletedAt && t.id === programmeId && t.program);
  const builtin = PROGRAM_BY_ID[programmeId];
  if (!custom && !builtin) throw new ToolError(`Unknown programme "${programmeId}". Call list_programmes for ids.`);
  const startDateISO = validDateOrThrow(args.startDateISO, 'startDateISO', ctx);
  const history = liveHistory(store);
  const doneIds = new Set(history.map((h) => h.id));
  const existing = (store.activeSchedule?.sessions || []).filter((s) => s.status !== 'done' && !doneIds.has(s.id));
  if (existing.length && !args.replace) {
    const currentName = store.activeSchedule?.name || PROGRAM_BY_ID[store.activeSchedule?.programId]?.name || store.activeSchedule?.programId || 'current programme';
    throw new ToolError(
      `A programme is already active (${currentName}, ${existing.length} planned session${existing.length === 1 ? '' : 's'} left). Pass replace: true to replace it, or use create_workout / move_workout to adjust single sessions.`,
    );
  }
  const program = custom ? custom.program : builtin;
  let schedule = scheduleProgram({ programId: programmeId, startDateISO, program: custom ? program : null });
  try {
    const adapted = adaptScheduleForEquipment(schedule, store.onboarding?.equipment || [], store.history || []);
    if (adapted?.schedule) schedule = adapted.schedule;
  } catch {
    // Kit adaptation is best-effort; the raw schedule is still valid.
  }
  const version = program.version || custom?.version || 1;
  const programHistory = [
    ...(store.programHistory || []).filter((p) => p && p.programId !== programmeId),
    { programId: programmeId, version, startDateISO, endDateISO: null },
  ];
  const name = custom ? program.name || custom.name || programmeId : builtin.name;
  return {
    store: { ...store, activeSchedule: schedule, programHistory },
    result: {
      started: true,
      replaced: existing.length > 0,
      programmeId,
      name,
      source: custom ? 'custom' : 'built-in',
      startDateISO,
      sessions: schedule.sessions.length,
      firstSession: schedule.sessions[0] ? scheduledSummary(store, schedule.sessions[0]) : null,
      lastDate: schedule.sessions.length ? schedule.sessions[schedule.sessions.length - 1].dateISO : null,
    },
  };
}

export function generateProgrammeOp(store, args = {}, ctx) {
  const onboarding = store.onboarding || {};
  const startDateISO = validDateOrThrow(args.startDateISO, 'startDateISO', ctx);
  const generated = generateProgrammePlan({
    goal: args.goal || onboarding.goal || 'general',
    location: args.location || onboarding.location || null,
    daysPerWeek: args.daysPerWeek ?? onboarding.daysPerWeek ?? null,
    availableMinutes: args.availableMinutes ?? onboarding.availableMinutes ?? null,
    availableEquipment: args.equipment || onboarding.equipment || [],
    level: args.level || onboarding.level || 'Beginner',
    preferredExerciseIds: onboarding.preferredExerciseIds || [],
    dislikedExerciseIds: onboarding.dislikedExerciseIds || [],
    plateConfig: onboarding.plateConfig || null,
    history: store.history || [],
    customTemplates: store.customTemplates || [],
    startDateISO,
  });
  const result = {
    preview: Boolean(args.preview),
    programmeId: generated.programId,
    templateId: generated.templateId,
    name: generated.name,
    startDateISO: generated.startDateISO,
    daysPerWeek: generated.profile?.daysPerWeek ?? null,
    sessions: generated.sessions.map((s) => scheduledSummary(store, s)),
    reasons: generated.generationReasons || [],
    substitutions: generated.substitutions || [],
    warnings: generated.generationWarnings || [],
  };
  if (args.preview) return { result };
  const programHistory = [
    ...(store.programHistory || []).filter((p) => p && p.programId !== generated.programId),
    { programId: generated.programId, version: generated.programVersion || 1, startDateISO: generated.startDateISO, endDateISO: null },
  ];
  return {
    store: { ...store, activeSchedule: generated, programHistory },
    result: { ...result, saved: true },
  };
}

function buildPlannedBlock(store, input, index) {
  if (!input || typeof input !== 'object') throw new ToolError(`exercises[${index}] must be an object.`);
  const info = requireExercise(store, input.exerciseId);
  const restSec = input.restSec == null ? 90 : Number(input.restSec);
  if (!Number.isFinite(restSec) || restSec < 0 || restSec > 900) throw new ToolError(`exercises[${index}].restSec must be between 0 and 900 seconds.`);
  const block = { exerciseId: info.id, restSec: Math.round(restSec) };
  if (Array.isArray(input.sets)) {
    if (!input.sets.length) throw new ToolError(`exercises[${index}].sets must contain at least one set.`);
    const repsList = input.sets.map((s, si) => {
      const reps = Number(typeof s === 'object' && s ? s.reps : s);
      if (!Number.isFinite(reps) || reps <= 0 || reps > 1000) throw new ToolError(`exercises[${index}].sets[${si}].reps must be a positive number.`);
      return reps;
    });
    const lo = Math.min(...repsList);
    const hi = Math.max(...repsList);
    block.sets = repsList.length;
    block.reps = lo === hi ? String(lo) : `${lo}–${hi}`;
  } else {
    const sets = Number(input.sets ?? 3);
    if (!Number.isInteger(sets) || sets < 1 || sets > 20) throw new ToolError(`exercises[${index}].sets must be a whole number between 1 and 20.`);
    block.sets = sets;
    const reps = input.reps == null ? '8–12' : String(input.reps).trim();
    if (!reps || reps.length > 20 || !/\d/.test(reps)) throw new ToolError(`exercises[${index}].reps must be a rep target like "8–12" or "30s".`);
    block.reps = reps;
  }
  if (input.loadHint != null) block.loadHint = cleanText(input.loadHint, 40);
  return block;
}

function buildLoggedSet(input, label) {
  if (!input || typeof input !== 'object') throw new ToolError(`${label} must be an object with reps.`);
  const reps = Number(input.reps);
  if (!Number.isFinite(reps) || reps <= 0 || reps > 1000) throw new ToolError(`${label}.reps must be a positive number (got ${JSON.stringify(input.reps)}).`);
  let weightKg = '';
  if (input.weightKg != null && input.weightKg !== '') {
    const w = Number(input.weightKg);
    if (!Number.isFinite(w) || w < 0 || w > 1000) throw new ToolError(`${label}.weightKg must be a number between 0 and 1000 (got ${JSON.stringify(input.weightKg)}).`);
    weightKg = String(w);
  }
  let rpe = '';
  if (input.rpe != null && input.rpe !== '') {
    const r = Number(input.rpe);
    if (!Number.isFinite(r) || r < 1 || r > 10) throw new ToolError(`${label}.rpe must be between 1 and 10.`);
    rpe = String(r);
  }
  const skipped = Boolean(input.skipped);
  const failed = Boolean(input.failed);
  return normaliseSet({
    reps: String(reps),
    weightKg,
    rpe,
    side: input.side ?? null,
    rom: input.rom ?? null,
    assistedKg: input.assistedKg != null && input.assistedKg !== '' ? String(Number(input.assistedKg)) : null,
    tempo: input.tempo ?? null,
    failed,
    skipped,
    pain: Boolean(input.pain),
    completed: !skipped,
  });
}

function scheduledToHistorySeed(store, session, ctx) {
  return normaliseHistoryEntry({
    id: session.id,
    dateISO: session.dateISO,
    programId: session.programId || 'custom',
    programVersion: session.programVersion || null,
    week: session.week ?? null,
    day: session.day ?? null,
    title: session.title || 'Workout',
    mode: 'standard',
    startedAt: null,
    finishedAt: null,
    savedAt: new Date().toISOString(),
    durationMinutes: null,
    equipmentSnapshot: store.onboarding?.equipment || [],
    noteTags: [],
    blocks: (session.blocks || []).map((b, index) => ({
      exerciseId: b.exerciseId,
      exerciseOrder: index,
      ...(Number(b.restSec) > 0 ? { restSec: Number(b.restSec) } : {}),
      sets: [],
    })),
  });
}

function upsertHistoryRow(history, entry) {
  const next = (history || []).filter((h) => h && h.id !== entry.id);
  next.push(entry);
  return next.sort((a, b) => String(a.dateISO || '').localeCompare(String(b.dateISO || '')) || Date.parse(a.savedAt || 0) - Date.parse(b.savedAt || 0));
}

export function createWorkout(store, args = {}, ctx) {
  const dateISO = validDateOrThrow(args.dateISO, 'dateISO', ctx);
  const exercises = Array.isArray(args.exercises) ? args.exercises : [];
  if (!exercises.length) throw new ToolError('Pass at least one exercise: [{ exerciseId, sets: 3, reps: "8–12" }] or [{ exerciseId, sets: [{ reps: 8 }] }].');
  if (exercises.length > 30) throw new ToolError('A workout can hold at most 30 exercises.');
  const blocks = exercises.map((input, index) => buildPlannedBlock(store, input, index));
  const title = cleanText(args.title, 80) || 'Custom workout';
  const session = {
    id: makeId('mcp', dateISO),
    programId: 'custom',
    custom: true,
    title,
    dateISO,
    blocks,
    status: 'planned',
  };
  const schedule = store.activeSchedule
    ? { ...store.activeSchedule, sessions: [...(store.activeSchedule.sessions || []), session].sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO))) }
    : { programId: 'custom', startDateISO: dateISO, sessions: [session] };
  return {
    store: { ...store, activeSchedule: schedule },
    result: {
      created: true,
      ...scheduledSummary(store, session),
      note: 'Scheduled in the active schedule. Log it with log_workout (same date) or log_set as you go, or edit it with edit_workout.',
    },
  };
}

function findBlockIndex(blocks, exerciseId) {
  return blocks.findIndex((b) => b.exerciseId === exerciseId);
}

function applyExerciseOperations({ blocks, operations, source, store, args }) {
  let list = blocks.map((b) => ({ ...b, sets: Array.isArray(b.sets) ? b.sets.map((s) => ({ ...s })) : b.sets }));
  const ops = Array.isArray(operations) ? operations : [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i] || {};
    const label = `operations[${i}]`;
    switch (op.op) {
      case 'add_exercise': {
        if (source === 'history') {
          const info = requireExercise(store, op.exerciseId);
          const sets = Array.isArray(op.sets) && op.sets.length ? op.sets.map((s, si) => buildLoggedSet(s, `${label}.sets[${si}]`)) : [];
          if (!sets.length) throw new ToolError(`${label}: add_exercise on a logged workout needs sets: [{ reps, weightKg }].`);
          const block = normaliseHistoryEntry({ blocks: [{ exerciseId: info.id, sets }] }).blocks[0];
          const at = op.position == null ? list.length : Math.max(0, Math.min(list.length, Number(op.position) || 0));
          list.splice(at, 0, block);
        } else {
          const block = buildPlannedBlock(store, op, i);
          const at = op.position == null ? list.length : Math.max(0, Math.min(list.length, Number(op.position) || 0));
          list.splice(at, 0, block);
        }
        break;
      }
      case 'remove_exercise': {
        const at = findBlockIndex(list, op.exerciseId);
        if (at < 0) throw new ToolError(`${label}: exercise "${op.exerciseId}" is not in this workout.`);
        list.splice(at, 1);
        break;
      }
      case 'replace_exercise': {
        const at = findBlockIndex(list, op.exerciseId);
        if (at < 0) throw new ToolError(`${label}: exercise "${op.exerciseId}" is not in this workout.`);
        const info = requireExercise(store, op.replacementId || op.with);
        list[at] = { ...list[at], exerciseId: info.id };
        break;
      }
      case 'move_exercise': {
        const at = findBlockIndex(list, op.exerciseId);
        if (at < 0) throw new ToolError(`${label}: exercise "${op.exerciseId}" is not in this workout.`);
        const [block] = list.splice(at, 1);
        const to = Math.max(0, Math.min(list.length, Number(op.toIndex) || 0));
        list.splice(to, 0, block);
        break;
      }
      case 'update_exercise': {
        const at = findBlockIndex(list, op.exerciseId);
        if (at < 0) throw new ToolError(`${label}: exercise "${op.exerciseId}" is not in this workout.`);
        if (source === 'history') throw new ToolError(`${label}: update_exercise applies to scheduled sessions; edit logged sets with update_set.`);
        const merged = { ...list[at], ...op };
        delete merged.op;
        list[at] = buildPlannedBlock(store, merged, i);
        break;
      }
      case 'add_set': {
        if (source !== 'history') throw new ToolError(`${label}: add_set applies to logged workouts; edit scheduled prescriptions with update_exercise.`);
        const at = findBlockIndex(list, op.exerciseId);
        if (at < 0) throw new ToolError(`${label}: exercise "${op.exerciseId}" is not in this workout.`);
        const set = buildLoggedSet(op.set || op, `${label}.set`);
        list[at] = { ...list[at], sets: [...(list[at].sets || []), set] };
        break;
      }
      case 'update_set': {
        if (source !== 'history') throw new ToolError(`${label}: update_set applies to logged workouts.`);
        const at = findBlockIndex(list, op.exerciseId);
        if (at < 0) throw new ToolError(`${label}: exercise "${op.exerciseId}" is not in this workout.`);
        const sets = [...(list[at].sets || [])];
        const idx = Number(op.index);
        if (!Number.isInteger(idx) || idx < 0 || idx >= sets.length) throw new ToolError(`${label}: set index ${op.index} is out of range (0–${sets.length - 1}).`);
        const current = sets[idx];
        const patch = { ...current };
        for (const field of ['reps', 'weightKg', 'rpe', 'failed', 'skipped', 'assistedKg', 'rom', 'tempo', 'side', 'pain']) {
          if (op[field] !== undefined) patch[field] = op[field];
        }
        if (op.skipped === true) patch.completed = false;
        else if (op.skipped === false && current.skipped) patch.completed = true;
        const rebuilt = buildLoggedSet(patch, `${label}.set`);
        sets[idx] = { ...current, ...rebuilt };
        list[at] = { ...list[at], sets };
        break;
      }
      case 'remove_set': {
        if (source !== 'history') throw new ToolError(`${label}: remove_set applies to logged workouts.`);
        const at = findBlockIndex(list, op.exerciseId);
        if (at < 0) throw new ToolError(`${label}: exercise "${op.exerciseId}" is not in this workout.`);
        const sets = [...(list[at].sets || [])];
        const idx = Number(op.index);
        if (!Number.isInteger(idx) || idx < 0 || idx >= sets.length) throw new ToolError(`${label}: set index ${op.index} is out of range (0–${sets.length - 1}).`);
        sets.splice(idx, 1);
        list[at] = { ...list[at], sets };
        break;
      }
      default:
        throw new ToolError(`${label}: unknown op "${op.op}". Supported: add_exercise, remove_exercise, replace_exercise, move_exercise, update_exercise, add_set, update_set, remove_set.`);
    }
  }
  if (args.exercises != null) {
    if (!Array.isArray(args.exercises)) throw new ToolError('exercises must be an array.');
    if (source === 'history') {
      list = args.exercises.map((input, index) => {
        const info = requireExercise(store, input.exerciseId);
        const sets = (Array.isArray(input.sets) ? input.sets : []).map((s, si) => buildLoggedSet(s, `exercises[${index}].sets[${si}]`));
        return normaliseHistoryEntry({ blocks: [{ exerciseId: info.id, sets }] }).blocks[0];
      });
    } else {
      list = args.exercises.map((input, index) => buildPlannedBlock(store, input, index));
    }
  }
  return list;
}

export function editWorkout(store, args = {}, ctx) {
  const id = String(args.id || '').trim();
  if (!id) throw new ToolError('Pass the workout or session id (see list_workouts or get_schedule).');
  const historyRow = liveHistory(store).find((h) => h.id === id);
  if (historyRow) {
    const blocks = applyExerciseOperations({ blocks: historyRow.blocks || [], operations: args.operations, source: 'history', store, args });
    if (!blocks.length) throw new ToolError('A logged workout needs at least one exercise. Use delete_workout to remove the whole session.');
    const nowISO = new Date().toISOString();
    const updated = normaliseHistoryEntry({
      ...historyRow,
      ...(args.title != null ? { title: cleanText(args.title, 80) || historyRow.title } : {}),
      ...(args.note != null ? { note: cleanText(args.note, 2000) } : {}),
      ...(args.dateISO != null ? { dateISO: validDateOrThrow(args.dateISO, 'dateISO', ctx) } : {}),
      blocks,
      savedAt: nowISO,
      finishedAt: nowISO,
    });
    updated.skippedSetsCount = updated.blocks.reduce((n, b) => n + (b.sets || []).filter((s) => s.skipped || s.failed).length, 0);
    updated.exerciseOrder = updated.blocks.map((b) => b.exerciseId);
    const nextStore = { ...store, history: upsertHistoryRow(store.history, updated) };
    return {
      store: nextStore,
      result: { edited: true, source: 'history', ...sessionSummary(store, updated), blocks: updated.blocks.map((b) => ({ exerciseId: b.exerciseId, name: exerciseInfo(store, b.exerciseId)?.name || b.exerciseId, sets: (b.sets || []).map((s, index) => setSummary(s, index)) })) },
    };
  }
  const schedule = store.activeSchedule;
  const session = (schedule?.sessions || []).find((s) => s.id === id);
  if (session) {
    if (session.status === 'done') throw new ToolError(`Session "${id}" is already completed. Edit its logged row with edit_workout using the same id only when it exists in history, or set it back with delete_workout.`);
    const blocks = applyExerciseOperations({ blocks: session.blocks || [], operations: args.operations, source: 'schedule', store, args });
    if (!blocks.length) throw new ToolError('A scheduled workout needs at least one exercise. Use delete_workout to cancel the session.');
    const updated = {
      ...session,
      ...(args.title != null ? { title: cleanText(args.title, 80) || session.title } : {}),
      ...(args.dateISO != null ? { dateISO: validDateOrThrow(args.dateISO, 'dateISO', ctx) } : {}),
      blocks,
    };
    const sessions = (schedule.sessions || []).map((s) => (s.id === id ? updated : s)).sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
    return {
      store: { ...store, activeSchedule: { ...schedule, sessions } },
      result: { edited: true, source: 'schedule', ...scheduledSummary(store, updated) },
    };
  }
  throw new ToolError(`No workout or scheduled session with id "${id}".`);
}

export function moveWorkout(store, args = {}, ctx) {
  const id = String(args.id || args.sessionId || '').trim();
  if (!id) throw new ToolError('Pass the scheduled session id (see get_schedule).');
  const dateISO = validDateOrThrow(args.dateISO, 'dateISO', ctx);
  const schedule = store.activeSchedule;
  const session = (schedule?.sessions || []).find((s) => s.id === id);
  if (!session) throw new ToolError(`No scheduled session with id "${id}". Only planned sessions can be moved.`);
  if (session.status === 'done') throw new ToolError(`Session "${id}" is already completed and cannot be moved.`);
  const clash = (schedule.sessions || []).find((s) => s.id !== id && s.dateISO === dateISO && s.status !== 'done');
  if (clash && !args.allowSameDay) {
    throw new ToolError(`Another planned session (${clash.title || clash.id}) is already on ${dateISO}. Pass allowSameDay: true to keep both, or move that one first.`);
  }
  const moved = { ...session, dateISO, ...(session.dateISO !== dateISO ? { rescheduledFrom: session.dateISO } : {}) };
  const sessions = (schedule.sessions || []).map((s) => (s.id === id ? moved : s)).sort((a, b) => String(a.dateISO).localeCompare(String(b.dateISO)));
  return {
    store: { ...store, activeSchedule: { ...schedule, sessions } },
    result: { moved: true, from: session.dateISO, ...scheduledSummary(store, moved) },
  };
}

function recordLoggedSession(store, { existing = null, sessionSeed = null, blocks, dateISO, title, note, durationMinutes, ctx }) {
  const nowISO = new Date().toISOString();
  const planned = !existing && !sessionSeed && store.activeSchedule ? plannedOn(store.activeSchedule, dateISO) : null;
  const seed = existing || sessionSeed || (planned ? scheduledToHistorySeed(store, planned, ctx) : null);
  const id = seed?.id || makeId('mcp', dateISO);
  const duration = durationMinutes == null ? (seed?.durationMinutes ?? null) : durationMinutes;
  const startedAt = duration != null ? new Date(Date.parse(nowISO) - duration * 60000).toISOString() : seed?.startedAt || null;
  const entry = normaliseHistoryEntry({
    ...(seed || {}),
    id,
    dateISO,
    title: title || seed?.title || 'Logged workout',
    programId: seed?.programId || 'custom',
    programVersion: seed?.programVersion || null,
    week: seed?.week ?? null,
    day: seed?.day ?? null,
    mode: seed?.mode || 'standard',
    durationMinutes: duration,
    startedAt,
    finishedAt: nowISO,
    savedAt: nowISO,
    equipmentSnapshot: store.onboarding?.equipment || seed?.equipmentSnapshot || [],
    noteTags: seed?.noteTags || [],
    note: note != null ? cleanText(note, 2000) : seed?.note || '',
    blocks,
  });
  entry.skippedSetsCount = entry.blocks.reduce((n, b) => n + (b.sets || []).filter((s) => s.skipped || s.failed).length, 0);
  entry.exerciseOrder = entry.blocks.map((b) => b.exerciseId);
  entry.substitutions = entry.blocks.filter((b) => b.substitutionFrom).map((b) => ({ from: b.substitutionFrom, to: b.exerciseId, reason: b.substitutionReason }));
  let activeSchedule = store.activeSchedule;
  if (planned || (activeSchedule?.sessions || []).some((s) => s.id === id && s.status !== 'done')) {
    activeSchedule = { ...activeSchedule, sessions: (activeSchedule.sessions || []).map((s) => (s.id === id ? { ...s, status: 'done' } : s)) };
  }
  const nextStore = { ...store, history: upsertHistoryRow(store.history, entry), activeSchedule };
  return { nextStore, entry };
}

export function logSet(store, args = {}, ctx) {
  const info = requireExercise(store, args.exerciseId);
  const dateISO = validDateOrThrow(args.dateISO, 'dateISO', ctx);
  const set = buildLoggedSet(args, 'set');
  const history = liveHistory(store);
  let seed = null;
  let existing = null;
  const requestedSessionId = args.sessionId ? String(args.sessionId).trim() : '';
  if (requestedSessionId) {
    existing = history.find((h) => h.id === requestedSessionId) || null;
    if (!existing) {
      const scheduled = (store.activeSchedule?.sessions || []).find((s) => s.id === requestedSessionId);
      if (!scheduled) throw new ToolError(`No workout or scheduled session with id "${requestedSessionId}".`);
      seed = scheduledToHistorySeed(store, scheduled, ctx);
    }
  } else {
    const planned = store.activeSchedule ? plannedOn(store.activeSchedule, dateISO) : null;
    if (planned) seed = scheduledToHistorySeed(store, planned, ctx);
    else existing = [...history].filter((h) => h.dateISO === dateISO).sort((a, b) => Date.parse(b.savedAt || 0) - Date.parse(a.savedAt || 0))[0] || null;
  }
  const base = existing || seed || normaliseHistoryEntry({ id: makeId('mcp', dateISO), dateISO, title: 'Logged workout', programId: 'custom', blocks: [], savedAt: new Date().toISOString() });
  const blocks = (base.blocks || []).map((b) => ({ ...b, sets: (b.sets || []).map((s) => ({ ...s })) }));
  let blockIndex = blocks.findIndex((b) => b.exerciseId === info.id);
  if (blockIndex < 0) {
    blocks.push({ exerciseId: info.id, exerciseOrder: blocks.length, sets: [] });
    blockIndex = blocks.length - 1;
  }
  const sets = [...(blocks[blockIndex].sets || [])];
  if (args.setIndex != null) {
    const idx = Number(args.setIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > sets.length) throw new ToolError(`setIndex ${args.setIndex} is out of range (0–${sets.length}).`);
    if (idx === sets.length) sets.push(set);
    else sets[idx] = { ...sets[idx], ...set };
  } else {
    sets.push(set);
  }
  blocks[blockIndex] = { ...blocks[blockIndex], sets };
  const { nextStore, entry } = recordLoggedSession(store, {
    existing,
    sessionSeed: existing ? null : seed,
    blocks,
    dateISO: existing?.dateISO || seed?.dateISO || dateISO,
    title: args.title || existing?.title || seed?.title || undefined,
    note: args.note != null ? args.note : existing?.note,
    durationMinutes: args.durationMinutes != null ? Number(args.durationMinutes) : existing?.durationMinutes ?? null,
    ctx,
  });
  const prs = sessionPrs(nextStore.history, entry.id)
    .filter((pr) => pr.exerciseId === info.id)
    .map((pr) => ({ exerciseId: pr.exerciseId, band: pr.band, weightKg: pr.kg, reps: pr.reps, previousKg: pr.previousKg }));
  const summary = sessionSummary(nextStore, entry);
  return {
    store: nextStore,
    result: {
      logged: true,
      sessionId: entry.id,
      dateISO: entry.dateISO,
      exercise: { id: info.id, name: info.name, muscle: info.muscle },
      set: setSummary(set, sets.length - 1),
      pr: prs[0] || null,
      session: { totalSets: summary.totalSets, performedSets: summary.performedSets, volumeKg: summary.volumeKg, exerciseCount: summary.exerciseCount },
      nextTarget: nextTargetFor(nextStore, info.id),
    },
  };
}

export function logWorkout(store, args = {}, ctx) {
  let dateISO = args.dateISO == null ? null : validDateOrThrow(args.dateISO, 'dateISO', ctx);
  const exercises = Array.isArray(args.exercises) ? args.exercises : [];
  if (!exercises.length) throw new ToolError('Pass exercises: [{ exerciseId, sets: [{ reps, weightKg, rpe }] }].');
  if (exercises.length > 30) throw new ToolError('A workout can hold at most 30 exercises.');
  const blocks = [];
  const seen = new Set();
  exercises.forEach((input, index) => {
    if (!input || typeof input !== 'object') throw new ToolError(`exercises[${index}] must be an object.`);
    const info = requireExercise(store, input.exerciseId);
    if (seen.has(info.id)) throw new ToolError(`Exercise "${info.id}" appears twice — put all its sets in one block.`);
    seen.add(info.id);
    const setsInput = Array.isArray(input.sets) ? input.sets : [];
    if (!setsInput.length) throw new ToolError(`exercises[${index}] (${info.name}) needs at least one set.`);
    const sets = setsInput.map((s, si) => buildLoggedSet(s, `exercises[${index}].sets[${si}]`));
    if (!sets.some((s) => !s.skipped)) throw new ToolError(`exercises[${index}] (${info.name}) has no performed sets — remove it or mark a set with reps.`);
    blocks.push(normaliseHistoryEntry({ blocks: [{ exerciseId: info.id, sets }] }).blocks[0]);
  });
  let durationMinutes = null;
  if (args.durationMinutes != null) {
    const d = Number(args.durationMinutes);
    if (!Number.isFinite(d) || d < 1 || d > 600) throw new ToolError('durationMinutes must be between 1 and 600.');
    durationMinutes = Math.round(d);
  }
  const sessionId = args.sessionId ? String(args.sessionId).trim() : '';
  let seed = null;
  if (sessionId) {
    const existing = liveHistory(store).find((h) => h.id === sessionId);
    if (existing) seed = existing;
    else {
      const scheduled = (store.activeSchedule?.sessions || []).find((s) => s.id === sessionId);
      if (!scheduled) throw new ToolError(`No workout or scheduled session with id "${sessionId}".`);
      seed = scheduledToHistorySeed(store, scheduled, ctx);
    }
  }
  if (dateISO == null) dateISO = validDateOrThrow(seed?.dateISO, 'dateISO', ctx);
  const { nextStore, entry } = recordLoggedSession(store, {
    sessionSeed: seed,
    blocks,
    dateISO,
    title: cleanText(args.title, 80) || undefined,
    note: args.note,
    durationMinutes,
    ctx,
  });
  const prs = sessionPrs(nextStore.history, entry.id).map((pr) => ({
    exerciseId: pr.exerciseId,
    name: exerciseInfo(store, pr.exerciseId)?.name || pr.exerciseId,
    band: pr.band,
    weightKg: pr.kg,
    reps: pr.reps,
    previousKg: pr.previousKg,
  }));
  const summary = sessionSummary(nextStore, entry);
  return {
    store: nextStore,
    result: {
      logged: true,
      sessionId: entry.id,
      dateISO: entry.dateISO,
      title: summary.title,
      volumeKg: summary.volumeKg,
      totalSets: summary.totalSets,
      performedSets: summary.performedSets,
      exercises: summary.exercises,
      prs,
      scheduleMarkedDone: (store.activeSchedule?.sessions || []).some((s) => s.id === entry.id),
      nextTargets: entry.blocks.slice(0, 6).map((b) => ({ exerciseId: b.exerciseId, name: exerciseInfo(store, b.exerciseId)?.name || b.exerciseId, nextTarget: nextTargetFor(nextStore, b.exerciseId) })),
    },
  };
}

export function deleteWorkout(store, args = {}, ctx) {
  const id = String(args.id || '').trim();
  if (!id) throw new ToolError('Pass the workout or session id.');
  const historyRow = liveHistory(store).find((h) => h.id === id) || null;
  const scheduled = (store.activeSchedule?.sessions || []).find((s) => s.id === id) || null;
  if (!historyRow && !scheduled) throw new ToolError(`No workout or scheduled session with id "${id}".`);
  if (args.confirm !== true) {
    throw new ToolError(
      `Deleting is permanent. ${historyRow ? `This removes the logged session from ${historyRow.dateISO}` : 'This removes the planned session from the schedule'}${historyRow && scheduled ? ' and sets the scheduled session back to planned' : ''}. Call delete_workout again with confirm: true to proceed.`,
    );
  }
  let history = store.history || [];
  let activeSchedule = store.activeSchedule;
  let removedFrom = [];
  let tombstones = store.tombstones || [];
  if (historyRow) {
    history = history.filter((h) => h.id !== id);
    removedFrom.push('history');
    const tombstone = makeTombstone('sessions', id);
    tombstones = [...tombstones.filter((t) => t.id !== tombstone.id), tombstone];
  }
  if (scheduled) {
    if (args.removeFromSchedule === true || !historyRow) {
      activeSchedule = { ...activeSchedule, sessions: (activeSchedule.sessions || []).filter((s) => s.id !== id) };
      removedFrom.push('schedule');
    } else if (historyRow && scheduled.status === 'done') {
      activeSchedule = { ...activeSchedule, sessions: (activeSchedule.sessions || []).map((s) => (s.id === id ? { ...s, status: 'planned' } : s)) };
      removedFrom.push('schedule-status-reset');
    }
  }
  return {
    store: { ...store, history, activeSchedule, tombstones },
    result: { deleted: true, id, removedFrom, today: ctx.today },
  };
}

export function updateTrainingSetup(store, args = {}, ctx) {
  const onboarding = { ...(store.onboarding || {}) };
  const preferences = { ...(store.preferences || {}) };
  const changes = [];
  if (args.goal != null) {
    if (!GOALS.some((g) => g.id === args.goal)) throw new ToolError(`goal must be one of: ${GOALS.map((g) => g.id).join(', ')}.`);
    onboarding.goal = args.goal;
    changes.push('goal');
  }
  if (args.level != null) {
    if (!LEVELS.includes(args.level)) throw new ToolError(`level must be one of: ${LEVELS.join(', ')}.`);
    onboarding.level = args.level;
    changes.push('level');
  }
  if (args.location != null) {
    if (!LOCATIONS.some((l) => l.id === args.location)) throw new ToolError(`location must be one of: ${LOCATIONS.map((l) => l.id).join(', ')}.`);
    onboarding.location = args.location;
    changes.push('location');
  }
  if (args.daysPerWeek != null) {
    const d = Number(args.daysPerWeek);
    if (!Number.isInteger(d) || d < 1 || d > 7) throw new ToolError('daysPerWeek must be a whole number between 1 and 7.');
    onboarding.daysPerWeek = d;
    changes.push('daysPerWeek');
  }
  if (args.availableMinutes != null) {
    const m = Number(args.availableMinutes);
    if (!Number.isFinite(m) || m < 10 || m > 300) throw new ToolError('availableMinutes must be between 10 and 300.');
    onboarding.availableMinutes = Math.round(m);
    changes.push('availableMinutes');
  }
  if (args.equipment != null) {
    if (!Array.isArray(args.equipment)) throw new ToolError('equipment must be an array of equipment ids.');
    const valid = new Set(EQUIPMENT.map((e) => e.id));
    const list = [...new Set(args.equipment.map(String))];
    const bad = list.filter((id) => !valid.has(id));
    if (bad.length) throw new ToolError(`Unknown equipment: ${bad.join(', ')}. Valid: ${[...valid].join(', ')}.`);
    onboarding.equipment = list;
    changes.push('equipment');
  }
  for (const field of ['preferredExerciseIds', 'dislikedExerciseIds']) {
    if (args[field] != null) {
      if (!Array.isArray(args[field])) throw new ToolError(`${field} must be an array of exercise ids.`);
      const ids = [...new Set(args[field].map(String))];
      for (const id of ids) requireExercise(store, id);
      onboarding[field] = ids;
      changes.push(field);
    }
  }
  if (args.units != null) {
    if (!['kg', 'lb'].includes(args.units)) throw new ToolError('units must be "kg" or "lb".');
    preferences.units = args.units;
    changes.push('units');
  }
  if (args.experience != null) {
    if (!EXPERIENCE_LEVELS.includes(args.experience)) throw new ToolError(`experience must be one of: ${EXPERIENCE_LEVELS.join(', ')}.`);
    preferences.experience = args.experience;
    changes.push('experience');
  }
  if (!changes.length) throw new ToolError('Pass at least one field to change: goal, level, location, daysPerWeek, availableMinutes, equipment, preferredExerciseIds, dislikedExerciseIds, units, experience.');
  const nextOnboarding = store.onboarding || { goal: 'general', equipment: ['bodyweight'], location: 'home', level: 'Beginner', daysPerWeek: 3 };
  return {
    store: { ...store, onboarding: { ...nextOnboarding, ...onboarding }, preferences },
    result: { updated: true, changes, onboarding: { ...nextOnboarding, ...onboarding }, preferences: { units: preferences.units, experience: preferences.experience || 'standard' } },
  };
}

export const TAXONOMY_INFO = TAXONOMY;
export { has3d, threeDIdFor };
