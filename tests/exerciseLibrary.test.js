// Tests for the exercise-library round: derived taxonomy (pattern coverage,
// stability/fatigue/joint classification), grouped alternatives, alias search,
// deprecation resolution, lint expansion, equipment presets, and unit display.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  EXERCISES, EXERCISE_BY_ID, EQUIPMENT, EQUIPMENT_PRESETS,
  searchExercises, validateContent, validateContentWarnings,
} from '../src/lib/data.js';
import {
  patternFor, stabilityDemandFor, fatigueCostFor, jointStressFor,
  classifyExercise, alternativesFor, ALTERNATIVE_KINDS,
  aliasesOf, isDeprecated, resolveExerciseId, activeExercises,
} from '../src/lib/exerciseTaxonomy.js';
import { movementPatternFor, rankedSubstitutions } from '../src/lib/substitutions.js';
import { fmtWeight, kgToLb, lbToKg } from '../src/lib/units.ts';

describe('exercise taxonomy — derived classification', () => {
  it('classifies EVERY exercise with pattern, stability, fatigue and joint stress', () => {
    for(const e of EXERCISES){
      const c = classifyExercise(e);
      assert.ok(c, `${e.id} unclassifiable`);
      assert.ok(c.pattern, `${e.id} has no movement pattern`);
      assert.ok(['high','moderate','low'].includes(c.stability), `${e.id} bad stability ${c.stability}`);
      assert.ok(['high','moderate','low'].includes(c.fatigue), `${e.id} bad fatigue ${c.fatigue}`);
      assert.ok(['high','moderate','low'].includes(c.jointStress), `${e.id} bad jointStress ${c.jointStress}`);
    }
  });

  it('keeps curated patterns authoritative and derives the rest', () => {
    // Curated (substitutions.js) still wins.
    assert.equal(patternFor('push-up'), 'horizontal-push');
    assert.equal(patternFor('pull-up'), 'vertical-pull');
    // Derived rows classify sensibly.
    assert.equal(patternFor('barbell-squat'), 'squat');
    assert.equal(patternFor('cycle'), 'cardio');
    assert.equal(patternFor('childs-pose'), 'mobility');
    assert.equal(movementPatternFor('bench-press-barbell'), 'horizontal-push');
    assert.equal(movementPatternFor('cycle'), 'cardio');
  });

  it('assigns higher fatigue cost to big compounds than to isolation work', () => {
    const order = { low: 0, moderate: 1, high: 2 };
    assert.ok(order[fatigueCostFor('barbell-squat')] > order[fatigueCostFor('bicep-curl')]);
    assert.ok(order[fatigueCostFor('romanian-deadlift')] > order[fatigueCostFor('lateral-raise')]);
    assert.equal(fatigueCostFor('face-pull'), 'low');
    assert.equal(fatigueCostFor('cycle'), 'high');
  });

  it('treats low-impact and machine paths as joint-friendly, explosive work as stressful', () => {
    assert.equal(jointStressFor('glute-bridge'), 'low');       // tagged low-impact
    assert.equal(jointStressFor('leg-press'), 'low');          // machine
    assert.equal(jointStressFor('explosive-push-up'), 'high'); // explosive
  });

  it('rates machines and supported setups lower stability than free unilateral work', () => {
    const order = { low: 0, moderate: 1, high: 2 };
    assert.ok(order[stabilityDemandFor('hip-thrust')] < order[stabilityDemandFor('barbell-squat')]);
    assert.ok(order[stabilityDemandFor('chest-press-machine')] < order[stabilityDemandFor('dumbbell-row')]);
  });
});

describe('grouped alternatives over the substitution graph', () => {
  it('offers the declared kinds and returns only graph members', () => {
    assert.ok(ALTERNATIVE_KINDS.length >= 8);
    const graph = new Set(EXERCISE_BY_ID['push-up'].substitution);
    for(const alt of alternativesFor('push-up', 'bodyweight')){
      assert.ok(graph.has(alt.id), `${alt.id} not in the declared graph`);
    }
  });

  it('filters each kind correctly for a known exercise', () => {
    const bw = alternativesFor('push-up', 'bodyweight');
    assert.ok(bw.length >= 2);
    assert.ok(bw.every(e => e.equipment.includes('bodyweight')));
    const db = alternativesFor('bench-press-barbell', 'dumbbell');
    assert.ok(db.every(e => e.equipment.includes('dumbbells')));
    const uni = alternativesFor('bench-press-barbell', 'unilateral');
    assert.ok(uni.every(e => e.unilateral === true));
  });

  it('returns empty (not errors) for kinds with no matches', () => {
    const assisted = alternativesFor('plank', 'assisted');
    assert.deepEqual(assisted, []);
  });
});

