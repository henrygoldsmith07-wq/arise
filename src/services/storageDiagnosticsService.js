// Storage-diagnostics application boundary. The diagnostics UI deliberately
// reads persisted state rather than the React snapshot, but components should
// not know which IndexedDB helpers implement those operations.

import { archiveCandidateCount, archiveOldSessions, archivedSessionCount, listArchivedSessions, pruneEvents, restoreArchive, restoreArchivedSessions } from '../lib/archive.js';
import { auditStore, repairFindings } from '../lib/audit.js';
import { listMigrationLogs } from '../lib/migrationLog.js';
import { whenPersisted } from '../lib/storage.js';

async function snapshotApi(){
  return import('../lib/snapshots.js');
}

export function createStorageDiagnosticsService({
  audit = auditStore,
  repair = repairFindings,
  countArchiveCandidates = archiveCandidateCount,
  countArchived = archivedSessionCount,
  listArchive = listArchivedSessions,
  archive = archiveOldSessions,
  prune = pruneEvents,
  restore = restoreArchive,
  restoreSome = restoreArchivedSessions,
  snapshots = async ()=> (await snapshotApi()).listSnapshots(),
  capture = async (options)=> (await snapshotApi()).captureSnapshot(options),
  rollback = async (id)=> (await snapshotApi()).rollbackToSnapshot(id),
  migrationLogs = listMigrationLogs,
  awaitPersistence = whenPersisted,
} = {}){
  const afterWrite = async (operation)=>{
    const result = await operation();
    await awaitPersistence();
    return result;
  };

  return {
    async inspect({ olderThanDays = 365 } = {}){
      // Read durable state: follow the write queue so a change that just
      // landed (e.g. a CSV import on this very tab) is reflected instead of
      // racing it. A persistence failure is surfaced elsewhere; never let it
      // blank this panel.
      try{ await awaitPersistence(); }catch{}
      const [auditResult, archiveCandidates, archived, snapshotRows, logs, prunePreview] = await Promise.all([
        audit(),
        countArchiveCandidates(olderThanDays),
        countArchived(),
        snapshots(),
        migrationLogs(),
        prune({ dryRun: true }),
      ]);
      return {
        audit: auditResult,
        archiveCandidates,
        archived,
        snapshots: snapshotRows,
        migrationLogs: logs,
        prunePreview,
      };
    },

    repair(findings){ return afterWrite(()=> repair(findings)); },
    archiveOld(olderThanDays = 365){ return afterWrite(()=> archive(olderThanDays)); },
    pruneEvents(options = {}){ return afterWrite(()=> prune(options)); },
    captureSnapshot(options = {}){ return afterWrite(()=> capture(options)); },
    rollbackToSnapshot(id){ return afterWrite(()=> rollback(id)); },
    restoreArchive(){ return afterWrite(()=> restore()); },
    listArchive(){ return listArchive(); },
    restoreArchived(ids){ return afterWrite(()=> restoreSome(ids)); },
  };
}

export const storageDiagnosticsService = createStorageDiagnosticsService();
