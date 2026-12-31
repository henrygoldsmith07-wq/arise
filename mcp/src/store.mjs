// store.mjs — the canonical Arise store file the MCP server reads and writes.
//
// The file is the same store snapshot the app exports (`arise.export.v1`
// payload): version 9, history[], activeSchedule, onboarding, preferences,
// customTemplates, readinessLog, programHistory, gymPrefs, bodyweightLog, …
// Keeping one shape means `arise-mcp export` produces a file Arise imports
// without translation, and an Arise backup imports straight into `arise-mcp`.
//
// Writes are atomic (temp file + rename), the directory is 0700 and the file
// 0600. A single previous version is kept beside the store as `<file>.bak`.
// Reads and writes are serialised per file inside the process, and a mutating
// operation reloads the file when another process changed it since boot.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { validateStoreData } from '../../src/lib/storeValidation.js';

export const STORE_VERSION = 9;
export const DEFAULT_DATA_FILE = 'mcp-store.json';
export const DEFAULT_AUTH_FILE = 'mcp-auth.json';
export const DEFAULT_AUDIT_FILE = 'mcp-audit.log';

export function ariseHome(env = process.env) {
  if (env.ARISE_MCP_HOME) return path.resolve(env.ARISE_MCP_HOME);
  return path.join(os.homedir(), '.arise');
}

export function resolvePaths({ dataFile = null, home = null, env = process.env } = {}) {
  const dir = home ? path.resolve(home) : ariseHome(env);
  const file = dataFile
    ? path.resolve(dataFile)
    : env.ARISE_MCP_DATA
      ? path.resolve(env.ARISE_MCP_DATA)
      : path.join(dir, DEFAULT_DATA_FILE);
  return {
    home: dir,
    dataFile: file,
    authFile: path.join(dir, DEFAULT_AUTH_FILE),
    auditFile: path.join(dir, DEFAULT_AUDIT_FILE),
  };
}

export function defaultPreferences() {
  return {
    units: 'kg',
    theme: null,
    syncEnabled: false,
    telemetryEnabled: null,
    pulseEnabled: false,
    healthSummaryEnabled: false,
    autoRest: true,
    soundCues: true,
    voiceCoach: false,
    voiceRate: 1,
    experience: 'standard',
    accessibility: { largeText: false, highContrast: false, reduceMotion: false },
  };
}

/** An empty store in the app's canonical shape (store.js DEFAULT). */
export function defaultStore() {
  return {
    version: STORE_VERSION,
    onboarding: null,
    activeSchedule: null,
    activeWorkout: null,
    eventHistory: [],
    healthSummary: null,
    history: [],
    archivedHistory: [],
    gymPrefs: null,
    preferences: defaultPreferences(),
    readinessLog: [],
    bodyweightLog: [],
    programHistory: [],
    customTemplates: [],
    experiments: [],
    tombstones: [],
  };
}

function str(value) {
  return value == null ? '' : String(value);
}

/** Mirror of the app's set normalisation (store.js normaliseHistoryEntry). */
export function normaliseSet(set) {
  const s = set && typeof set === 'object' ? { ...set } : {};
  s.reps = str(s.reps);
  s.weightKg = str(s.weightKg);
  s.rpe = str(s.rpe);
  if (s.side == null) s.side = null;
  if (s.rom == null) s.rom = null;
  if (s.assistedKg == null) s.assistedKg = null;
  if (s.tempo == null) s.tempo = null;
  if (s.failed == null) s.failed = false;
  if (s.skipped == null) s.skipped = false;
  if (s.pain == null) s.pain = false;
  if (s.completed == null && s.skipped === false) s.completed = true;
  return s;
}

/** Mirror of the app's history-entry normalisation (store.js). */
export function normaliseHistoryEntry(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  const out = { ...entry };
  if (!Array.isArray(out.blocks)) out.blocks = [];
  out.blocks = out.blocks
    .filter((block) => block && typeof block === 'object' && block.exerciseId)
    .map((block, index) => {
      const b = { ...block };
      if (b.exerciseOrder == null) b.exerciseOrder = index;
      b.sets = Array.isArray(b.sets) ? b.sets.map(normaliseSet) : [];
      if (b.substitutionFrom == null) b.substitutionFrom = null;
      if (b.substitutionReason == null) b.substitutionReason = null;
      if (b.equipment == null) b.equipment = null;
      return b;
    });
  if (out.durationMinutes == null) out.durationMinutes = null;
  if (out.startedAt == null) out.startedAt = null;
  if (out.finishedAt == null) out.finishedAt = out.savedAt || null;
  if (out.equipmentSnapshot == null) out.equipmentSnapshot = out.equipment || out.availableEquipment || null;
  if (out.mode == null) out.mode = 'standard';
  if (out.noteTags == null) out.noteTags = [];
  if (out.painDiscomfort == null) out.painDiscomfort = Array.isArray(out.noteTags) ? out.noteTags.includes('pain-discomfort') : false;
  if (out.skippedSetsCount == null) out.skippedSetsCount = out.blocks.reduce((n, b) => n + (b.sets || []).filter((s) => s.skipped || s.failed).length, 0);
  if (out.exerciseOrder == null) out.exerciseOrder = out.blocks.map((b) => b.exerciseId);
  return out;
}

