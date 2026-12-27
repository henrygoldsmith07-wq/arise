// Browser-floor compatibility: the build targets ES2020 syntax (vite.config.js
// `target: 'es2020'` → Chrome/Edge 80+, Safari 14+, Firefox 74+), and the
// codebase guards newer runtime APIs (structuredClone, CompressionStream,
// BroadcastChannel, requestIdleCallback, webkitAudioContext, …) so the app
// still boots on that floor. These tests pin the guards that were missing:
//   * store.js called structuredClone() unguarded at boot (Chrome 98+,
//     Safari 15.4+, Firefox 94+);
//   * five .at(-1) calls used Array.prototype.at (Chrome 92+, Safari 15.4+,
//     Firefox 90+);
//   * the boot-failure screen used 100dvh with no 100vh fallback (Chrome 108+,
//     Safari 15.4+, Firefox 101+).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadStore, STORE_SCHEMA_VERSION } from '../src/lib/store.js';
import { setCachedStore, resetHydratedCache } from '../src/lib/storage.js';
import { readinessFormDefaults, readinessTrend } from '../src/lib/readinessLog.js';
import { mergeStoresWithConflicts } from '../src/lib/sync.js';

const root = (...p) => join(process.cwd(), ...p);

function withoutGlobal(name, fn){
  const had = Object.prototype.hasOwnProperty.call(globalThis, name);
  const prev = globalThis[name];
  try{
    globalThis[name] = undefined;
    return fn();
  }finally{
    if(had) globalThis[name] = prev;
    else delete globalThis[name];
  }
}

function withoutArrayAt(fn){
  const prev = Array.prototype.at;
  try{
    Array.prototype.at = undefined;
    return fn();
  }finally{
    Array.prototype.at = prev;
  }
}

