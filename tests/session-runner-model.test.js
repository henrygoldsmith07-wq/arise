import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addUserSetToBlock,
  applyAllRecommendations,
  applyRecommendationToBlock,
  buildRunnerSwapTransition,
  buildSessionHistoryPayload,
  captureVisiblePrescriptions,
  carryForwardPlan,
  duplicateUnilateralSetInBlock,
  formatRest,
  hasUnfinishedSet,
  isManualLoadOverride,
  nextActionableBlockIndex,
  patchRunnerSet,
  rirFromRpe,
  rpeFromRir,
  sessionSaveState,
  stepRir,
} from '../src/lib/sessionRunnerModel.js';

function set(overrides = {}){
  return {
    reps:'8',
    weightKg:'20',
    rpe:'8',
    completed:false,
    failed:false,
    ...overrides,
  };
}

function block(overrides = {}){
  return {
    exerciseId:'bench-press-dumbbell',
    reps:'8-10',
    restSec:120,
    unilateral:false,
    sets:[set(), set({ reps:'', weightKg:'', rpe:'' })],
    ...overrides,
  };
}

describe('SessionRunner model — rest labels', ()=>{
  it('formats rest as m:ss or Ns', ()=>{
    assert.equal(formatRest(90), '1:30');
    assert.equal(formatRest(45), '45s');
    assert.equal(formatRest(0), '0s');
  });

  it('never prints NaN, Infinity or a negative countdown', ()=>{
    assert.equal(formatRest(NaN), '0s');
    assert.equal(formatRest(Infinity), '0s');
    assert.equal(formatRest(undefined), '0s');
    assert.equal(formatRest(-5), '0s');
  });
});

describe('SessionRunner model — effort conversion', ()=>{
  it('round-trips RPE/RIR and clamps deliberate suggestion steps', ()=>{
    assert.equal(rirFromRpe('8'), '2');
    assert.equal(rpeFromRir('2'), '8');
    assert.equal(rirFromRpe(''), '');
    assert.equal(stepRir('9.5', 1), '10');
    assert.equal(stepRir('0.5', -1), '0');
  });
});

describe('SessionRunner model — set transitions', ()=>{
  it('patches one set immutably and carries the block override flag', ()=>{
    const original = [block()];
    const next = patchRunnerSet(original, 0, 1, { reps:'9' }, { prescriptionOverridden:true });
    assert.notEqual(next, original);
    assert.notEqual(next[0], original[0]);
    assert.equal(original[0].sets[1].reps, '');
    assert.equal(next[0].sets[1].reps, '9');
    assert.equal(next[0].prescriptionOverridden, true);
  });

  it('detects a meaningful load override but ignores rounding noise', ()=>{
    const rec = { load:20 };
    assert.equal(isManualLoadOverride('20.25', rec), false);
    assert.equal(isManualLoadOverride('21', rec), true);
    assert.equal(isManualLoadOverride('25 lb', rec), true);
    assert.equal(isManualLoadOverride('10', { reps:8 }), false);
  });

  it('plans reps/load carry-forward without silently copying RIR', ()=>{
    const current = block({ sets:[set({ reps:'10', weightKg:'22.5', rpe:'8' }), set({ reps:'', weightKg:'', rpe:'' })] });
    const plan = carryForwardPlan(current, 0);
    assert.equal(plan.nextIndex, 1);
    assert.deepEqual(plan.carry, { reps:'10', weightKg:'22.5' });
    assert.equal(plan.rirSuggestion, '2');
    assert.ok(!('rpe' in plan.carry));
  });

  it('carries forward past failed and skipped sets', ()=>{
    const current = block({ sets:[set({ reps:'10', weightKg:'22.5', rpe:'8' }), set({ failed:true, reps:'', weightKg:'', rpe:'' }), set({ skipped:true, reps:'', weightKg:'', rpe:'' }), set({ reps:'', weightKg:'', rpe:'' })] });
    const plan = carryForwardPlan(current, 0);
    assert.equal(plan.nextIndex, 3);
  });

  it('adds and duplicates user sets with stable user-added identity', ()=>{
    let seq = 0;
    const makeId = ()=> `set-${++seq}`;
    const added = addUserSetToBlock(block({ sets:[set()] }), makeId);
    assert.equal(added.sets.length, 2);
    assert.equal(added.sets[1].origin, 'user-added');
    assert.equal(added.sets[1].setId, 'set-1');

    const unilateral = duplicateUnilateralSetInBlock(block({ unilateral:true, sets:[set({ side:'L' })] }), makeId);
    assert.equal(unilateral.sets[1].side, 'R');
    assert.equal(unilateral.sets[1].origin, 'user-added');
    assert.equal(unilateral.sets[1].completed, false);
  });

  it('treats failed and skipped sets as resolved, not unfinished', ()=>{
    const blocks = [
      block({ sets:[set({ completed:true }), set({ failed:true }), set({ skipped:true })] }),
      block({ exerciseId:'lat-pulldown', sets:[set({ failed:true })] }),
    ];
    assert.equal(hasUnfinishedSet(blocks, 0, 0), false);
    const pending = [block({ sets:[set({ completed:true }), set({ failed:true }), set({ completed:false })] })];
    assert.equal(hasUnfinishedSet(pending, 0, 0), true);
  });

  it('skips blocks whose remaining sets are skipped', ()=>{
    const blocks = [
      block({ sets:[set({ completed:true })] }),
      block({ exerciseId:'lat-pulldown', sets:[set({ skipped:true })] }),
      block({ exerciseId:'leg-press', sets:[set({ completed:false })] }),
    ];
    assert.equal(nextActionableBlockIndex(blocks, 0), 2);
  });

  it('finds the next actionable focus block and wraps', ()=>{
    const blocks = [
      block({ sets:[set({ completed:true })] }),
      block({ exerciseId:'lat-pulldown', sets:[set({ failed:true })] }),
      block({ exerciseId:'leg-press', sets:[set({ completed:false })] }),
    ];
    assert.equal(nextActionableBlockIndex(blocks, 0), 2);
    assert.equal(nextActionableBlockIndex(blocks, 2), 2);
  });
});

