// strongCsvImport.js — Strong's own data-export CSV → Arise sessions.
//
// Strong (Settings → Export Strong Data on iOS, Export Data on Android)
// writes ONE ROW PER SET:
//   Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,
//   Seconds,Notes,Workout Notes,RPE
// Set Order is `W` (warm-up), `D` (drop set) or the 1-based working-set
// number. Every row of one workout repeats the same Date / Workout Name /
// Duration. Strong does not accept its own CSV back; this is the road in
// for people leaving Strong, mirroring the Hevy importer (hevyCsvImport.js).
//
// Units are the trap: newer exports label the column `Weight (kg)` or
// `Weight (lbs)`; older ones say plain `Weight` and the unit is whatever
// Strong happened to be set to. We never guess. A labelled column converts
// directly; an unlabelled one reports `needsUnitChoice` and applies nothing
// until the user says which unit their Strong used.
//
// Warm-up rows are left out and counted (a warm-up logged in another app
// would otherwise fake a low working load here). Drop sets are kept and
// marked. Distance/timed-only rows (cardio placeholders with no reps or
// load) are skipped and counted. Unknown exercise names are reported,
// never guessed. Local-only: parses text the user picked.

import { parseCsvRecords, resolveHevyExercise, hevyDate, stableImportId } from './hevyCsvImport.js';
import { parseDateOnlyUTC } from './dateOnly.js';

// Strong exercise title → Arise id for the common names the shared token
// matcher cannot settle (bare names whose library entry carries equipment
// words, or whose Strong wording differs). Only unambiguous defaults:
// Arise's generic ids are the barbell lift for squat/bench/press/deadlift,
// so "Bent Over Row" lands on the barbell row. Ambiguous bare names
// ("Chest Fly", "Shoulder Press") stay unmapped and are reported.
export const STRONG_EXERCISE_MAP = Object.freeze({
  'leg press': 'leg-press',
  'bent over row': 'barbell-row',
  'seated row': 'cable-row',
  'cable row': 'cable-row',
  'tricep pushdown': 'tricep-pushdown',
  'triceps pushdown': 'tricep-pushdown',
  'shrug': 'shrug',
  'lunge': 'lunge',
  'machine fly': 'machine-fly',
  'reverse fly': 'rear-delt-fly',
  'bicep curl': 'bicep-curl',
  'lying leg curl': 'lying-leg-curl',
  'ab crunch': 'crunch',
  'mountain climbers': 'mountain-climber',
});

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Strong name → Arise id (or null). Curated map first, then the shared Hevy matcher. */
export function resolveStrongExercise(title, byId = null){
  const id = STRONG_EXERCISE_MAP[norm(title)];
  if(id) return !byId || byId[id] ? id : null;
  return resolveHevyExercise(title, byId);
}

