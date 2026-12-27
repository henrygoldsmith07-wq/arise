// Boot reads the persisted store once. loadStore() parses the persisted
// payload and normalises the whole history, so each call on a large history
// costs ~150 ms at 3,000 sessions; App used to call it six times in its
// first-render state initialisers (store, recovery, consent x2, onboarding).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadStore, STORE_SCHEMA_VERSION } from '../src/lib/store.js';

const app = readFileSync(join(process.cwd(), 'src', 'App.jsx'), 'utf8');

function memoryLocalStorage(seed = {}){
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('App reads the persisted store once at boot', () => {
  it('has a single loadStore() call in its useState initialisers', () => {
    const initialisers = [...app.matchAll(/useState\(\(\)=>[^\n]*\)/g)].map((m) => m[0]);
    const storeReads = initialisers.filter((line) => line.includes('loadStore()'));
    assert.equal(storeReads.length, 1, `expected one boot loadStore(), found ${storeReads.length}`);
    for (const line of storeReads) assert.equal(line.split('loadStore(').length - 1, 1, line);
  });

  it('derives recovery, consent and onboarding state from that one store read', () => {
    assert.match(app, /useState\(\(\)=> Boolean\(initialStore\.activeWorkout\)\)/);
    assert.match(app, /useState\(\(\)=> !initialStore\.demo && initialStore\.preferences\?\.telemetryEnabled == null\)/);
    assert.match(app, /useState\(\(\)=> !initialStore\.onboarding && !initialStore\.demo\)/);
    assert.ok(!/useState\(\(\)=>[^\n]*loadStore\(\)\./.test(app), 'no boot initialiser chains off loadStore() again');
  });
});

describe('loadStore copies are independent', () => {
  it('mutating the boot store does not change a later loadStore()', () => {
    const prevLS = globalThis.localStorage;
    try{
      globalThis.localStorage = memoryLocalStorage({
        'arise.store.v1': JSON.stringify({ version: STORE_SCHEMA_VERSION, history: [], preferences: { units: 'kg' } }),
      });
      const first = loadStore();
      first.preferences.units = 'lb';
      first.history.push({ id: 'x' });
      const second = loadStore();
      assert.equal(second.preferences.units, 'kg');
      assert.deepEqual(second.history, []);
    }finally{
      globalThis.localStorage = prevLS;
    }
  });
});