describe('SessionRunner model — recommendations', ()=>{
  it('applies one recommendation only to unfinished sets', ()=>{
    const original = block({ sets:[set({ completed:true, reps:'7', weightKg:'18' }), set({ reps:'', weightKg:'', rpe:'' })] });
    const next = applyRecommendationToBlock(original, { reps:9, load:22.5, assistKg:5 });
    assert.equal(next.sets[0].reps, '7');
    assert.equal(next.sets[1].reps, '9');
    assert.equal(next.sets[1].weightKg, '22.5');
    assert.equal(next.sets[1].assistedKg, '5');
  });

  it('never rewrites failed or skipped sets', ()=>{
    const original = block({ sets:[set({ failed:true, reps:'5', weightKg:'18' }), set({ skipped:true, reps:'', weightKg:'' }), set({ reps:'', weightKg:'' })] });
    const next = applyRecommendationToBlock(original, { reps:9, load:22.5 });
    assert.equal(next.sets[0].reps, '5');
    assert.equal(next.sets[0].weightKg, '18');
    assert.equal(next.sets[1].reps, '');
    assert.equal(next.sets[1].weightKg, '');
    assert.equal(next.sets[2].reps, '9');
    assert.equal(next.sets[2].weightKg, '22.5');
  });

  it('apply-all skips blocks with a skipped set', ()=>{
    const blocks = [ block({ exerciseId:'bench-press-dumbbell', sets:[set({ skipped:true, reps:'', weightKg:'', rpe:'' })] }) ];
    const recommendations = new Map([['bench-press-dumbbell', { reps:10, load:25 }]]);
    const result = applyAllRecommendations(blocks, recommendations);
    assert.deepEqual(result.applied, []);
  });

  it('apply-all changes only pristine blocks and reports exact acceptances', ()=>{
    const blocks = [
      block({ exerciseId:'bench-press-dumbbell', sets:[set({ reps:'', weightKg:'', rpe:'' })] }),
      block({ exerciseId:'lat-pulldown', sets:[set({ reps:'8', weightKg:'40' })] }),
      block({ exerciseId:'leg-press', sets:[set({ reps:'', weightKg:'', rpe:'' })] }),
    ];
    const recommendations = new Map([
      ['bench-press-dumbbell', { reps:10, load:25 }],
      ['lat-pulldown', { reps:9, load:45 }],
      ['leg-press', { reps:12, load:80 }],
    ]);
    const result = applyAllRecommendations(blocks, recommendations);
    assert.deepEqual(result.applied, [
      { index:0, exerciseId:'bench-press-dumbbell' },
      { index:2, exerciseId:'leg-press' },
    ]);
    assert.equal(result.blocks[0].sets[0].weightKg, '25');
    assert.equal(result.blocks[1].sets[0].weightKg, '40');
    assert.equal(result.blocks[2].sets[0].reps, '12');
  });
});

