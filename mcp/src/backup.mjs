// backup.mjs — move data between the app's backup files and the MCP store.
//
// Accepted on import:
//   - an Arise export envelope   { app:'arise', contract:'arise.export.v1', data:{…} }
//   - a gzip backup envelope     { app:'arise', format:'arise+gzip', v:1, encoding:'base64', data }
//   - a raw store snapshot       { version: 9, history:[], activeSchedule, … }
// Written on export: the current `arise.export.v1` envelope, validated with
// the app's own envelope schema and store validator before it touches disk,
// so Arise → More → Import accepts the file.

import zlib from 'node:zlib';
import {
  validateEnvelope,
  stripDangerousKeys,
  sanitiseImportText,
  EXPORT_VERSION,
  MAX_IMPORT_BYTES,
} from '../../src/lib/exportPolicy.js';
import { EXPORT_CONTRACT, EXPORT_CONTRACT_MIN } from '../../src/lib/domain.js';
import { validateStoreData } from '../../src/lib/storeValidation.js';
import { defaultStore, normaliseStore, normaliseHistoryEntry, STORE_VERSION } from './store.mjs';

export const GZIP_FORMAT = 'arise+gzip';

function decodeGzipEnvelope(envelope) {
  if (envelope.encoding !== 'base64') throw new Error('Unsupported compressed backup encoding (expected base64).');
  const gz = Buffer.from(String(envelope.data || ''), 'base64');
  let json;
  try {
    json = zlib.gunzipSync(gz, { maxOutputLength: MAX_IMPORT_BYTES });
  } catch (error) {
    if (error?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength/i.test(String(error?.message))) {
      throw new Error(`Compressed backup expands beyond the ${Math.floor(MAX_IMPORT_BYTES / (1024 * 1024))} MB import limit.`);
    }
    throw new Error(`Compressed backup could not be inflated: ${error.message}`);
  }
  return JSON.parse(json.toString('utf8'));
}

/** Parse any supported backup text into a validated store snapshot. */
export function parseBackupInput(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Empty backup file.');
  let parsed;
  try {
    parsed = sanitiseImportText(text);
  } catch (error) {
    throw new Error(`Backup rejected by the import guard: ${error.message}`);
  }
  if (parsed && typeof parsed === 'object' && parsed.format === GZIP_FORMAT) {
    parsed = stripDangerousKeys(decodeGzipEnvelope(parsed));
  }
  let payload;
  if (parsed && typeof parsed === 'object' && parsed.app === 'arise' && parsed.data && typeof parsed.data === 'object') {
    const check = validateEnvelope(parsed);
    if (!check.ok) throw new Error(`Not a valid Arise export envelope: ${check.errors.slice(0, 4).join('; ')}`);
    payload = parsed.data;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    (parsed.version != null || 'history' in parsed || 'activeSchedule' in parsed || 'onboarding' in parsed || 'archivedHistory' in parsed)
  ) {
    payload = parsed;
  } else if (parsed && typeof parsed === 'object' && parsed.app && parsed.app !== 'arise') {
    throw new Error(`This file belongs to "${parsed.app}", not Arise.`);
  } else {
    throw new Error('Unrecognised backup format: expected an Arise export envelope, an .arise backup or a raw store snapshot.');
  }
  const validation = validateStoreData(payload);
  if (!validation.ok) throw new Error(`Backup failed validation: ${validation.errors.slice(0, 6).join('; ')}`);
  return normaliseStore(payload);
}

