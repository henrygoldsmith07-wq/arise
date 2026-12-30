import { getCachedStore, setCachedStore, isCleared, isStorageHydrated, resetHydratedCache } from './storage.js';
import { ensureStudyParticipantId, generateStudyParticipantId } from './studyIdentity.js';
import { parseReps, e1rm } from './trainingMath.js';

const KEY = 'arise.store.v1';
const CORRUPT_KEY = 'arise.store.v1.corrupt';
export const STORE_SCHEMA_VERSION = 9;

// structuredClone is Chrome 98 / Safari 15.4 / Firefox 94; the build targets
// ES2020 (Chrome 80+, Safari 14+, Firefox 74+), so fall back to a JSON copy
// for the plain-data DEFAULT store — the same guard storage.js/export.js use.
const clone = (value)=> typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));

// Valid Today-hero start modes (see lib/workoutMode.js). Duplicated as a Set
// here so store.js stays dependency-free in the boot path.
const WORKOUT_MODES_SET = new Set(['standard', 'short', 'guided']);

const DEFAULT = {
  version: STORE_SCHEMA_VERSION,
  onboarding: null, // { goal, equipment:[], location, level, daysPerWeek, availableMinutes, preferredExerciseIds:[], dislikedExerciseIds:[], plateConfig? }
  activeSchedule: null, // { programId, startDateISO, sessions:[{id,dateISO,status,blocks,...}] }
  activeWorkout: null, // recoverable runner draft: { session, blocks, note, noteTags, restEndsAt, restLabel, updatedAt }
  eventHistory: [], // canonical consent-gated product-event ledger; persisted in IndexedDB
  healthSummary: null, // optional user-approved health-platform summary
  history: [], // completed sessions: see normaliseHistoryEntry for full shape
  archivedHistory: [], // sessions moved to the IndexedDB archive store: same shape as history, disjoint by id, fully portable (backup/sync/snapshot)
  gymPrefs: null, // portable Gym Mode behaviour: { restPresets:{exerciseId:sec}, restPresetUpdatedAt:{exerciseId:ISO}, setupNotes:{exerciseId:{seat,pin,grip,angle,note,updatedAt}}, updatedAt?:ISO, focusDefault?:bool }
  // theme null follows OS; telemetry null = prompt. `accessibility` drives the
  // opt-in root classes le-studio.css already defines (large-text, high-contrast,
  // reduce-motion) — independent of the OS-level media queries.
  preferences: { units: 'kg', theme: null, syncEnabled: false, telemetryEnabled: null, pulseEnabled: false, healthSummaryEnabled: false, autoRest: true, soundCues: true, voiceCoach: false, voiceRate: 1, experience: 'standard', accessibility: { largeText: false, highContrast: false, reduceMotion: false } },
  readinessLog: [], // [{ dateISO, score, sleep, soreness, motivation }]
  programHistory: [], // [{ programId, version, startDateISO, endDateISO }]
  customTemplates: [], // user-created templates: { id, isCustom:true, version, program:{...}, deletedAt? , ... }
  experiments: [], // training experiments (trainingExperiments.js): { id, createdAtISO, status, name, question, metric, result, ... }
  // Deletion tombstones for sync: { id:'entity:refId', entity, refId, deletedAt, deviceId }.
  // Soft-deleted rows keep their data locally; the tombstone tells other
  // devices (when sync lands) that the deletion should win over their copy.
  tombstones: [],
  // Pseudonymous study identity (studyIdentity.js): generated once per
  // installation, travels inside every export, and lets the field study tell
  // "one person, ten weekly exports" apart from ten people.
  studyParticipantId: generateStudyParticipantId(),
  // Randomised trial enrollment (studyEnrollment.js): null until the user
  // opts in via measurement consent and starts a treated programme.
  studyEnrollment: null,
  // Study lifecycle (participation.js): 'withdrawn' after leaving the study.
  // Withdrawal stops NEW treatment (arm assignments stop being honoured) but
  // deliberately preserves already-observed history unless the user deletes
  // it explicitly — deletion is its own action, never a side effect.
  studyStatus: null,
  studyStatusChangedAtISO: null,
};