describe('SessionRunner model — prescription lifecycle', ()=>{
  it('freezes only visible prescriptions and is idempotent after first capture', ()=>{
    let seq = 0;
    const makeId = ()=> `set-${++seq}`;
    const session = {
      id:'session-rx',
      dateISO:'2026-09-26',
      programId:'p1',
      blocks:[
        { exerciseId:'bench-press-dumbbell', reps:'8-10', sets:2 },
        { exerciseId:'lat-pulldown', reps:'8-12', sets:2 },
      ],
    };
    const blocks = [
      block({ exerciseId:'bench-press-dumbbell', planIndex:0, sets:[set(), set()] }),
      block({ exerciseId:'lat-pulldown', planIndex:1, sets:[set(), set()] }),
    ];
    const recommendations = new Map([
      ['bench-press-dumbbell', { reps:9, load:22.5, reason:'test recommendation', priorsVersion:1 }],
      ['lat-pulldown', { reps:10, load:40, reason:'later', priorsVersion:1 }],
    ]);

    const captured = captureVisiblePrescriptions({
      blocks,
      visibleIndexes:[0],
      session,
      recommendations,
      policy:'standard',
      shownAt:'2026-09-26T10:00:00.000Z',
      makeId,
    });
    assert.ok(captured[0].prescription);
    assert.equal(captured[1].prescription, undefined);
    assert.equal(captured[0].prescription.prescribedLoadKg, 22.5);
    assert.equal(captured[0].sets[0].origin, 'prescribed');
    assert.equal(captured[0].sets[0].setId, 'set-1');

    const rerun = captureVisiblePrescriptions({
      blocks:captured,
      visibleIndexes:[0],
      session,
      recommendations:new Map([['bench-press-dumbbell', { reps:15, load:99, reason:'must not restamp' }]]),
      policy:'aggressive',
      shownAt:'2026-09-26T11:00:00.000Z',
      makeId,
    });
    assert.equal(rerun, captured);
    assert.equal(rerun[0].prescription.prescribedLoadKg, 22.5);
    assert.equal(rerun[0].prescription.firstShownAt, '2026-09-26T10:00:00.000Z');
  });

  it('plans an untouched swap as one replacement block with a resume target', ()=>{
    const session = {
      id:'session-swap',
      dateISO:'2026-09-26',
      programId:'p1',
      blocks:[{ exerciseId:'bench-press-dumbbell', reps:'8-10', sets:2 }],
    };
    let seq = 0;
    const transition = buildRunnerSwapTransition({
      blocks:[block({ exerciseId:'bench-press-dumbbell', planIndex:0, sets:[set({ reps:'', weightKg:'', rpe:'' }), set({ reps:'', weightKg:'', rpe:'' })] })],
      index:0,
      option:{ id:'push-up', reason:'equipment' },
      session,
      history:[],
      dateISO:session.dateISO,
      policy:'standard',
      nowISO:'2026-09-26T10:15:00.000Z',
      makeId:()=> `swap-${++seq}`,
    });

    assert.equal(transition.changed, true);
    assert.equal(transition.blocks.length, 1);
    assert.equal(transition.blocks[0].exerciseId, 'push-up');
    assert.equal(transition.blocks[0].substitutionFrom, 'bench-press-dumbbell');
    assert.equal(transition.blocks[0].substitutedAt, '2026-09-26T10:15:00.000Z');
    assert.equal(transition.replacementIndex, 0);
  });

  it('keeps performed work on the original block during a partial swap', ()=>{
    const session = {
      id:'session-partial-swap',
      dateISO:'2026-09-26',
      programId:'p1',
      blocks:[{ exerciseId:'bench-press-dumbbell', reps:'8-10', sets:2 }],
    };
    const firstCapture = captureVisiblePrescriptions({
      blocks:[block({
        exerciseId:'bench-press-dumbbell',
        planIndex:0,
        sets:[set({ completed:true }), set({ reps:'', weightKg:'', rpe:'', completed:false })],
      })],
      visibleIndexes:[0],
      session,
      recommendations:new Map(),
      policy:'standard',
      shownAt:'2026-09-26T10:00:00.000Z',
      makeId:(()=>{ let i=0; return ()=> `rx-${++i}`; })(),
    });

    const transition = buildRunnerSwapTransition({
      blocks:firstCapture,
      index:0,
      option:{ id:'push-up', reason:'equipment' },
      session,
      history:[],
      dateISO:session.dateISO,
      policy:'standard',
      nowISO:'2026-09-26T10:20:00.000Z',
      makeId:(()=>{ let i=0; return ()=> `swap-${++i}`; })(),
    });

    assert.equal(transition.blocks.length, 2);
    assert.equal(transition.blocks[0].exerciseId, 'bench-press-dumbbell');
    assert.equal(transition.blocks[0].sets.length, 1);
    assert.equal(transition.blocks[0].sets[0].completed, true);
    assert.equal(transition.blocks[1].exerciseId, 'push-up');
    assert.equal(transition.replacementIndex, 1);
  });
});