function rowTime(row, ...fields) {
  for (const field of fields) {
    const ms = Date.parse(row?.[field] || '');
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

function mergeById(current, incoming, keyOf, timeFields) {
  const byKey = new Map();
  for (const row of [...(current || []), ...(incoming || [])]) {
    if (!row || typeof row !== 'object') continue;
    const key = keyOf(row);
    if (key == null || key === '') continue;
    const existing = byKey.get(key);
    if (!existing || rowTime(row, ...timeFields) >= rowTime(existing, ...timeFields)) byKey.set(key, row);
  }
  return [...byKey.values()];
}

/**
 * Merge an imported snapshot into the current store.
 * History rows are keyed by session id (newest savedAt wins), templates by id,
 * readiness by dateISO, body weight by dateISO. The schedule and onboarding
 * are taken from the import only when the current store has none, or when
 * `replace` is true — pass `replace` when the app is the source of truth.
 */
export function mergeImportedStore(current, imported, { replace = false } = {}) {
  const cur = normaliseStore(current);
  const inc = normaliseStore(imported);
  const summary = { added: {}, updated: {}, kept: [] };
  const next = { ...cur };
  const tombstonesById = new Map(cur.tombstones.map((t) => [t.id, t]));
  for (const t of inc.tombstones) if (t?.id && !tombstonesById.has(t.id)) tombstonesById.set(t.id, t);
  next.tombstones = replace ? inc.tombstones : [...tombstonesById.values()];
  const deletedSessionAt = new Map(next.tombstones.filter((t) => t?.entity === 'sessions').map((t) => [t.refId, t.deletedAt || '']));

  const historyById = new Map(cur.history.map((row) => [row.id, row]));
  let added = 0;
  let updated = 0;
  for (const row of inc.history) {
    const existing = historyById.get(row.id);
    if (!existing) {
      historyById.set(row.id, row);
      added += 1;
    } else if (rowTime(row, 'savedAt', 'finishedAt') >= rowTime(existing, 'savedAt', 'finishedAt')) {
      if (JSON.stringify(existing) !== JSON.stringify(row)) updated += 1;
      historyById.set(row.id, row);
    }
  }
  next.history = [...historyById.values()]
    .filter((row) => {
      const deletedAt = deletedSessionAt.get(row.id);
      if (deletedAt === undefined) return true;
      return rowTime(row, 'savedAt', 'finishedAt') > Date.parse(deletedAt);
    })
    .sort(
    (a, b) => String(a.dateISO || '').localeCompare(String(b.dateISO || '')) || rowTime(a, 'savedAt') - rowTime(b, 'savedAt'),
  );
  summary.added.sessions = added;
  summary.updated.sessions = updated;

  const archivedById = new Map(cur.archivedHistory.map((row) => [row.id, row]));
  for (const row of inc.archivedHistory) {
    if (!archivedById.has(row.id)) archivedById.set(row.id, normaliseHistoryEntry(row));
  }
  next.archivedHistory = [...archivedById.values()].filter((row) => !historyById.has(row.id));

  next.customTemplates = mergeById(cur.customTemplates, inc.customTemplates, (row) => row.id, ['updatedAtISO', 'updatedAt', 'createdAtISO']);
  next.readinessLog = mergeById(cur.readinessLog, inc.readinessLog, (row) => row.dateISO, ['at', 'updatedAtISO']).sort((a, b) =>
    String(a.dateISO || '').localeCompare(String(b.dateISO || '')),
  );
  next.bodyweightLog = mergeById(cur.bodyweightLog, inc.bodyweightLog, (row) => row.dateISO, ['at', 'updatedAtISO']).sort((a, b) =>
    String(a.dateISO || '').localeCompare(String(b.dateISO || '')),
  );
  summary.added.templates = next.customTemplates.length - cur.customTemplates.length;

  if (replace) {
    next.onboarding = inc.onboarding ?? null;
    next.activeSchedule = inc.activeSchedule ?? null;
  } else {
    if (inc.onboarding) {
      if (cur.onboarding) summary.kept.push('onboarding');
      else next.onboarding = inc.onboarding;
    }
    if (inc.activeSchedule) {
      if (cur.activeSchedule) summary.kept.push('activeSchedule');
      else next.activeSchedule = inc.activeSchedule;
    }
  }
  if (replace) {
    next.preferences = { ...cur.preferences, ...inc.preferences };
    next.gymPrefs = inc.gymPrefs ?? cur.gymPrefs;
    next.programHistory = inc.programHistory.length ? inc.programHistory : cur.programHistory;
  } else {
    next.preferences = { ...inc.preferences, ...cur.preferences };
    next.gymPrefs = cur.gymPrefs ?? inc.gymPrefs;
    next.programHistory = cur.programHistory.length ? cur.programHistory : inc.programHistory;
  }
  if (replace) {
    next.experiments = inc.experiments;
    next.tombstones = inc.tombstones;
    next.eventHistory = inc.eventHistory;
    next.healthSummary = inc.healthSummary ?? null;
    for (const key of ['evaluationLedger', 'studyParticipantId']) {
      if (inc[key] !== undefined) next[key] = inc[key];
    }
  }
  return { store: next, summary };
}

/** Build the current export envelope the Arise app imports. */
export function buildExportEnvelope(store, { nowISO = new Date().toISOString() } = {}) {
  const snapshot = normaliseStore(store);
  const data = { ...snapshot, version: STORE_VERSION, exportedAt: nowISO };
  const envelope = {
    app: 'arise',
    contract: EXPORT_CONTRACT,
    contractMin: EXPORT_CONTRACT_MIN,
    payloadVersion: EXPORT_VERSION,
    schemaVersion: STORE_VERSION,
    exportedAt: nowISO,
    device: 'arise-mcp',
    appVersion: null,
    data,
  };
  const check = validateEnvelope(envelope);
  if (!check.ok) throw new Error(`Built an envelope the app would reject: ${check.errors.join('; ')}`);
  const storeCheck = validateStoreData(data);
  if (!storeCheck.ok) throw new Error(`Built a payload the app would reject: ${storeCheck.errors.join('; ')}`);
  return envelope;
}

/** Serialise an envelope as JSON text, optionally inside the gzip `.arise` wrapper. */
export function encodeBackup(envelope, { gzip = false } = {}) {
  if (!gzip) return `${JSON.stringify(envelope, null, 2)}\n`;
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(envelope), 'utf8'));
  return `${JSON.stringify({ app: 'arise', format: GZIP_FORMAT, v: 1, encoding: 'base64', data: gz.toString('base64') })}\n`;
}

export { defaultStore };
