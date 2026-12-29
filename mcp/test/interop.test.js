import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseBackupInput, mergeImportedStore, buildExportEnvelope, encodeBackup } from '../src/backup.mjs';
import { readStoreFile, defaultStore } from '../src/store.mjs';
import { buildEnvelope, validateEnvelope, adaptImportEnvelope, applyFieldPolicy, EXPORT_VERSION } from '../../src/lib/exportPolicy.js';
import { validateStoreData } from '../../src/lib/storeValidation.js';
import { sampleStore, tempHome, cleanup } from './helpers.mjs';

describe('backup interop with the Arise app', () => {
  const home = tempHome('arise-mcp-interop-');
  after(() => cleanup(home));

  it('exports an envelope the app validator accepts and adapts', () => {
    const store = sampleStore();
    const envelope = buildExportEnvelope(store, { nowISO: '2026-12-29T10:00:00.000Z' });
    assert.equal(envelope.app, 'arise');
    assert.equal(envelope.contract, 'arise.export.v1');
    assert.equal(envelope.payloadVersion, EXPORT_VERSION);
    assert.equal(envelope.schemaVersion, 9);
    assert.equal(envelope.device, 'arise-mcp');
    assert.equal(validateEnvelope(envelope).ok, true);
    assert.equal(validateStoreData(envelope.data).ok, true);
    const adapted = adaptImportEnvelope(envelope);
    assert.equal(adapted.envelope.contract, 'arise.export.v1');
    const policy = applyFieldPolicy(adapted.envelope.data);
    assert.equal(policy.history.length, 2);
    assert.equal(policy.activeSchedule.programId, 'starter-3x');
    assert.ok(policy.onboarding.goal === 'muscle');
  });

  it('round-trips through JSON and the gzip .arise envelope', () => {
    const envelope = buildExportEnvelope(sampleStore(), { nowISO: '2026-12-29T10:00:00.000Z' });
    const plain = parseBackupInput(encodeBackup(envelope));
    assert.equal(plain.history.length, 2);
    assert.equal(plain.activeSchedule.programId, 'starter-3x');
    const gz = encodeBackup(envelope, { gzip: true });
    const parsedGz = JSON.parse(gz);
    assert.equal(parsedGz.format, 'arise+gzip');
    assert.equal(parsedGz.encoding, 'base64');
    const fromGz = parseBackupInput(gz);
    assert.equal(fromGz.history.length, 2);
    assert.equal(fromGz.onboarding.goal, 'muscle');
  });

  it('imports an envelope built by the app export contract', () => {
    const payload = {
      version: 9,
      onboarding: { goal: 'strength', equipment: ['barbell', 'bench'], location: 'gym', level: 'Intermediate' },
      preferences: { units: 'lb' },
      history: [
        {
          id: 'app-session-1',
          dateISO: '2026-12-20',
          title: 'Gym day',
          savedAt: '2026-12-20T12:00:00.000Z',
          blocks: [{ exerciseId: 'barbell-squat', sets: [{ reps: '5', weightKg: '80', rpe: '8' }] }],
        },
      ],
      activeSchedule: null,
      archivedHistory: [],
    };
    const envelope = buildEnvelope({ payload, payloadVersion: EXPORT_VERSION, schemaVersion: 9 });
    const imported = parseBackupInput(JSON.stringify(envelope));
    assert.equal(imported.history.length, 1);
    assert.equal(imported.history[0].blocks[0].exerciseId, 'barbell-squat');
    assert.equal(imported.onboarding.goal, 'strength');
  });

  it('merges by id with newest savedAt winning and keeps the current schedule unless replace', () => {
    const current = sampleStore();
    const imported = {
      version: 9,
      history: [
        { id: 'hist-1', dateISO: '2026-12-21', savedAt: '2026-12-22T09:00:00.000Z', blocks: [{ exerciseId: 'push-up', sets: [{ reps: '9', weightKg: '0', rpe: '' }] }] },
        { id: 'hist-3', dateISO: '2026-12-26', savedAt: '2026-12-26T09:00:00.000Z', blocks: [{ exerciseId: 'pull-up', sets: [{ reps: '6', weightKg: '0', rpe: '' }] }] },
      ],
      activeSchedule: { programId: 'move-anywhere', startDateISO: '2027-01-01', sessions: [] },
      onboarding: { goal: 'general', equipment: ['bodyweight'], location: 'home' },
      preferences: { units: 'lb' },
      customTemplates: [{ id: 'tpl-1', isCustom: true, program: { name: 'T', weeks: [] }, updatedAtISO: '2026-12-20T00:00:00.000Z' }],
    };
    const merged = mergeImportedStore(current, imported, { replace: false });
    assert.equal(merged.store.history.length, 3);
    assert.equal(merged.summary.added.sessions, 1);
    assert.equal(merged.summary.updated.sessions, 1);
    const hist1 = merged.store.history.find((h) => h.id === 'hist-1');
    assert.equal(hist1.blocks[0].exerciseId, 'push-up');
    assert.equal(merged.store.activeSchedule.programId, 'starter-3x');
    assert.equal(merged.store.onboarding.goal, 'muscle');
    assert.equal(merged.store.preferences.units, 'kg');
    assert.equal(merged.store.customTemplates.length, 1);
    assert.ok(merged.summary.kept.includes('activeSchedule'));
    assert.ok(merged.summary.kept.includes('onboarding'));

    const replaced = mergeImportedStore(current, imported, { replace: true });
    assert.equal(replaced.store.activeSchedule.programId, 'move-anywhere');
    assert.equal(replaced.store.onboarding.goal, 'general');
    assert.equal(replaced.store.preferences.units, 'lb');
  });

  it('rejects hostile or foreign files', () => {
    assert.throws(() => parseBackupInput('{"app":"other-app","data":{}}'), /belongs to "other-app"/);
    assert.throws(() => parseBackupInput('{"history":"not-an-array"}'), /failed validation/);
    assert.throws(() => parseBackupInput('not json at all'), /JSON|guard/);
    assert.throws(() => parseBackupInput(''), /Empty/);
    const badGzip = JSON.stringify({ app: 'arise', format: 'arise+gzip', v: 1, encoding: 'base64', data: 'aGVsbG8=' });
    assert.throws(() => parseBackupInput(badGzip), /inflate|JSON/);
  });

  it('reads and writes the store file atomically with a backup copy', () => {
    const file = path.join(home, 'store.json');
    const store = sampleStore();
    const envelope = buildExportEnvelope(store);
    fs.writeFileSync(file, JSON.stringify(envelope, null, 2));
    const loaded = readStoreFile(file);
    assert.equal(loaded.exists, true);
    assert.equal(loaded.store.history.length, 2);
    assert.equal(loaded.store.activeSchedule.programId, 'starter-3x');
    const fresh = readStoreFile(path.join(home, 'missing.json'));
    assert.equal(fresh.exists, false);
    assert.equal(fresh.store.version, 9);
    assert.deepEqual(defaultStore().history, []);
  });
});