describe('SessionRunner model — save boundary', ()=>{
  it('names the real save blocker and enables save after one completed set', ()=>{
    assert.match(sessionSaveState([block()]).blocker, /Enter reps/);
    const allFilled = block({ sets:[set({ completed:false }), set({ completed:false })] });
    assert.match(sessionSaveState([allFilled]).blocker, /Tap Done/);
    const ready = block({ sets:[set({ completed:true }), set({ completed:false })] });
    assert.equal(sessionSaveState([ready]).canSave, true);
  });

  it('treats failed sets as logged, not pending, and lets a failed-only session save', ()=>{
    const failedOnly = block({ sets:[set({ failed:true }), set({ failed:true })] });
    const state = sessionSaveState([failedOnly]);
    assert.equal(state.pendingSets, 0);
    assert.equal(state.canSave, true);
    assert.equal(state.blocker, null);
    const mixed = block({ sets:[set({ failed:true }), set({ completed:false })] });
    const mixedState = sessionSaveState([mixed]);
    assert.equal(mixedState.pendingSets, 1);
    assert.equal(mixedState.canSave, true);
    const failedWithGap = block({ sets:[set({ failed:true }), set({ reps:'' })] });
    const gapState = sessionSaveState([failedWithGap]);
    assert.equal(gapState.canSave, false);
    assert.match(gapState.blocker, /Enter reps for 1 remaining set\./);
  });

  it('records the performed date when a future scheduled session is started early', ()=>{
    const payload = buildSessionHistoryPayload({
      session:{ id:'future-session', dateISO:'2026-09-29', programId:'p1', title:'Upper B', blocks:[] },
      blocks:[block({ sets:[set({ completed:true })] })],
      startedAt:'2026-09-27T10:00:00.000Z',
      nowISO:'2026-09-27T10:30:00.000Z',
      performedDateISO:'2026-09-27',
    });
    assert.equal(payload.dateISO, '2026-09-27');
    assert.equal(payload.scheduledDateISO, '2026-09-29');
  });

  it('never records a NaN duration from a malformed recovered draft', ()=>{
    const args = {
      session:{ id:'recovered', dateISO:'2026-09-27', programId:'p1', title:'Upper B', blocks:[] },
      blocks:[block({ sets:[set({ completed:true })] })],
      startedAt:'not-a-timestamp',
      nowISO:'2026-09-27T10:30:00.000Z',
    };
    assert.equal(buildSessionHistoryPayload(args).durationMinutes, 1);
    assert.equal(buildSessionHistoryPayload({ ...args, startedAt:'2026-09-27T10:00:00.000Z', nowISO:'bad' }).durationMinutes, 1);
  });

  it('builds the immutable history payload with identity, notes and substitutions', ()=>{
    const startedAt = '2026-09-26T10:00:00.000Z';
    const nowISO = '2026-09-26T10:42:00.000Z';
    const payload = buildSessionHistoryPayload({
      session:{
        id:'session-1', dateISO:'2026-09-26', programId:'p1', programVersion:2,
        templateVersion:3, week:1, day:2, title:'Upper A', mode:'standard', targetMinutes:45,
      },
      blocks:[block({
        substitutionFrom:'barbell-bench-press', substitutionReason:'equipment',
        sets:[set({ completed:true, setId:'s1', origin:'prescribed', plannedSlot:0, side:'' }), set({ reps:'9', completed:false, setId:'s2', origin:'user-added' })],
      })],
      availableEquipment:['dumbbells'],
      note:'Good session',
      noteTags:['felt-strong','pain-discomfort'],
      quality:'good',
      startedAt,
      nowISO,
    });

    assert.equal(payload.durationMinutes, 42);
    assert.equal(payload.sessionDuration, 42);
    assert.equal(payload.blocks[0].sets[0].setId, 's1');
    assert.equal(payload.blocks[0].sets[1].plannedSlot, null);
    assert.equal(payload.blocks[0].sets[1].skipped, true);
    assert.equal(payload.blocks[0].sets[0].pain, true);
    assert.match(payload.note, /Felt strong/);
    assert.match(payload.note, /Pain \/ discomfort/);
    assert.match(payload.note, /Good session/);
    assert.deepEqual(payload.substitutions, [{ from:'barbell-bench-press', to:'bench-press-dumbbell', reason:'equipment' }]);
  });
});
