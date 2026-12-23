import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { idbClearStore, idbGetAll, idbPut } from '../src/lib/idb.js';
import { auditStore } from '../src/lib/audit.js';
import { ARCHIVE_META_ID, archivedSessionCount, listArchivedSessions, restoreArchive, restoreArchivedSessions } from '../src/lib/archive.js';

beforeEach(async () => {
  await idbClearStore('archive');
  await idbClearStore('sessions');
  await idbClearStore('sets');
});

describe('archive integrity', () => {
  it('counts sessions without archive metadata', async () => {
    await idbPut('archive', { id: ARCHIVE_META_ID, lastArchivedAt: '2026-01-01T00:00:00Z' });
    await idbPut('archive', { id: 'old-1', dateISO: '2024-01-10', blocks: [] });
    assert.equal(await archivedSessionCount(), 1);
  });

  it('restores archived sessions and rebuilds flattened set mirrors', async () => {
    await idbPut('archive', {
      id: 'session-a',
      dateISO: '2024-01-10',
      blocks: [{ exerciseId: 'bench-press', sets: [{ reps: '8', weightKg: '60', rpe: '8' }] }],
    });

    assert.equal(await restoreArchive(), 1);

    const live = await idbGetAll('sessions');
    const sets = await idbGetAll('sets');
    assert.deepEqual(live.map((row) => row.id), ['session-a']);
    assert.deepEqual(sets.map((row) => row.id), ['session-a:0:0']);
    assert.equal(sets[0].exerciseId, 'bench-press');
    assert.equal(sets[0].weightKg, '60');
  });

  it('does not report set rows owned by archived sessions as orphaned', async () => {
    await idbPut('archive', { id: 'session-a', dateISO: '2024-01-10', blocks: [] });
    await idbPut('sets', {
      id: 'set-a', sessionId: 'session-a', blockIndex: 0, setIndex: 0,
      reps: '8', weightKg: '60', dateISO: '2024-01-10',
    });
    const audit = await auditStore();
    assert.equal(audit.findings.some((finding) => finding.type === 'orphaned-set'), false);
  });

  it('reports impossible calendar dates as invalid-date findings', async () => {
    await idbPut('sessions', { id:'bad-date', dateISO:'2026-02-31', blocks:[] });
    const audit = await auditStore();
    assert.equal(audit.findings.some((finding) => finding.type === 'invalid-date' && finding.ids.includes('bad-date')), true);
  });
});

describe('archive browser (per-session list + selective restore)', () => {
  beforeEach(async () => {
    await idbClearStore('tombstones');
  });

  it('lists archived sessions newest first without the meta row', async () => {
    await idbPut('archive', { id: ARCHIVE_META_ID, lastArchivedAt: '2026-01-01T00:00:00Z' });
    await idbPut('archive', { id: 'old-1', dateISO: '2024-03-10', title: 'Push day', blocks: [{ sets: [{}, {}] }, { sets: [{}] }] });
    await idbPut('archive', { id: 'old-2', dateISO: '2024-06-02', blocks: [{ sets: [{}] }] });

    const list = await listArchivedSessions();

    assert.deepEqual(list.map((r) => r.id), ['old-2', 'old-1']);
    assert.deepEqual(
      list.map((r) => [r.dateISO, r.title, r.setCount]),
      [['2024-06-02', '', 1], ['2024-03-10', 'Push day', 3]],
    );
  });

  it('restores only the chosen session and leaves the rest archived', async () => {
    await idbPut('archive', { id: 'keep-me', dateISO: '2024-01-01', blocks: [{ sets: [{ reps: '5', weightKg: '40' }] }] });
    await idbPut('archive', { id: 'take-me', dateISO: '2024-02-01', blocks: [{ exerciseId: 'squat', sets: [{ reps: '8', weightKg: '100' }] }] });

    const result = await restoreArchivedSessions(['take-me', 'missing-id']);

    assert.deepEqual(result, { restored: 1, keptOlderLive: 0, droppedTombstoned: 0 });
    const live = await idbGetAll('sessions');
    const sets = await idbGetAll('sets');
    assert.deepEqual(live.map((row) => row.id), ['take-me']);
    assert.deepEqual(sets.map((row) => row.id), ['take-me:0:0']);
    assert.equal(sets[0].exerciseId, 'squat');
    const stillArchived = (await listArchivedSessions()).map((r) => r.id);
    assert.deepEqual(stillArchived, ['keep-me']);
  });

  it('keeps an archived copy when the live row is newer', async () => {
    await idbPut('archive', { id: 'dup-1', dateISO: '2024-01-10', savedAt: '2024-01-10T08:00:00Z', blocks: [] });
    await idbPut('sessions', { id: 'dup-1', dateISO: '2024-01-10', savedAt: '2024-01-11T08:00:00Z', blocks: [] });

    const result = await restoreArchivedSessions(['dup-1']);

    assert.deepEqual(result, { restored: 0, keptOlderLive: 1, droppedTombstoned: 0 });
    assert.equal((await idbGetAll('sessions')).length, 1);
    assert.deepEqual((await listArchivedSessions()).map((r) => r.id), ['dup-1']);
  });

  it('never restores a tombstoned session and drops it from the archive', async () => {
    await idbPut('archive', { id: 'gone-1', dateISO: '2024-01-10', blocks: [] });
    await idbPut('tombstones', { id: 't1', entity: 'sessions', refId: 'gone-1', deletedAt: '2024-02-01T00:00:00Z' });

    const result = await restoreArchivedSessions(['gone-1']);

    assert.deepEqual(result, { restored: 0, keptOlderLive: 0, droppedTombstoned: 1 });
    assert.equal((await idbGetAll('sessions')).length, 0);
    assert.equal((await idbGetAll('archive')).length, 0);
  });

  it('returns zero counts for an empty or unknown selection', async () => {
    assert.deepEqual(await restoreArchivedSessions([]), { restored: 0, keptOlderLive: 0, droppedTombstoned: 0 });
    assert.deepEqual(await restoreArchivedSessions(['nope']), { restored: 0, keptOlderLive: 0, droppedTombstoned: 0 });
  });
});