function historyTimestamp(entry) {
  const saved = Date.parse(entry?.savedAt || '');
  if (Number.isFinite(saved)) return saved;
  const date = Date.parse(`${entry?.dateISO || ''}T00:00:00Z`);
  return Number.isFinite(date) ? date : 0;
}

/** Normalise a whole store snapshot; unknown keys survive (forward-compatible). */
export function normaliseStore(raw) {
  const base = defaultStore();
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const store = { ...base, ...input };
  store.version = STORE_VERSION;
  store.preferences = { ...defaultPreferences(), ...(input.preferences && typeof input.preferences === 'object' ? input.preferences : {}) };
  store.history = (Array.isArray(input.history) ? input.history : [])
    .filter((e) => e && typeof e === 'object' && e.id)
    .map(normaliseHistoryEntry)
    .sort((a, b) => String(a.dateISO || '').localeCompare(String(b.dateISO || '')) || historyTimestamp(a) - historyTimestamp(b));
  for (const key of ['archivedHistory', 'eventHistory', 'readinessLog', 'bodyweightLog', 'programHistory', 'customTemplates', 'experiments', 'tombstones']) {
    if (!Array.isArray(store[key])) store[key] = [];
  }
  if (store.activeSchedule != null && typeof store.activeSchedule !== 'object') store.activeSchedule = null;
  return store;
}

export class StoreError extends Error {
  constructor(message, details = null) {
    super(message);
    this.name = 'StoreError';
    this.details = details;
  }
}

export function storeRevision(raw) {
  return crypto.createHash('sha256').update(typeof raw === 'string' ? raw : JSON.stringify(raw)).digest('hex').slice(0, 16);
}

/** Read the store file. Missing file → empty store; malformed file → throws. */
export function readStoreFile(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false, store: defaultStore(), revision: 'empty', bytes: 0 };
    throw new StoreError(`Could not read the Arise data file at ${file}: ${error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new StoreError(`The Arise data file at ${file} is not valid JSON (${error.message}). It was left untouched; restore it from ${file}.bak or re-import an Arise backup.`);
  }
  const payload = parsed && parsed.app === 'arise' && parsed.data ? parsed.data : parsed;
  const validation = validateStoreData(payload);
  if (!validation.ok) {
    throw new StoreError(`The Arise data file at ${file} failed validation: ${validation.errors.slice(0, 5).join('; ')}`);
  }
  return { exists: true, store: normaliseStore(payload), revision: storeRevision(raw), bytes: Buffer.byteLength(raw) };
}

export function writeStoreFile(file, store) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const validation = validateStoreData(store);
  if (!validation.ok) {
    throw new StoreError(`Refusing to write an invalid Arise store: ${validation.errors.slice(0, 5).join('; ')}`);
  }
  const json = `${JSON.stringify(store, null, 2)}\n`;
  if (fs.existsSync(file)) {
    try {
      fs.copyFileSync(file, `${file}.bak`);
      fs.chmodSync(`${file}.bak`, 0o600);
    } catch {
      // A missing backup must not block the save; the temp+rename below still protects the write.
    }
  }
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, json, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // chmod is a no-op on some filesystems (e.g. Windows without POSIX modes).
  }
  return { bytes: Buffer.byteLength(json), revision: storeRevision(json) };
}

const queues = new Map();

/** Serialise work per file path inside this process. */
export function withFileLock(key, fn) {
  const previous = queues.get(key) || Promise.resolve();
  const run = previous.then(fn, fn);
  queues.set(
    key,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

/**
 * Run one operation against the latest store on disk.
 * `fn(store)` returns `{ result, store?, changed? }`. The store is written
 * back only when `changed` is true (or a new `store` is returned) and the
 * caller did not ask for a dry run.
 */
const LOCK_STALE_MS = 30000;
const LOCK_TIMEOUT_MS = 15000;

/** Cross-process lock so two servers on the same file cannot clobber each other's writes. */
async function withProcessLock(file, fn) {
  const lockPath = file + '.lock';
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const started = Date.now();
  let handle = null;
  while (handle == null) {
    try {
      handle = await fs.promises.open(lockPath, 'wx');
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const stat = await fs.promises.stat(lockPath).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
        await fs.promises.unlink(lockPath).catch(() => {});
        continue;
      }
      if (Date.now() - started > LOCK_TIMEOUT_MS) {
        throw new Error('Store is busy: could not lock ' + lockPath + ' within ' + LOCK_TIMEOUT_MS + ' ms.');
      }
      await new Promise((resolve) => setTimeout(resolve, 15 + Math.floor(Math.random() * 25)));
    }
  }
  try {
    await handle.writeFile(String(process.pid) + '\n');
    return await fn();
  } finally {
    await handle.close().catch(() => {});
    await fs.promises.unlink(lockPath).catch(() => {});
  }
}

export function runWithStore({ file, dryRun = false }, fn) {
  return withFileLock(file, () => withProcessLock(file, async () => {
    const loaded = readStoreFile(file);
    const outcome = await fn(loaded.store, loaded);
    const next = outcome?.store;
    const changed = Boolean(outcome?.changed) || (next != null && next !== loaded.store);
    if (changed && next != null && !dryRun) {
      const saved = writeStoreFile(file, next);
      return { ...outcome, persisted: true, revision: saved.revision };
    }
    return { ...outcome, persisted: false, dryRun: Boolean(dryRun && changed), revision: loaded.revision };
  }));
}