export function loadStore(){
  // Hydrated IndexedDB cache is authoritative once present; migrations and
  // default-filling still run so callers see the identical shape.
  const cached = getCachedStore();
  if(cached){
    let j = { ...cached };
    j = runMigrations(j);
    if(!j.history) j.history=[];
    if(!Array.isArray(j.archivedHistory)) j.archivedHistory=[];
    if(j.gymPrefs === undefined) j.gymPrefs = null;
    if(!j.readinessLog) j.readinessLog=[];
    if(!j.programHistory) j.programHistory=[];
    if(j.activeWorkout === undefined) j.activeWorkout = null;
    if(j.eventHistory === undefined) j.eventHistory=[];
    if(j.healthSummary === undefined) j.healthSummary=null;
    ensureStudyParticipantId(j); // keep the per-installation study identity stable
    if(j.studyEnrollment === undefined) j.studyEnrollment=null;
    if(j.studyStatus === undefined) j.studyStatus=null;
    j.history = normaliseHistory(j.history);
    return { ...clone(DEFAULT), ...j };
  }
  try{
    const raw = localStorage.getItem(KEY);
    if(!raw) return clone(DEFAULT);
    let j = JSON.parse(raw);
    j = runMigrations(j);
    if(!j.history) j.history=[];
    if(!j.readinessLog) j.readinessLog=[];
    if(!j.programHistory) j.programHistory=[];
    if(j.activeWorkout === undefined) j.activeWorkout = null;
    if(j.eventHistory === undefined) j.eventHistory=[];
    if(j.healthSummary === undefined) j.healthSummary=null;
    ensureStudyParticipantId(j); // keep the per-installation study identity stable
    if(j.studyEnrollment === undefined) j.studyEnrollment=null;
    if(j.studyStatus === undefined) j.studyStatus=null;
    j.history = normaliseHistory(j.history);
    return { ...clone(DEFAULT), ...j };
  }catch{
    // Never silently destroy unreadable data: quarantine the raw payload so a
    // truncated write or failed migration stays recoverable instead of being
    // overwritten by the next saveStore(DEFAULT).
    try{
      const raw = localStorage.getItem(KEY);
      if(raw) localStorage.setItem(CORRUPT_KEY, raw);
    }catch{}
    return clone(DEFAULT);
  }
}

export function saveStore(s, persistenceOptions = null){
  // A completed wipe (demo exit, account deletion) wins over any in-flight
  // app save: once `cleared` is set, nothing may resurrect the old payload
  // through the legacy localStorage fallback below.
  if(isCleared()) return true;
  // Once hydrated, IndexedDB is canonical: cache + async persist. The legacy
  // localStorage copy is demoted to a pointer + paint-critical preferences.
  if(isStorageHydrated()){
    try{ setCachedStore(s, persistenceOptions || undefined); return true; }catch{ return false; }
  }
  try{ localStorage.setItem(KEY, JSON.stringify(s)); return true; }
  catch{ return false; }
}

function historyTimestamp(entry){
  const saved = Date.parse(entry?.savedAt || '');
  if(Number.isFinite(saved)) return saved;
  const date = Date.parse(`${entry?.dateISO || ''}T00:00:00Z`);
  return Number.isFinite(date) ? date : 0;
}

// History is keyed by scheduled session id. Retrying a save or importing an
// edited copy should replace that row, not create a second completion that
// inflates adherence and feeds duplicate evidence into progression.
export function upsertHistory(history = [], entry = null){
  if(!entry) return normaliseHistory(history);
  const existing = (history || []).find(item=> item?.id && item.id === entry.id);
  const winner = !existing || historyTimestamp(entry) >= historyTimestamp(existing) ? entry : existing;
  const without = (history || []).filter(item=> !entry.id || item?.id !== entry.id);
  return [...without, winner].sort((a, b)=> String(a?.dateISO || '').localeCompare(String(b?.dateISO || '')) || historyTimestamp(a) - historyTimestamp(b));
}