function memoryLocalStorage(seed = {}){
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('store boots without structuredClone (Chrome 80–97, Safari 14–15.3, Firefox 74–93)', () => {
  it('loadStore returns a fresh default store when localStorage is empty', () => {
    const prevLS = globalThis.localStorage;
    resetHydratedCache();
    try{
      globalThis.localStorage = memoryLocalStorage();
      const store = withoutGlobal('structuredClone', () => loadStore());
      assert.equal(store.version, STORE_SCHEMA_VERSION);
      assert.deepEqual(store.history, []);
      assert.equal(store.preferences.units, 'kg');
      store.preferences.units = 'lb';
      const again = withoutGlobal('structuredClone', () => loadStore());
      assert.equal(again.preferences.units, 'kg', 'each load gets its own clone of DEFAULT');
    }finally{
      globalThis.localStorage = prevLS;
      resetHydratedCache();
    }
  });

  it('loadStore merges a stored payload and quarantines a corrupt one without structuredClone', () => {
    const prevLS = globalThis.localStorage;
    resetHydratedCache();
    try{
      globalThis.localStorage = memoryLocalStorage({
        'arise.store.v1': JSON.stringify({ version: STORE_SCHEMA_VERSION, history: [], preferences: { units: 'lb' } }),
      });
      const stored = withoutGlobal('structuredClone', () => loadStore());
      assert.equal(stored.preferences.units, 'lb');
      assert.deepEqual(stored.history, []);

      globalThis.localStorage = memoryLocalStorage({ 'arise.store.v1': '{not json' });
      const corrupt = withoutGlobal('structuredClone', () => loadStore());
      assert.equal(corrupt.version, STORE_SCHEMA_VERSION);
      assert.equal(globalThis.localStorage.getItem('arise.store.v1.corrupt'), '{not json');
    }finally{
      globalThis.localStorage = prevLS;
      resetHydratedCache();
    }
  });

  it('loadStore reads the hydrated cache without structuredClone', () => {
    resetHydratedCache();
    try{
      setCachedStore({ version: STORE_SCHEMA_VERSION, history: [], preferences: { units: 'lb' } }, { persist: async()=>{} });
      const cached = withoutGlobal('structuredClone', () => loadStore());
      assert.equal(cached.preferences.units, 'lb');
      assert.deepEqual(cached.history, []);
    }finally{
      resetHydratedCache();
    }
  });
});

describe('readiness and sync readers work without Array.prototype.at (Chrome 80–91, Safari 14–15.3, Firefox 74–89)', () => {
  it('readinessFormDefaults prefills from the most recent check-in', () => {
    const log = [
      { dateISO: '2026-01-05', sleep: 4, soreness: 2, motivation: 5 },
      { dateISO: '2026-01-07', sleep: 2, soreness: 4, motivation: 1 },
    ];
    const defaults = withoutArrayAt(() => readinessFormDefaults(log, '2026-01-08'));
    assert.deepEqual(defaults, { sleep: 2, soreness: 4, motivation: 1 });
  });

  it('readinessTrend reports the last check-in date with and without a trend', () => {
    const rows = [1, 2, 3, 4, 5, 4].map((score, i) => ({ dateISO: `2026-01-0${i + 1}`, score }));
    const trend = withoutArrayAt(() => readinessTrend(rows, { todayISO: '2026-01-10' }));
    assert.equal(trend.available, true);
    assert.equal(trend.lastDate, '2026-01-06');
    const sparse = withoutArrayAt(() => readinessTrend(rows.slice(0, 2), { todayISO: '2026-01-10' }));
    assert.equal(sparse.available, false);
    assert.equal(sparse.lastDate, '2026-01-02');
  });

  it('mergeStoresWithConflicts picks the newest study status', () => {
    const base = { version: STORE_SCHEMA_VERSION, studyParticipantId: 'p1', history: [], archivedHistory: [], tombstones: [], customTemplates: [], eventHistory: [], readinessLog: [], programHistory: [], experiments: [] };
    const current = { ...base, studyStatus: 'enrolled', studyStatusChangedAtISO: '2026-01-01T00:00:00Z' };
    const imported = { ...base, studyStatus: 'withdrawn', studyStatusChangedAtISO: '2026-01-05T00:00:00Z' };
    const merged = withoutArrayAt(() => mergeStoresWithConflicts(current, imported));
    assert.equal(merged.studyStatus, 'withdrawn');
    assert.equal(merged.studyStatusChangedAtISO, '2026-01-05T00:00:00Z');
  });
});

describe('source stays inside the declared ES2020 browser floor', () => {
  const files = [];
  (function walk(dir){
    for(const entry of readdirSync(dir, { withFileTypes: true })){
      const full = join(dir, entry.name);
      if(entry.isDirectory()) walk(full);
      else if(/\.(js|jsx)$/.test(entry.name)) files.push(full);
    }
  })(root('src'));

  const postEs2020 = [
    [/\.at\(\s*-?\d+\s*\)/, 'Array/String.prototype.at (ES2022)'],
    [/Object\.hasOwn\(/, 'Object.hasOwn (ES2022)'],
    [/\.findLast(Index)?\(/, 'Array.prototype.findLast (ES2023)'],
    [/\.toSorted\(|\.toReversed\(|\.toSpliced\(/, 'change-array-by-copy methods (ES2023)'],
    [/Promise\.any\(|Promise\.withResolvers\(/, 'Promise.any/withResolvers (ES2021/ES2024)'],
    [/AbortSignal\.timeout\(/, 'AbortSignal.timeout (Chrome 103/Safari 16)'],
    [/Intl\.Segmenter|Intl\.ListFormat|Intl\.DisplayNames/, 'newer Intl constructors'],
    [/Object\.groupBy\(|Map\.groupBy\(|Array\.fromAsync\(/, 'ES2024+ static methods'],
    [/\.replaceAll\(/, 'String.prototype.replaceAll (Chrome 85)'],
  ];

  it('no unguarded post-ES2020 runtime APIs in src', () => {
    const hits = [];
    for(const file of files){
      const text = readFileSync(file, 'utf8');
      for(const [re, label] of postEs2020){
        const m = text.match(re);
        if(m) hits.push(`${file.slice(root().length + 1)}: ${label} (${m[0]})`);
      }
    }
    assert.deepEqual(hits, []);
  });

  it('structuredClone is only called behind a typeof guard', () => {
    const hits = [];
    for(const file of files){
      const text = readFileSync(file, 'utf8');
      if(text.includes('structuredClone(') && !text.includes('typeof structuredClone')) hits.push(file.slice(root().length + 1));
    }
    assert.deepEqual(hits, []);
  });

  it('the boot-failure screen keeps a 100vh fallback before 100dvh', () => {
    const css = readFileSync(root('src', 'index.css'), 'utf8');
    assert.match(css, /\.boot-failure\{[^}]*min-height:100vh;[^}]*min-height:100dvh;[^}]*\}/);
  });
});
