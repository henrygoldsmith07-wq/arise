// StorageDiagnostics.jsx — the "storage health" screen: data hygiene findings,
// archive/prune maintenance, automatic snapshots and rollback, migration logs.
// Everything here reads the canonical IndexedDB stores directly, so the panel
// shows what is actually persisted, not just the hydrated in-memory view.

import { useCallback, useEffect, useState } from 'react';
import { storageDiagnosticsService } from '../services/storageDiagnosticsService.js';
import { useDialogs } from './Dialog.jsx';

const FINDING_LABELS = {
  'duplicate-session': 'Duplicate sessions',
  'duplicate-set': 'Duplicate set entries',
  'orphaned-set': 'Orphaned set entries',
  'invalid-date': 'Unparseable dates',
  'impossible-value': 'Impossible values',
  'schema-drift': 'Schema drift',
};

const RELOAD_AFTER_MS = 1400;

// Archive dates are date-only strings; format them pinned to UTC so a
// local-timezone offset can never shift the shown day (same pattern as the
// ProgressView month headers).
function formatArchivedDate(dateISO){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return 'unknown date';
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function describeArchivedRow(row){
  return `${formatArchivedDate(row.dateISO)} · ${row.title || 'Session'} · ${row.setCount} set${row.setCount === 1 ? '' : 's'}`;
}

export default function StorageDiagnostics({ setMsg, historyCount = null }){
  const [diag, setDiag] = useState(null);
  const [busy, setBusy] = useState(false);
  const [archiveList, setArchiveList] = useState(null);
  const [archiveQuery, setArchiveQuery] = useState('');
  const dialogs = useDialogs();

  const openArchiveBrowser = async ()=>{
    if(archiveList) return;
    try{
      setArchiveList(await storageDiagnosticsService.listArchive());
    }catch(err){
      setMsg(String(err?.message || err));
    }
  };

  const restoreArchived = (row)=> async ()=>{
    const ok = await dialogs.confirm({
      title:'Restore this session to live history?',
      description:`${describeArchivedRow(row)} moves out of the archive and back into your normal history. Nothing is overwritten unless a newer copy of this exact session already exists. Backups and sync are unaffected.`,
      confirmLabel:'Restore session',
      cancelLabel:'Cancel',
    });
    if(!ok) return;
    run(
      ()=> storageDiagnosticsService.restoreArchived([row.id]),
      (r)=> r.restored
        ? `Restored ${r.restored} session${r.restored === 1 ? '' : 's'} to live history.`
        : r.droppedTombstoned
          ? 'Nothing restored — that session was deleted more recently than its archived copy, so it stays deleted.'
          : 'Nothing restored — a newer copy of that session is already in your live history.',
      { reload: true },
    )();
  };

  const rollbackToLatest = async ()=>{
    const snapshot = diag?.snapshots?.[0];
    if(!snapshot) return;
    const ok = await dialogs.confirm({
      title:'Roll back to this snapshot?',
      description:`Snapshot from ${new Date(snapshot.at).toLocaleString()}. Everything stored since then (live + archived history, schedule, prefs) is replaced when the snapshot passes the integrity gate. A failed check changes nothing. Exports are unaffected.`,
      confirmLabel:'Roll back',
      cancelLabel:'Cancel',
      destructive:true,
    });
    if(!ok) return;
    run(()=> storageDiagnosticsService.rollbackToSnapshot(snapshot.id), 'Rolled back — reloading…', { reload: true })();
  };

  const refresh = useCallback(async ()=>{
    setDiag(await storageDiagnosticsService.inspect({ olderThanDays: 365 }));
  }, []);

  // Re-inspect when live history changes (e.g. a CSV import just landed on
  // this very tab): archive candidate counts must reflect what is stored now,
  // not what was stored when the panel first mounted.
  useEffect(()=> { refresh(); }, [refresh, historyCount]);

  const run = (fn, message, { reload = false } = {})=> async ()=>{
    setBusy(true);
    try{
      const result = await fn();
      setMsg(typeof message === 'function' ? message(result) : message);
      if(reload) setTimeout(()=> location.reload(), RELOAD_AFTER_MS);
      else await refresh();
    }catch(err){
      setMsg(String(err?.message || err));
    }finally{
      setBusy(false);
      setTimeout(()=> setMsg(null), 6000);
    }
  };

  const findings = diag?.audit?.findings || [];

  const archiveFilter = archiveQuery.trim().toLowerCase();
  const filteredArchived = (archiveList || []).filter((row) => !archiveFilter
    || row.title.toLowerCase().includes(archiveFilter)
    || row.dateISO.includes(archiveFilter));

  return (
    <section className="rounded-xl border border-line bg-surface p-3 space-y-3">
      {dialogs.node}
      <h3 className="text-sm font-bold">Storage health & maintenance</h3>
      {!diag && <p className="text-xs text-ink3">Checking stored data…</p>}
      {diag && (
        <>
          <div className="rounded-lg bg-surface2 px-3 py-2 text-xs space-y-1">
            <p>
              {findings.length === 0
                ? 'No data problems found.'
                : <span className="font-bold">{findings.length} issue{findings.length === 1 ? '' : 's'} found in stored data.</span>}
            </p>
            {findings.map((f, i)=> (
              <p key={i} className="text-ink3">
                <span className="font-semibold">{FINDING_LABELS[f.type] || f.type}:</span> {f.detail}
              </p>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {findings.length > 0 && (
              <button disabled={busy} onClick={run(()=> storageDiagnosticsService.repair(findings), (r)=> `Repaired: ${r.deletedSessions} sessions and ${r.deletedSets} set rows removed, ${r.neutralisedSets} values corrected.`, { reload: true })} className="btn btn-primary min-h-11 rounded-lg px-4 disabled:opacity-50">Repair issues</button>
            )}
            <button disabled={busy || !diag.archiveCandidates} onClick={run(()=> storageDiagnosticsService.archiveOld(365), (r)=> `Archived ${r.archived} session${r.archived === 1 ? '' : 's'} older than a year. Archived history stays in full backups and sync, and can be restored.`, { reload: true })} className="btn btn-secondary min-h-11 rounded-lg px-4 disabled:opacity-50">Archive old sessions</button>
            <button disabled={busy || !diag.prunePreview.pruned} onClick={run(()=> storageDiagnosticsService.pruneEvents(), (r)=> `Pruned ${r.pruned} old event${r.pruned === 1 ? '' : 's'} (telemetry only — training data untouched).`, { reload: true })} className="btn btn-secondary min-h-11 rounded-lg px-4 disabled:opacity-50">Prune old events</button>
            <button disabled={busy} onClick={run(()=> storageDiagnosticsService.captureSnapshot({ force: true, reason: 'manual' }), 'Snapshot captured (live + archived history). It is checked against the integrity gate before any rollback.')} className="btn btn-secondary min-h-11 rounded-lg px-4 disabled:opacity-50">Snapshot now</button>
            {diag.snapshots.length > 0 && (
              <button disabled={busy} onClick={rollbackToLatest} className="btn btn-secondary min-h-11 rounded-lg px-4 disabled:opacity-50">Roll back to snapshot</button>
            )}
            {diag.archived > 0 && (
              <button disabled={busy} onClick={run(()=> storageDiagnosticsService.restoreArchive(), (r)=> `Restored ${r} archived session${r === 1 ? '' : 's'} to live history.`, { reload: true })} className="btn btn-secondary min-h-11 rounded-lg px-4 disabled:opacity-50">Restore archive</button>
            )}
          </div>
          {diag.archived > 0 && (
            <details className="text-xs" onToggle={(e)=> { if(e.currentTarget.open) openArchiveBrowser(); }}>
              <summary className="font-semibold cursor-pointer">Browse archived sessions ({diag.archived})</summary>
              <div className="mt-2 space-y-2">
                <input
                  type="search"
                  value={archiveQuery}
                  onChange={(e)=> setArchiveQuery(e.target.value)}
                  placeholder="Filter by title or date"
                  aria-label="Filter archived sessions"
                  className="w-full min-h-11 rounded-lg border border-line bg-surface px-3 text-xs"
                />
                {!archiveList && <p className="text-ink3">Opening the archive…</p>}
                {archiveList && filteredArchived.length === 0 && (
                  <p className="text-ink3">{archiveQuery ? 'No archived session matches that filter.' : 'The archive is empty.'}</p>
                )}
                {archiveList && filteredArchived.map((row)=> (
                  <div key={row.id} className="flex items-center gap-2 rounded-lg bg-surface2 px-3 py-2">
                    <span data-testid="archived-session-title" className="min-w-0 flex-1 break-words">{describeArchivedRow(row)}</span>
                    <button disabled={busy} onClick={restoreArchived(row)} className="btn btn-secondary min-h-11 rounded-lg px-3 shrink-0 disabled:opacity-50">Restore</button>
                  </div>
                ))}
              </div>
            </details>
          )}
          <p className="text-xs text-ink3">
            {diag.archiveCandidates > 0 && <>{diag.archiveCandidates} session{diag.archiveCandidates === 1 ? '' : 's'} older than a year could be archived. </>}
            {diag.archived > 0 && <>{diag.archived} archived session{diag.archived === 1 ? '' : 's'} kept on this device and included in backups/sync — restore them any time. </>}
            Snapshots: {diag.snapshots.length ? `latest ${new Date(diag.snapshots[0].at).toLocaleString()}` : 'none yet — one is taken automatically at boot'}.
          </p>
          {!!diag.migrationLogs.length && (
            <details className="text-xs">
              <summary className="font-semibold cursor-pointer">Migration log ({diag.migrationLogs.length})</summary>
              <ul className="mt-2 space-y-1 text-ink3">
                {diag.migrationLogs.slice(0, 10).map((log)=> (
                  <li key={log.id}>
                    {new Date(log.at).toLocaleString()}: schema v{log.from} → {log.to == null ? 'failed' : `v${log.to}`}{log.dryRun ? ' (dry run)' : ''}{log.error ? ` — ${log.error}` : ''}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