// Union of user-created templates by id; the newer updatedAtISO wins. Used by
// export merge and sync so a template edited anywhere survives everywhere.
export function mergeCustomTemplates(a = [], b = []){
  const byId = new Map();
  const tsOf = t => Date.parse(t?.updatedAtISO || '') || 0;
  for(const t of [...(a || []), ...(b || [])]){
    if(!t?.id) continue;
    const existing = byId.get(t.id);
    if(!existing || tsOf(t) >= tsOf(existing)) byId.set(t.id, t);
  }
  return [...byId.values()];
}
export function normaliseHistoryEntry(entry){
  if(!entry || typeof entry !== 'object') return entry;
  const out = { ...entry };
  if(!Array.isArray(out.blocks)) out.blocks = [];
  out.blocks = out.blocks.map((block, index)=> {
    if(!block || typeof block !== 'object') return block;
    const b = { ...block };
    if(b.exerciseOrder == null) b.exerciseOrder = index;
    if(!Array.isArray(b.sets)) b.sets = [];
    b.sets = b.sets.map(set=> {
      if(!set || typeof set !== 'object') return set;
      const s = { ...set };
      if(s.side == null) s.side = null;
      if(s.rom == null) s.rom = null;
      if(s.assistedKg == null) s.assistedKg = null;
      if(s.tempo == null) s.tempo = null;
      if(s.rpe == null) s.rpe = '';
      if(s.reps == null) s.reps = '';
      if(s.weightKg == null) s.weightKg = '';
      if(s.failed == null) s.failed = false;
      if(s.skipped == null) s.skipped = false;
      if(s.pain == null) s.pain = false;
      // A set with no completed flag is performed unless it was skipped or
      // failed — defaulting skipped to false above used to give a failed set
      // completed:true, the one flag every performed-set reader trusts.
      if(s.completed == null) s.completed = !s.skipped && !s.failed;
      return s;
    });
    if(b.substitutionFrom == null) b.substitutionFrom = null;
    if(b.substitutionReason == null) b.substitutionReason = null;
    if(b.equipment == null) b.equipment = null;
    return b;
  });
  if(out.durationMinutes == null) out.durationMinutes = null;
  if(out.startedAt == null) out.startedAt = null;
  if(out.finishedAt == null) out.finishedAt = out.savedAt || null;
  if(out.equipmentSnapshot == null) out.equipmentSnapshot = out.equipment || out.availableEquipment || null;
  if(out.programVersion == null) out.programVersion = out.version || null;
  if(out.templateVersion == null) out.templateVersion = null;
  if(out.mode == null) out.mode = 'standard';
  if(out.noteTags == null) out.noteTags = [];
  if(out.painDiscomfort == null) out.painDiscomfort = Array.isArray(out.noteTags) ? out.noteTags.includes('pain-discomfort') : false;
  if(out.substitutions == null) out.substitutions = out.blocks.filter(b=> b?.substitutionFrom).map(b=> ({ from: b.substitutionFrom, to: b.exerciseId, reason: b.substitutionReason }));
  if(out.skippedSetsCount == null) out.skippedSetsCount = out.blocks.reduce((n,b)=> n + (b.sets||[]).filter(s=> s.skipped || s.failed).length, 0);
  if(out.exerciseOrder == null) out.exerciseOrder = out.blocks.map(b=> b.exerciseId);
  return out;
}

