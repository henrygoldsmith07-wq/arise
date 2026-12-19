import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP_WHEN_OFF, SKIP_WHEN_ON } from './helpers/integrations.js';
import {
  getAiSettings, saveAiSettings, clearAiSettings,
  buildTrainingContext, requestCoachInsight, DEFAULT_MODEL, DEFAULT_BASE_URL, LOCAL_BASE_URL,
  isValidEndpointUrl, parseableEndpoint,
} from '../src/lib/aiCoach.js';

function withStorage(fn){
  const localMem = {};
  const sessionMem = {};
  globalThis.localStorage = {
    getItem: k => (k in localMem ? localMem[k] : null),
    setItem: (k,v)=> { localMem[k] = String(v); },
    removeItem: k => { delete localMem[k]; },
  };
  globalThis.sessionStorage = {
    getItem: k => (k in sessionMem ? sessionMem[k] : null),
    setItem: (k,v)=> { sessionMem[k] = String(v); },
    removeItem: k => { delete sessionMem[k]; },
  };
  try{ fn({ localMem, sessionMem }); }finally{ delete globalThis.localStorage; delete globalThis.sessionStorage; }
}
function sess(id, dateISO, blocks){ return { id, dateISO, blocks }; }
function set(reps, kg){ return { reps:String(reps), weightKg:String(kg), rpe:'' }; }
function isoDaysAgo(days){
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

describe('ai settings storage', ()=>{
  it('keeps API keys session-only by default and clears both stores', ()=>{
    withStorage(({ localMem, sessionMem })=>{
      const fresh = getAiSettings();
      assert.equal(fresh.enabled, false);
      assert.equal(fresh.apiKey, '');
      assert.equal(fresh.model, DEFAULT_MODEL);
      assert.equal(fresh.persistKey, false);
      saveAiSettings({ apiKey:'nvapi-test', enabled:true });
      assert.equal(getAiSettings().apiKey, 'nvapi-test');
      assert.equal(getAiSettings().persistKey, false);
      assert.equal(JSON.parse(localMem['arise.ai.settings.v1']).apiKey, undefined);
      assert.equal(sessionMem['arise.ai.session-key.v1'], 'nvapi-test');
      saveAiSettings({ enabled:false });
      assert.equal(getAiSettings().enabled, false);
      clearAiSettings();
      assert.equal(localMem['arise.ai.settings.v1'], undefined);
      assert.equal(sessionMem['arise.ai.session-key.v1'], undefined);
      assert.deepEqual(getAiSettings(), { enabled:false, apiKey:'', baseUrl: DEFAULT_BASE_URL, model: DEFAULT_MODEL, persistKey:false });
    });
  });

  it('persists a key only after explicit opt-in', ()=>{
    withStorage(({ localMem, sessionMem })=>{
      saveAiSettings({ apiKey:'nvapi-persist', enabled:true, persistKey:true });
      const settings = getAiSettings();
      assert.equal(settings.apiKey, 'nvapi-persist');
      assert.equal(settings.persistKey, true);
      assert.equal(JSON.parse(localMem['arise.ai.settings.v1']).apiKey, 'nvapi-persist');
      assert.equal(sessionMem['arise.ai.session-key.v1'], undefined);
    });
  });

  it('migrates legacy persisted keys into session-only storage', ()=>{
    withStorage(({ localMem, sessionMem })=>{
      localMem['arise.ai.settings.v1'] = JSON.stringify({ enabled:true, apiKey:'nvapi-legacy', baseUrl:'https://integrate.api.nvidia.com/v1/chat/completions', model:DEFAULT_MODEL });
      const settings = getAiSettings();
      assert.equal(settings.apiKey, 'nvapi-legacy');
      assert.equal(settings.persistKey, false);
      assert.equal(JSON.parse(localMem['arise.ai.settings.v1']).apiKey, undefined);
      assert.equal(sessionMem['arise.ai.session-key.v1'], 'nvapi-legacy');
      // Legacy NVIDIA endpoint migrated to local-first default.
      assert.equal(settings.baseUrl, DEFAULT_BASE_URL);
    });
  });

  it('accepts a user-configured endpoint URL', ()=>{
    withStorage(({ localMem })=>{
      saveAiSettings({ apiKey:'k', enabled:true, baseUrl:'https://oai.example.com/v1/chat/completions' });
      const s = getAiSettings();
      assert.equal(s.baseUrl, 'https://oai.example.com/v1/chat/completions');
      assert.equal(JSON.parse(localMem['arise.ai.settings.v1']).baseUrl, 'https://oai.example.com/v1/chat/completions');
    });
  });

  it('rejects an invalid endpoint URL and falls back to the default', ()=>{
    withStorage(()=>{
      saveAiSettings({ apiKey:'k', enabled:true, baseUrl:'http://evil.example.com/chat' });
      const s = getAiSettings();
      assert.equal(s.baseUrl, DEFAULT_BASE_URL);
    });
  });

  it('an omitted baseUrl does not overwrite a stored endpoint', ()=>{
    // coachService persists every call; a question asked without touching the
    // endpoint field must not silently reset a user-configured host.
    withStorage(()=>{
      saveAiSettings({ apiKey:'k', enabled:true, baseUrl:'https://oai.example.com/v1/chat/completions' });
      saveAiSettings({ apiKey:'k', enabled:true });
      assert.equal(getAiSettings().baseUrl, 'https://oai.example.com/v1/chat/completions');
    });
  });

  it('classifies endpoints for the local-first migration', ()=>{
    assert.equal(parseableEndpoint(LOCAL_BASE_URL), 'loopback');
    assert.equal(parseableEndpoint('http://localhost:11434/v1/chat/completions'), 'loopback');
    assert.equal(parseableEndpoint('http://[::1]:11434/v1/chat/completions'), 'loopback');
    assert.equal(parseableEndpoint('https://api.example.com/v1/chat/completions'), 'remote-valid');
    assert.equal(parseableEndpoint('https://integrate.api.nvidia.com/v1/chat/completions'), 'remote-nvidia');
    assert.equal(parseableEndpoint(''), 'invalid');
    assert.equal(parseableEndpoint(null), 'invalid');
    assert.equal(parseableEndpoint('http://evil.example.com/chat'), 'invalid');
  });

  it('accepts loopback http but requires https for remote hosts', ()=>{
    assert.equal(isValidEndpointUrl(LOCAL_BASE_URL), true);
    assert.equal(isValidEndpointUrl('https://api.example.com/v1'), true);
    assert.equal(isValidEndpointUrl('http://api.example.com/v1'), false);
    assert.equal(isValidEndpointUrl('ftp://127.0.0.1:11434'), false);
  });
});

describe('training context builder', ()=>{
  it('averages only the recent readiness window (last-8 bug regression)', ()=>{
    // Ten entries: two very low old scores then eight high ones.
    const scores = [5, 10, 80, 80, 80, 80, 80, 80, 80, 80];
    const store = { history:[], schedule:null, readinessLog: scores.map(s=>({ score:s })) };
    const ctx = buildTrainingContext(store);
    // Old bug divided the last-8 sum by the full length → 64.
    assert.equal(ctx.averageReadiness, 80);
  });

  it('muscle balance uses the exercise database, not id prefixes', ()=>{
    const history = [
      sess('a','2026-08-03',[{ exerciseId:'bench-press-dumbbell', sets:[set(8,20), set(8,20)] }]),
      sess('b','2026-08-04',[{ exerciseId:'dumbbell-row', sets:[set(10,20)] }]),
      sess('c','2026-08-05',[{ exerciseId:'cable-row', sets:[set(10,25)] }]),
      sess('d','2026-08-06',[{ exerciseId:'bodyweight-squat', sets:[set(12,'')] }]),
    ];
    const ctx = buildTrainingContext({ history });
    const mb = ctx.muscleBalance;
    assert.equal(mb['Chest'], 2);
    assert.equal(mb['Back'], 2);
    assert.equal(mb['Legs'], 1);
    // The old prefix bug produced these bogus keys:
    assert.equal(mb['bench'], undefined);
    assert.equal(mb['dumbbell'], undefined);
    assert.equal(mb['bodyweight'], undefined);
  });

  it('carries engine findings as authoritative decisions', ()=>{
    const monday = (offsetWeeks, plusDays = 0)=>{
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + offsetWeeks * 7 + plusDays);
      return d.toISOString().slice(0, 10);
    };
    const history = [ sess('done-1', monday(-1), [{ exerciseId:'bench-press-dumbbell', sets:[set(8,22)] }]) ];
    const schedule = {
      programId:'p', availableEquipment:['dumbbells','bench'], mesocycle:{ weeks:4, deloadWeek:null },
      sessions:[
        sess('done-1', monday(-1), [{ exerciseId:'bench-press-dumbbell', sets:[3] }]),
        sess('next-1', monday(0, 1), [{ exerciseId:'bench-press-dumbbell', sets:[3] }]),
      ],
    };
    const ctx = buildTrainingContext({ history, schedule });
    assert.equal(ctx.contextVersion, 4);
    assert.equal(ctx.engineFindings.weeklyReviewReady, true);
    const d = ctx.engineFindings.directives.find(x => x.exerciseId === 'bench-press-dumbbell');
    assert.ok(d, 'expected an engine directive');
    assert.equal(d.kind, 'hold');
    assert.equal('reason' in d, false);
  });

  it('keeps raw sets, titles, notes and free-form evidence out of remote context', ()=>{
    const monday = (offsetWeeks, plusDays = 0)=>{
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + offsetWeeks * 7 + plusDays);
      return d.toISOString().slice(0, 10);
    };
    const history = [{
      ...sess('done-1', monday(-1), [{ exerciseId:'bench-press-dumbbell', sets:[set(7,123.45)] }]),
      title: 'SENTINEL SESSION TITLE',
      note: 'SENTINEL PRIVATE NOTE',
    }];
    const schedule = {
      programId:'p', availableEquipment:['dumbbells','bench'], mesocycle:{ weeks:4, deloadWeek:null },
      sessions:[
        sess('done-1', monday(-1), [{ exerciseId:'bench-press-dumbbell', sets:[3] }]),
        sess('next-1', monday(0, 1), [{ exerciseId:'bench-press-dumbbell', sets:[3] }]),
      ],
    };
    const ctx = buildTrainingContext({
      history,
      schedule,
      coachState:[
        'Last best logged set: 123.45kg × 7 reps at RPE 9.',
        '2026-12-15 · SENTINEL SESSION TITLE',
        'SENTINEL PRIVATE NOTE',
      ],
    });
    const serialized = JSON.stringify(ctx);
    for(const sentinel of ['123.45', 'SENTINEL', 'RPE 9']){
      assert.equal(serialized.includes(sentinel), false, `remote context leaked ${sentinel}`);
    }
    assert.equal(ctx.contextVersion, 4);
    const directive = ctx.engineFindings.directives.find(x => x.exerciseId === 'bench-press-dumbbell');
    assert.equal(directive.kind, 'hold');
    assert.equal('reason' in directive, false);
    assert.deepEqual(ctx.engineDecisions, ['prior logged performance', 'dated engine context', 'engine evidence']);
  });
});

