#!/usr/bin/env node
// agent-flow.mjs — a complete agent session against the real arise-mcp server.
//
// Spawns bin/arise-mcp.mjs over stdio with a throwaway store (your real data
// at ~/.arise is never touched), then walks the whole loop an AI assistant
// would: read context, start a programme, read the schedule, log a set, log a
// workout, check progress, and export a backup Arise can import.
//
//   node mcp/examples/agent-flow.mjs
//   node mcp/examples/agent-flow.mjs --keep   (keep the temp folder)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/arise-mcp.mjs', import.meta.url));
const keep = process.argv.includes('--keep');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'arise-mcp-example-'));
const TODAY = '2026-12-29';

const child = spawn(process.execPath, [BIN, '--home', home, '--today', TODAY], { stdio: ['pipe', 'pipe', 'pipe'] });
let buffer = '';
const pending = new Map();
let nextId = 1;

child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    const message = JSON.parse(line);
    const resolve = pending.get(message.id);
    if (resolve) {
      pending.delete(message.id);
      resolve(message);
    }
  }
});
child.stderr.on('data', () => {});

function rpc(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    setTimeout(() => reject(new Error(`${method} timed out`)), 30000);
  });
}

async function tool(name, args = {}) {
  const res = await rpc('tools/call', { name, arguments: args });
  if (res.error) throw new Error(`${name}: ${res.error.message}`);
  const result = res.result;
  const data = result.structuredContent ?? JSON.parse(result.content[0].text);
  if (result.isError) throw new Error(`${name}: ${result.content[0].text}`);
  return data;
}

const log = (step, text) => console.log(`${step.padEnd(34)}${text}`);

try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'agent-flow-example', version: '1.0.0' } });
  log('→ initialize', `${init.result.serverInfo.name} ${init.result.serverInfo.version} (protocol ${init.result.protocolVersion})`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);

  const list = await rpc('tools/list', {});
  const writes = list.result.tools.filter((t) => !t.annotations.readOnlyHint).length;
  log('→ tools/list', `${list.result.tools.length} tools (${list.result.tools.length - writes} read, ${writes} write)`);

  const ctx = await tool('get_training_context', {});
  log('→ get_training_context', ctx.schedule ? `active: ${ctx.schedule.name}` : `no schedule yet · ${ctx.recent.sessions} sessions`);

  const started = await tool('start_programme', { programmeId: 'starter-3x', startDateISO: '2026-12-28' });
  log('→ start_programme starter-3x', `started ${started.name} on ${started.startDateISO} (${started.sessions} sessions)`);

  const schedule = await tool('get_schedule', { from: '2026-12-28', to: '2027-01-03' });
  const first = schedule.sessions[0];
  log('→ get_schedule', `${schedule.sessions.length} sessions this week · next: ${first.dateISO} ${first.title} (${first.exerciseCount} exercises)`);

  const set = await tool('log_set', { exerciseId: 'push-up', reps: 10, dateISO: '2026-12-28' });
  log('→ log_set push-up 10', `logged into ${set.sessionId} · next target ${set.nextTarget?.reps ?? '—'} reps`);

  const workout = await tool('log_workout', {
    dateISO: '2026-12-30',
    durationMinutes: 38,
    note: 'example session',
    exercises: [
      { exerciseId: 'bench-press-dumbbell', sets: [{ reps: 8, weightKg: 20, rpe: 8 }, { reps: 8, weightKg: 20, rpe: 8.5 }] },
      { exerciseId: 'dumbbell-row', sets: [{ reps: 10, weightKg: 18, rpe: 8 }, { reps: 10, weightKg: 18, rpe: 8 }] },
    ],
  });
  log('→ log_workout (4 sets)', `${workout.sessionId} · ${workout.volumeKg} kg · ${workout.prs.length} PR${workout.prs.length === 1 ? '' : 's'}`);

  const later = await tool('log_workout', {
    dateISO: '2027-01-01',
    exercises: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: 8, weightKg: 22.5, rpe: 8.5 }, { reps: 7, weightKg: 22.5, rpe: 9 }] }],
  });
  log('→ log_workout (heavier)', `${later.sessionId} · ${later.volumeKg} kg · ${later.prs.length} PR (bench 22.5 kg)`);

  const progress = await tool('get_exercise_progress', { exerciseId: 'bench-press-dumbbell' });
  const firstPoint = progress.points[0];
  const lastPoint = progress.points[progress.points.length - 1];
  log('→ get_exercise_progress', `bench-press-dumbbell e1RM ${firstPoint.e1rmKg} → ${lastPoint.e1rmKg} kg (${progress.change.pct > 0 ? '+' : ''}${progress.change.pct}%)`);

  const context = await tool('get_training_context', {});
  log('→ get_training_context', `${context.recent.sessions} sessions · ${context.recent.volumeKg} kg in ${context.recent.days} days · streak ${context.recent.streakDays}`);

  const backupFile = path.join(home, 'arise-backup.arise');
  fs.writeFileSync(backupFile, JSON.stringify((await import('../src/backup.mjs')).buildExportEnvelope((await import('../src/store.mjs')).readStoreFile(path.join(home, 'mcp-store.json')).store)));
  log('→ export', `wrote ${path.basename(backupFile)} (arise.export.v1, imports in Arise → More → Import)`);

  console.log(`\nDone. Example store: ${keep ? home : 'removed (pass --keep to inspect it)'}`);
} catch (error) {
  console.error(`Example failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  child.stdin.end();
  child.kill();
  if (!keep) {
    setTimeout(() => {
      try {
        fs.rmSync(home, { recursive: true, force: true });
      } catch {
        // best effort
      }
    }, 200);
  }
}
