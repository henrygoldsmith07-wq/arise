// Shared harness for the arise-mcp test suite (in-process, no network).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../src/protocol.mjs';
import { resolvePaths, defaultStore, writeStoreFile } from '../src/store.mjs';
import { scheduleProgram } from '../../src/lib/data.js';

export function tempHome(prefix = 'arise-mcp-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // best effort on Windows file locks
  }
}

export function sampleStore() {
  const store = defaultStore();
  store.onboarding = {
    goal: 'muscle',
    equipment: ['bodyweight', 'dumbbells', 'bench'],
    location: 'home',
    level: 'Beginner',
    daysPerWeek: 3,
    availableMinutes: 45,
  };
  store.activeSchedule = scheduleProgram({ programId: 'starter-3x', startDateISO: '2026-12-28' });
  store.history = [
    {
      id: 'hist-1',
      dateISO: '2026-12-21',
      title: 'Upper',
      programId: 'custom',
      savedAt: '2026-12-21T10:00:00.000Z',
      durationMinutes: 42,
      blocks: [
        {
          exerciseId: 'bench-press-dumbbell',
          sets: [
            { reps: '8', weightKg: '20', rpe: '8' },
            { reps: '8', weightKg: '20', rpe: '8' },
          ],
        },
        { exerciseId: 'dumbbell-row', sets: [{ reps: '10', weightKg: '18', rpe: '' }] },
      ],
    },
    {
      id: 'hist-2',
      dateISO: '2026-12-24',
      title: 'Upper',
      programId: 'custom',
      savedAt: '2026-12-24T10:00:00.000Z',
      durationMinutes: 45,
      blocks: [
        {
          exerciseId: 'bench-press-dumbbell',
          sets: [
            { reps: '9', weightKg: '22.5', rpe: '8' },
            { reps: '8', weightKg: '22.5', rpe: '9' },
          ],
        },
      ],
    },
  ];
  store.readinessLog = [{ dateISO: '2026-12-28', at: '2026-12-28T07:00:00.000Z', score: 72, sleep: 4, soreness: 2, motivation: 4 }];
  store.bodyweightLog = [{ dateISO: '2026-12-27', kg: 74.5 }];
  return store;
}

export function makeHarness({ home = tempHome(), today = '2026-12-29', readOnly = false, dryRun = false, seed = null } = {}) {
  const paths = resolvePaths({ home, env: {} });
  if (seed) writeStoreFile(paths.dataFile, seed);
  const logs = [];
  const logger = { error: (...a) => logs.push(a.join(' ')), warn: () => {}, log: () => {} };
  const server = createServer({ paths, today, readOnly, dryRun, logger });
  let nextId = 1;
  async function rpc(method, params) {
    return server.handle({ jsonrpc: '2.0', id: nextId++, method, params });
  }
  async function call(name, args = {}) {
    const res = await rpc('tools/call', { name, arguments: args });
    if (res.error) return { rpcError: res.error, isError: true };
    const result = res.result;
    let data = result.structuredContent ?? null;
    if (data == null) {
      try {
        data = JSON.parse(result.content[0].text);
      } catch {
        data = result.content?.[0]?.text ?? null;
      }
    }
    return { isError: Boolean(result.isError), data, text: result.content?.[0]?.text ?? '', result };
  }
  return { home, paths, server, rpc, call, logs, cleanup: () => cleanup(home) };
}