function headerCols(text){
  const head = String(text || '').replace(/^﻿/, '').split(/\r?\n/, 1)[0] || '';
  return head.split(',').map(c => c.replace(/"/g, '').trim().toLowerCase());
}

/** True when the header row is Strong's export format. */
export function isStrongCsv(text){
  const cols = headerCols(text);
  return cols.includes('date') && cols.includes('exercise name') && (cols.includes('set order') || cols.includes('workout name'));
}

/** Unit declared by the weight column header (`Weight (kg)` / `Weight (lbs)`), else null. */
export function declaredWeightUnit(cols){
  const w = cols.find(c => c.startsWith('weight'));
  if(!w) return null;
  if(/kilogram|\bkg/.test(w)) return 'kg';
  if(/pound|\blbs?\b/.test(w)) return 'lb';
  return null;
}

/**
 * Strong dates: "2026-10-23 18:51:52" (the usual export), the textual forms
 * hevyDate handles, plus numeric d/m/Y or m/d/Y. Calendar day as written,
 * no timezone shift; a component above 12 can only be the day, otherwise
 * day-first (the same rule the generic importer uses). Impossible dates
 * are rejected here rather than dropped later by the store's date gate.
 */
export function strongDate(v){
  const iso = hevyDate(v);
  if(iso) return iso;
  const m = String(v || '').trim().match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if(!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  const day = b > 12 ? b : a;
  const month = day === a ? b : a;
  const built = `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return Number.isFinite(parseDateOnlyUTC(built)) ? built : null;
}

/** Strong session duration tokens ("2h 38m", "45m", "1h") → minutes, else null. */
export function parseStrongDuration(v){
  const s = String(v || '').trim().toLowerCase();
  const h = s.match(/(\d+(?:\.\d+)?)\s*h/);
  const m = s.match(/(\d+)\s*m/);
  if(!h && !m) return null;
  const mins = Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
  return mins > 0 ? mins : null;
}

const num = (v) => { const n = Number(String(v ?? '').replace(',', '.').trim()); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };
const toKg = (w, unit) => unit === 'lb' ? Math.round(w * 0.45359237 * 10) / 10 : w;

/**
 * Parse a Strong export.
 * @returns {{ rows: Array, unmappedExercises: string[], skipped: number, totalRows: number,
 *   warmupsDropped: number, workouts: number, source: 'strong',
 *   weightUnit: 'kg'|'lb'|null, weightUnitSource: 'header'|'user'|null, needsUnitChoice: boolean }}
 * When the weight column carries no unit and the caller supplied none, rows
 * come back empty with needsUnitChoice set: re-parse with weightUnit 'kg'|'lb'.
 */
export function parseStrongCsv(text, { byId = null, weightUnit = null } = {}){
  const records = parseCsvRecords(text);
  const empty = { rows: [], unmappedExercises: [], skipped: 0, totalRows: 0, warmupsDropped: 0, workouts: 0, source: 'strong', weightUnit: null, weightUnitSource: null, needsUnitChoice: false };
  if(records.length < 2) return empty;
  const head = records[0].map(c => c.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  const iDate = col('date'), iName = col('workout name'), iDur = col('duration'), iEx = col('exercise name');
  const iOrder = col('set order'), iReps = col('reps'), iNotes = col('notes'), iWNotes = col('workout notes'), iRpe = col('rpe');
  const iWeight = head.findIndex(c => c.startsWith('weight'));
  if(iDate < 0 || iEx < 0) return empty;
  const declared = declaredWeightUnit(head);
  const chosen = weightUnit === 'lb' ? 'lb' : weightUnit === 'kg' ? 'kg' : null;
  const unit = declared || chosen;
  const groups = new Map(); // Date cell|Workout Name (in file order) → row
  const unmapped = new Set();
  let skipped = 0, warmups = 0, sawWeight = false;
  for(const cells of records.slice(1)){
    const exTitle = (cells[iEx] || '').trim();
    const dateCell = (cells[iDate] || '').trim();
    const dateISO = strongDate(dateCell);
    if(!exTitle || !dateISO){ skipped++; continue; }
    const order = norm(iOrder >= 0 ? cells[iOrder] : '');
    if(order === 'w' || order.startsWith('warm')){ warmups++; continue; }
    const exerciseId = resolveStrongExercise(exTitle, byId);
    if(!exerciseId){ unmapped.add(exTitle); skipped++; continue; }
    const rawWeight = iWeight >= 0 ? num(cells[iWeight]) : null;
    if(rawWeight != null) sawWeight = true;
    const weightKg = rawWeight == null ? null : toKg(rawWeight, unit || 'kg');
    const reps = iReps >= 0 ? num(cells[iReps]) : null;
    if(!(reps > 0) && !(weightKg > 0)){ skipped++; continue; } // timed/distance-only rows (Strong writes reps 0 there)
    const rpeNum = iRpe >= 0 ? num(cells[iRpe]) : null;
    const title = iName >= 0 ? (cells[iName] || '').trim() : '';
    const workoutKey = `${dateCell}|${title}`;
    const groupKey = `${workoutKey}|${exerciseId}`;
    let group = groups.get(groupKey);
    if(!group){
      group = { dateISO, exerciseId, title, workoutKey, source: 'strong', workoutNotes: '', durationMinutes: null, setNotes: [], sets: [] };
      groups.set(groupKey, group);
    }
    if(!group.workoutNotes && iWNotes >= 0) group.workoutNotes = (cells[iWNotes] || '').trim();
    if(group.durationMinutes == null && iDur >= 0) group.durationMinutes = parseStrongDuration(cells[iDur]);
    const note = iNotes >= 0 ? (cells[iNotes] || '').trim() : '';
    if(note) group.setNotes.push({ exercise: exTitle, note });
    group.sets.push({ reps, weightKg, rpe: rpeNum == null ? '' : String(rpeNum), ...(order === 'd' || order.startsWith('drop') ? { setType: 'drop' } : {}) });
  }
  const base = {
    unmappedExercises: [...unmapped], skipped, totalRows: records.length - 1,
    warmupsDropped: warmups, workouts: new Set([...groups.values()].map(g => g.workoutKey)).size, source: 'strong',
  };
  if(!declared && !chosen && sawWeight){
    return { ...base, rows: [], weightUnit: null, weightUnitSource: null, needsUnitChoice: true };
  }
  return {
    ...base, rows: [...groups.values()], weightUnit: unit,
    weightUnitSource: declared ? 'header' : chosen ? 'user' : null, needsUnitChoice: false,
  };
}

/** Rows from parseStrongCsv → Arise history entries: one per real Strong workout, titled as in Strong. */
export function strongRowsToHistory(rows){
  const byWorkout = new Map();
  for(const r of rows){
    if(!byWorkout.has(r.workoutKey)) byWorkout.set(r.workoutKey, { dateISO: r.dateISO, title: r.title, rows: [] });
    byWorkout.get(r.workoutKey).rows.push(r);
  }
  return [...byWorkout.values()].sort((a, b) => a.dateISO.localeCompare(b.dateISO)).map(w => {
    const workoutNotes = w.rows.map(r => r.workoutNotes || '').find(Boolean) || '';
    const seen = new Set(), noteParts = workoutNotes ? [workoutNotes] : [];
    for(const r of w.rows) for(const sn of (r.setNotes || [])){
      const line = `${sn.exercise}: ${sn.note}`;
      if(!seen.has(line)){ seen.add(line); noteParts.push(line); }
    }
    const durationMinutes = w.rows.map(r => r.durationMinutes).find(v => v != null) ?? null;
    return {
      id: stableImportId('strong', w.dateISO, [w.rows[0].workoutKey, w.rows.map(r => [r.exerciseId, r.sets])]),
      dateISO: w.dateISO,
      title: w.title ? `${w.title} (Strong)` : 'Imported from Strong',
      blocks: w.rows.map(r => ({
        exerciseId: r.exerciseId,
        sets: r.sets.map(s => ({ weightKg: s.weightKg ?? 0, reps: s.reps ?? '', completed: true, rpe: s.rpe || '', ...(s.setType ? { setType: s.setType } : {}) })),
      })),
      note: (noteParts.join('\n') || 'Imported from Strong CSV').slice(0, 1000),
      ...(durationMinutes != null ? { durationMinutes } : {}),
    };
  });
}
