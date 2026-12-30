import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS, FOOD_CATEGORIES, foodsByCategory, foodById, dailyTargets, plateTotals, fuelGap } from '../src/lib/fuel.js';
import { MUSCLE_SCIENCE, REFERENCES, scienceForMuscle, weeklySetsByMuscle, setsVerdict } from '../src/lib/exerciseScience.js';
import { MUSCLES } from '../src/lib/data.js';

describe('fuel — food table and totals', () => {
  it('every food is in a real category with a positive kcal and protein number', () => {
    const categories = new Set(FOOD_CATEGORIES.map((c) => c.id));
    assert.ok(FOODS.length >= 30);
    const ids = new Set();
    for (const food of FOODS) {
      assert.ok(!ids.has(food.id), `duplicate food id ${food.id}`);
      ids.add(food.id);
      assert.ok(categories.has(food.category), `${food.id} category`);
      assert.ok(food.kcal > 0 && food.kcal < 900, `${food.id} kcal`);
      assert.ok(food.proteinG >= 0 && food.proteinG <= 60, `${food.id} protein`);
      assert.ok(food.portion && food.portion.length > 1, `${food.id} portion label`);
    }
    for (const category of FOOD_CATEGORIES) {
      assert.ok(foodsByCategory(category.id).length >= 4, `${category.id} has foods`);
    }
    assert.equal(foodById('chicken-breast').proteinG, 46);
    assert.equal(foodById('nope'), null);
  });

  it('plateTotals adds one portion per pick and ignores junk', () => {
    const totals = plateTotals({ 'chicken-breast': 1, rice: 2, nope: 3, eggs: 0, banana: -1 });
    assert.equal(totals.portions, 3);
    assert.equal(totals.kcal, 248 + 260 * 2);
    assert.equal(totals.proteinG, 46 + 5.4 * 2);
    assert.equal(totals.items.length, 2);
    assert.deepEqual(plateTotals({}), { kcal: 0, proteinG: 0, portions: 0, items: [] });
  });

  it('fuelGap compares totals with a target honestly', () => {
    const target = { kcal: 2500, proteinG: 150 };
    const short = fuelGap({ kcal: 1500, proteinG: 60 }, target);
    assert.equal(short.kcalLeft, 1000);
    assert.equal(short.proteinLeft, 90);
    assert.equal(short.verdict, 'protein short');
    const on = fuelGap({ kcal: 2400, proteinG: 148 }, target);
    assert.equal(on.verdict, 'on target');
    const over = fuelGap({ kcal: 3300, proteinG: 145 }, target);
    assert.equal(over.verdict, 'over the estimate');
    assert.equal(fuelGap({ kcal: 0, proteinG: 0 }, null), null);
  });
});

describe('fuel — daily energy and protein estimate', () => {
  it('uses Mifflin–St Jeor times an activity factor and a goal adjustment', () => {
    // 80 kg, 180 cm, 30 y man: 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5 = 1780
    const base = dailyTargets({ bodyKg: 80, heightCm: 180, ageYears: 30, sex: 'male', activityDays: 3, goal: 'general' });
    assert.equal(base.bmr, 1780);
    assert.equal(base.activityFactor, 1.45);
    assert.equal(base.kcal, Math.round((1780 * 1.45) / 10) * 10);
    assert.equal(base.proteinG, 128);

    const woman = dailyTargets({ bodyKg: 65, heightCm: 165, ageYears: 28, sex: 'female', activityDays: 4, goal: 'muscle' });
    // 650 + 1031.25 - 140 - 161 = 1380.25 -> 1380
    assert.equal(woman.bmr, 1380);
    assert.equal(woman.activityFactor, 1.6);
    assert.equal(woman.kcal, Math.round((1380 * 1.6 * 1.1) / 10) * 10);
    assert.equal(woman.proteinG, Math.round(65 * 1.9));

    const cut = dailyTargets({ bodyKg: 80, heightCm: 180, ageYears: 30, sex: 'male', activityDays: 3, goal: 'fat-loss' });
    assert.ok(cut.kcal < base.kcal);
    assert.ok(cut.proteinG > base.proteinG);

    const high = dailyTargets({ bodyKg: 80, heightCm: 180, ageYears: 30, sex: 'male', activityDays: 6, goal: 'general' });
    assert.equal(high.activityFactor, 1.75);
    assert.ok(high.kcal > base.kcal);
  });

  it('refuses implausible inputs', () => {
    assert.equal(dailyTargets({ bodyKg: 10, heightCm: 180, ageYears: 30 }), null);
    assert.equal(dailyTargets({ bodyKg: 80, heightCm: 90, ageYears: 30 }), null);
    assert.equal(dailyTargets({ bodyKg: 80, heightCm: 180, ageYears: 5 }), null);
    assert.equal(dailyTargets({}), null);
  });
});

describe('exercise science layer', () => {
  it('covers every muscle and cites real references', () => {
    for (const muscle of MUSCLES) {
      const entry = MUSCLE_SCIENCE[muscle];
      assert.ok(entry, `${muscle} has a science entry`);
      assert.ok(entry.what.length > 20 && entry.why.length > 20);
      assert.equal(entry.weeklySets.length, 2);
      assert.ok(entry.weeklySets[0] <= entry.weeklySets[1]);
      for (const ref of entry.refs) {
        const found = REFERENCES.find((r) => r.id === ref);
        assert.ok(found, `${muscle} references ${ref}`);
        assert.match(found.url, /^https:\/\//);
      }
      const science = scienceForMuscle(muscle);
      assert.equal(science.sources.length, entry.refs.length);
    }
    assert.equal(scienceForMuscle('Neck'), null);
  });

  it('counts performed sets in the last 7 days by muscle only', () => {
    const history = [
      { id: 'a', dateISO: '2026-12-28', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: 8 }, { reps: 8 }, { reps: 8 }] }, { exerciseId: 'dumbbell-row', sets: [{ reps: 10 }, { reps: 10 }] }] },
      { id: 'b', dateISO: '2026-12-22', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: 8 }, { reps: 8 }] }] },
      { id: 'c', dateISO: '2026-12-29', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: 8, skipped: true }, { reps: 8, failed: true }, { reps: 8, completed: false }, { reps: 8 }] }] },
      { id: 'd', dateISO: '2026-12-29', deletedAt: '2026-12-29T10:00:00Z', blocks: [{ exerciseId: 'bench-press-dumbbell', sets: [{ reps: 8 }] }] },
    ];
    const counts = weeklySetsByMuscle(history, '2026-12-29');
    assert.equal(counts.get('Chest'), 4); // 3 on the 28th + 1 performed on the 29th (skipped/failed/incomplete and deleted ignored)
    assert.equal(counts.get('Back'), 2);
    // Widening the window picks up the older session (2 more chest sets on the 22nd).
    assert.equal(weeklySetsByMuscle(history, '2026-12-29', { days: 8 }).get('Chest'), 6);
  });

  it('turns a weekly count into a plain verdict', () => {
    const below = setsVerdict(4, 'Chest');
    assert.equal(below.tone, 'below');
    assert.match(below.text, /starts at 10/);
    assert.equal(setsVerdict(15, 'Chest').tone, 'in-range');
    assert.equal(setsVerdict(30, 'Chest').tone, 'above');
    assert.equal(setsVerdict(3, 'Cardio'), null);
  });
});