export function normaliseHistory(history = []){
  // Per-entry resilience: one malformed row (e.g. a null block from an edited
  // backup) must cost that row only — not the whole history. The raw payload is
  // quarantined by the caller before normalisation ever runs.
  const normalised = [];
  for(const entry of Array.isArray(history) ? history : []){
    if(!entry || typeof entry !== 'object') continue; // null rows cost nothing
    try{ normalised.push(normaliseHistoryEntry(entry)); }
    catch{ /* drop the unreadable entry, keep the rest */ }
  }
  const byId = new Map();
  const loose = [];
  for(const entry of normalised || []){
    if(!entry?.id){ loose.push(entry); continue; }
    const existing = byId.get(entry.id);
    if(!existing || historyTimestamp(entry) >= historyTimestamp(existing)) byId.set(entry.id, entry);
  }
  return [...loose, ...byId.values()].sort((a, b)=> String(a?.dateISO || '').localeCompare(String(b?.dateISO || '')) || historyTimestamp(a) - historyTimestamp(b));
}

// Deletion must cover EVERY canonical location. Clearing only localStorage
// left the IndexedDB stores intact, so a deleted account silently
// resurrected on the next boot when hydration found the IDB payload.
export async function clearStore(){
  try{ localStorage.removeItem(KEY); }catch{}
  try{ localStorage.removeItem('arise.store.v1.pointer'); }catch{}
  try{ localStorage.removeItem('arise.store.v1.pre-idb-backup'); }catch{}
  try{ localStorage.removeItem('arise.store.v1.corrupt'); }catch{}
  try{
    const { idbClearStore, STORES: IDB_STORES } = await import('./idb.js');
    for(const store of IDB_STORES) await idbClearStore(store);
  }catch{}
  resetHydratedCache();
}