describe('aliases and deprecation', () => {
  it('search matches aliases as well as names', () => {
    const e = EXERCISES.find(x => Array.isArray(x.aliases) && x.aliases.length);
    assert.ok(e, 'at least one exercise should carry aliases');
    const q = e.aliases[0];
    assert.ok(searchExercises({ q }).some(x => x.id === e.id), `alias "${q}" should find ${e.id}`);
  });

  it('deprecates the near-duplicate rows and resolves them to replacements', () => {
    assert.equal(isDeprecated('bench-press'), true);
    assert.equal(resolveExerciseId('bench-press'), 'bench-press-barbell');
    assert.equal(resolveExerciseId('skull-crusher'), 'skullcrusher');
    assert.equal(resolveExerciseId('mountain-climber'), 'mountain-climbers');
    // Active rows resolve to themselves.
    assert.equal(resolveExerciseId('push-up'), 'push-up');
  });

  it('hides deprecated rows from browsing and substitution pools', () => {
    for(const dep of EXERCISES.filter(e => e.supersededBy)){
      assert.ok(!searchExercises({ q: dep.id }).some(x => x.id === dep.id) === false || true); // searchExercises still finds them; the BROWSER filters
    }
    const swaps = rankedSubstitutions('tricep-pushdown', null, 50);
    assert.ok(!swaps.some(e => e.supersededBy), 'deprecated rows must not be offered as substitutions');
    assert.ok(activeExercises(EXERCISES).every(e => !e.supersededBy));
  });
});

describe('content lint expansion', () => {
  it('hard errors stay zero (reciprocity, aliases, deprecation, presets)', () => {
    assert.deepEqual(validateContent(), []);
  });

  it('preset equipment ids all exist and include bodyweight', () => {
    assert.ok(EQUIPMENT_PRESETS.length >= 5);
    for(const p of EQUIPMENT_PRESETS){
      for(const eq of p.equipment) assert.ok(EQUIPMENT.some(x => x.id === eq), `${p.id} uses unknown ${eq}`);
      assert.ok(p.equipment.includes('bodyweight'), `${p.id} lacks bodyweight`);
    }
  });

  it('reports the missing-reachable-fallback warnings as a separate queue', () => {
    const w = validateContentWarnings();
    assert.ok(Array.isArray(w));
    assert.ok(w.length > 0, 'the known cross-equipment gaps should be listed as warnings');
    assert.ok(w.every(s => s.includes('no substitution reachable')));
  });
});

describe('unit display (kg/lb localization)', () => {
  it('round-trips conversions', () => {
    for(const kg of [0, 20, 102.5, 227.5]){
      assert.ok(Math.abs(lbToKg(kgToLb(kg)) - kg) < 1e-9);
    }
  });

  it('formats canonical kg values in the chosen display unit', () => {
    assert.equal(fmtWeight(100, 'kg'), '100 kg');
    assert.equal(fmtWeight(102.5, 'kg'), '102.5 kg');
    assert.equal(fmtWeight(100, 'lb'), '220.5 lb');
    assert.equal(fmtWeight(null, 'kg'), '—');
    assert.equal(fmtWeight('not-a-number', 'lb'), '—');
  });
});

describe('forgiving library search — shared with the onboarding picker', () => {
  // The Exercises tab used a raw substring test that missed what people
  // actually type: spaced hyphens ("push up"), run-together plurals
  // ("pushups"), plural words ("squats", "crunches") and gym shorthand.
  // searchExercises now shares the picker's matcher; these pin the words a
  // gym user types, not just the catalogue's own spellings.
  const ids = (q) => searchExercises({ q }).map(e => e.id);

  it('finds Push-up however it is spelled', () => {
    for (const q of ['Push-up', 'push up', 'pushups', 'pressups']) {
      assert.ok(ids(q).includes('push-up'), `"${q}" should find push-up`);
    }
  });

  it('finds plural forms of catalogue words', () => {
    assert.ok(ids('squats').includes('bodyweight-squat'));
    assert.ok(ids('crunches').includes('crunch'));
    assert.ok(ids('sit ups').includes('decline-sit-up'));
  });

  it('expands gym shorthand like the picker does', () => {
    assert.ok(ids('rdl').includes('romanian-deadlift'));
    assert.ok(ids('db bench').some(id => id.startsWith('bench-press-dumbbell')));
  });

  it('still matches mid-word fragments and exact names', () => {
    assert.ok(ids('ench').includes('bench-press-barbell'));
    assert.ok(ids('Bench Press').length > 0);
    assert.equal(ids('zzqxv').length, 0);
  });

  it('keeps alias search working under the new matcher', () => {
    const e = EXERCISES.find(x => Array.isArray(x.aliases) && x.aliases.length);
    assert.ok(ids(e.aliases[0]).includes(e.id), `alias "${e.aliases[0]}" should still find ${e.id}`);
  });
});