describe('requestCoachInsight', SKIP_WHEN_OFF, ()=>{
  function capture(){
    let captured = null;
    const fake = async (url, opts)=>{
      captured = { url, opts, body: JSON.parse(opts.body) };
      return { ok:true, json: async()=> ({ choices:[{ message:{ content:'Engine held your squat load because RPE hit 9 twice.' } }] }) };
    };
    return { fake, get: ()=> captured };
  }

  it('sends the explanation-layer system prompt and engine findings payload', async ()=>{
    withStorage(async ()=>{
      const ctx = buildTrainingContext({ history:[], schedule:null });
      const { fake, get } = capture();
      const r = await requestCoachInsight({ context: ctx, apiKey:'k', baseUrl:'http://127.0.0.1:11434/v1/chat/completions', fetchImpl: fake });
      assert.equal(r.ok, true);
      const sent = get();
      assert.match(sent.url, /127\.0\.0\.1:11434/);
      assert.match(sent.body.messages[0].content, /NEVER invent/i);
      assert.match(JSON.stringify(sent.body.messages[1].content), /engineFindings/);
      assert.equal(sent.body.temperature, 0.3);
    });
  });

  it('refuses without key/context before any network call', async ()=>{
    let called = false;
    const fake = ()=> { called = true; return Promise.resolve({ ok:false }); };
    assert.equal((await requestCoachInsight({ context:{}, apiKey:'', fetchImpl: fake })).ok, false);
    assert.equal((await requestCoachInsight({ context:null, apiKey:'k', fetchImpl: fake })).ok, false);
    assert.equal(called, false);
  });

  it('surfaces API errors and timeouts as soft failures', async ()=>{
    const err500 = await requestCoachInsight({ context:{}, apiKey:'k', fetchImpl: async()=> ({ ok:false, status:500, text: async()=> 'boom' }) });
    assert.match(err500.error, /API 500/);
    const aborter = await requestCoachInsight({
      context:{}, apiKey:'k', timeoutMs: 5,
      fetchImpl: (url, opts)=> new Promise((_, rej)=> opts.signal.addEventListener('abort', ()=> { const e = new Error('aborted'); e.name='AbortError'; rej(e); })),
    });
    assert.match(aborter.error, /timed out/);
  });
});

describe('the shipped default cannot reach the coach', SKIP_WHEN_ON, ()=>{
  it('refuses before it looks at the API key', async ()=>{
    let called = false;
    const fake = async ()=> { called = true; return { ok:true, json: async()=> ({}) }; };

    // No key at all, and a plausible key — both must refuse identically, and
    // neither may attempt a request. The refusal is "not in this build", not
    // "you forgot to configure me".
    const noKey = await requestCoachInsight({ context:{ muscles:{ Chest:1 } }, fetchImpl: fake });
    const withKey = await requestCoachInsight({ context:{ muscles:{ Chest:1 } }, apiKey:'nvapi-whatever', fetchImpl: fake });

    assert.equal(noKey.ok, false);
    assert.equal(withKey.ok, false);
    assert.equal(called, false, 'the coach endpoint must never be contacted in the default build');
    assert.equal(withKey.notAvailable, true);
    assert.equal(noKey.notAvailable, true);
  });
});