export function runMigrations(raw){
  // Hostile/empty input (null, primitives, an evicted or hand-mangled payload)
  // migrates to a valid default store rather than crashing the boot path.
  if(!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
  let j=raw;
  if(!j.version || j.version < 1) j = { ...j, version: 1 };
  if(j.version === 1){
    if(!j.preferences) j.preferences={ units:'kg', theme:null, syncEnabled:false, telemetryEnabled:null, pulseEnabled:false, healthSummaryEnabled:false };
    else {
      if(j.preferences.syncEnabled==null) j.preferences.syncEnabled=false;
      if(j.preferences.telemetryEnabled==null) j.preferences.telemetryEnabled=null;
      if(j.preferences.pulseEnabled==null) j.preferences.pulseEnabled=false;
      if(j.preferences.healthSummaryEnabled==null) j.preferences.healthSummaryEnabled=false;
    }
    if(!j.readinessLog) j.readinessLog=[];
    if(!j.programHistory) j.programHistory=[];
    j.version = 2;
  }
  if(j.version === 2){
    // v2 -> v3: normalise set shapes (side/rom/assistedKg/tempo)
    if(j.history){
      for(const h of j.history) for(const b of h.blocks||[]) for(const s of b.sets||[]){
        if(s.side==null) s.side = null;
        if(s.rom==null) s.rom = null;
        if(s.assistedKg==null) s.assistedKg = null;
        if(s.tempo==null) s.tempo = null;
      }
    }
    if(!j.readinessLog) j.readinessLog=[];
    if(j.preferences && j.preferences.telemetryEnabled===undefined) j.preferences.telemetryEnabled=null;
    j.version = 3;
  }
  if(j.version === 3){
    // v3 -> v4: durable event/health fields and explicit optional integration consent.
    if(j.activeWorkout === undefined) j.activeWorkout = null;
    if(j.eventHistory === undefined) j.eventHistory=[];
    if(j.healthSummary === undefined) j.healthSummary=null;
    if(!j.preferences) j.preferences={};
    if(j.preferences.healthSummaryEnabled==null) j.preferences.healthSummaryEnabled=false;
    j.version = 4;
  }
  if(j.version === 4){
    // v4 -> v5: real-history capture (duration, equipment snapshot, substitutions, pain flags, programme versions)
    if(j.history){
      for(const h of j.history) {
        const normalised = normaliseHistoryEntry(h);
        Object.assign(h, normalised);
      }
    }
    j.version = 5;
  }
  if(j.version === 5){
    // v5 -> v6: auto rest timer preference (default on — matches prior behaviour).
    if(!j.preferences) j.preferences={};
    if(j.preferences.autoRest==null) j.preferences.autoRest=true;
    j.version = 6;
  }
  if(j.version === 6){
    // v6 -> v7: guided-mode sound cues preference (default on — cues only play
    // inside the guided runner, so prior behaviour is unchanged).
    if(!j.preferences) j.preferences={};
    if(j.preferences.soundCues==null) j.preferences.soundCues=true;
    j.version = 7;
  }
  if(j.version === 7){
    // v7 -> v8: guided-mode voice coach (default OFF — speech is intrusive, so
    // it is strictly opt-in).
    if(!j.preferences) j.preferences={};
    if(j.preferences.voiceCoach==null) j.preferences.voiceCoach=false;
    j.version = 8;
  }
  if(j.version === 8){
    // v8 -> v9: voice coach speech rate (default 1× — the Web Speech default).
    if(!j.preferences) j.preferences={};
    if(j.preferences.voiceRate==null) j.preferences.voiceRate=1;
    j.version = 9;
  }
  if(j.activeWorkout === undefined) j.activeWorkout = null;
  if(j.eventHistory === undefined) j.eventHistory=[];
  if(j.healthSummary === undefined) j.healthSummary=null;
  if(!j.preferences) j.preferences={};
  if(j.preferences.syncEnabled==null) j.preferences.syncEnabled=false;
  if(j.preferences.telemetryEnabled==null) j.preferences.telemetryEnabled=null;
  if(j.preferences.pulseEnabled==null) j.preferences.pulseEnabled=false;
  if(j.preferences.healthSummaryEnabled==null) j.preferences.healthSummaryEnabled=false;
  if(j.preferences.autoRest==null) j.preferences.autoRest=true;  if(j.preferences.soundCues==null) j.preferences.soundCues=true;
  if(j.preferences.voiceCoach==null) j.preferences.voiceCoach=false;
  if(j.preferences.experience==null) j.preferences.experience='standard';
  {
    // Clamp the speech rate to the same range the player enforces, so a
    // hand-edited backup can't produce absurd speech.
    const r = Number(j.preferences.voiceRate);
    j.preferences.voiceRate = Number.isFinite(r) && r >= 0.5 && r <= 2 ? r : 1;
  }
  if(!j.preferences.accessibility || typeof j.preferences.accessibility !== 'object'){
    j.preferences.accessibility = { largeText:false, highContrast:false, reduceMotion:false };
  } else {
    for(const key of ['largeText','highContrast','reduceMotion']){
      j.preferences.accessibility[key] = j.preferences.accessibility[key] === true;
    }
  }
  // Today-hero start-mode preference: absent/legacy/invalid falls back to
  // 'standard' — the hero's dominant CTA never depends on a fresh store.
  if(!WORKOUT_MODES_SET.has(j.preferences.workoutMode)) j.preferences.workoutMode = 'standard';
  if(j.studyStatus === undefined) j.studyStatus=null;
  if(j.studyStatusChangedAtISO === undefined) j.studyStatusChangedAtISO=null;
  if(!Array.isArray(j.customTemplates)) j.customTemplates=[];
  if(!Array.isArray(j.experiments)) j.experiments=[];
  j.history = normaliseHistory(j.history || []);
  // Portable archive + Gym Mode prefs: same normalisation/disjointness as the
  // canonical storage layer so old backups hydrate into the new shape.
  if(!Array.isArray(j.archivedHistory)) j.archivedHistory = [];
  else j.archivedHistory = normaliseHistory(j.archivedHistory);
  if(j.gymPrefs !== null && j.gymPrefs !== undefined && (typeof j.gymPrefs !== 'object' || Array.isArray(j.gymPrefs))) j.gymPrefs = null;
  if(j.gymPrefs && (j.gymPrefs.restPresets == null || typeof j.gymPrefs.restPresets !== 'object')) j.gymPrefs.restPresets = {};
  {
    const liveIds = new Set((j.history || []).map((s) => s?.id).filter(Boolean));
    j.archivedHistory = (j.archivedHistory || []).filter((s) => s?.id && !liveIds.has(s.id));
  }
  return j;
}

// Track readiness over time — the engine consumes `readinessLog`; the logger
// itself is exposed through the readiness UI, not this module.

// Previous-session lookup. Only sets the athlete actually performed count:
// prefilling the next session from a skipped or failed set would suggest a
// load that was never lifted, and the max-effort warning read its RPE.
export function lastExerciseSets(history, exerciseId){
  for(let i = history.length - 1; i >= 0; i--){
    const sess = history[i];
    const block = (sess.blocks || []).find(b => b.exerciseId === exerciseId);
    const sets = (block?.sets || []).filter(s => s && !s.skipped && !s.failed && s.completed !== false);
    if(sets.length) return { dateISO: sess.dateISO, title: sess.title, sets };
  }
  return null;
}

// PRs — with technique/ROM guard (notes that mention rom/depth/assisted invalidate)
export function prsHitBySession(session, priorHistory){
  const priorBest = new Map(); // exerciseId -> { e1rm, note }
  for(const h of priorHistory) for(const b of h.blocks || []) for(const s of b.sets || []){
    const w = Number(s.weightKg), r = parseReps(s.reps);
    if(!(w > 0 && r > 0)) continue;
    const est = e1rm(w, r);
    const prev = priorBest.get(b.exerciseId);
    if(!prev || est > prev.e1rm) priorBest.set(b.exerciseId, { e1rm: est, note: h.note||'' });
  }
  const hits = [];
  for(const b of session.blocks || []) for(const s of b.sets || []){
    const w = Number(s.weightKg), r = parseReps(s.reps);
    if(!(w > 0 && r > 0)) continue;
    const est = e1rm(w, r);
    const prev = priorBest.get(b.exerciseId);
    const priorE1 = prev?.e1rm || 0;
    // ROM/technique guard: if either prior or new note mentions rom/depth/technique, skip
    const combined = `${prev?.note||''} ${session.note||''} ${s.rom||''}`.toLowerCase();
    const techniqueChange = /rom|depth|range|technique|form|paused|tempo|assisted|band|partial/.test(combined);
    if(techniqueChange) continue;
    if(est > priorE1 * 1.02 && est > priorE1 + 0.5) hits.push({ exerciseId: b.exerciseId, e1rm: Math.round(est), weight: w, reps: r, techniqueChange: false });
  }
  const best = new Map();
  for(const h of hits){
    const cur = best.get(h.exerciseId);
    if(!cur || h.e1rm > cur.e1rm) best.set(h.exerciseId, h);
  }
  return [...best.values()].sort((a,b) => b.e1rm - a.e1rm);
}

// Helpers for history-derived stats
export function totalVolumeKg(history){
  let total=0;
  for(const sess of history||[]) for(const b of (sess?.blocks||[])) for(const set of (b?.sets||[])){
    if(!set || set.skipped || set.failed || set.completed === false) continue;
    // assisted reduces effective load (e.g. pull-up with -10kg assist)
    total += (Number(set.reps)||0) * Math.max(0, (Number(set.weightKg)||0) - (Number(set.assistedKg)||0));
  }
  return Math.round(total);
}

export function streakDays(history){
  if(!history?.length) return 0;
  const dates = [...new Set(history.map(h=>h?.dateISO).filter(Boolean))].sort();
  let streak=1;
  for(let i=dates.length-1;i>0;i--){
    // Parse as UTC calendar dates: local parsing breaks day diffs across DST
    // transitions (23h/25h days), silently snapping or breaking streaks.
    const a=new Date(dates[i]+'T00:00:00Z'), b=new Date(dates[i-1]+'T00:00:00Z');
    const diff = (a-b)/86400000;
    if(diff===1) streak++; else if(diff>1) break;
  }
  return streak;
}

export { KEY, CORRUPT_KEY, DEFAULT };
