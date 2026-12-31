// fuel.js — a small, honest daily fuel estimate: how much energy and protein a
// day roughly needs, and what a handful of foods the person already likes adds
// up to. Pure data + arithmetic, no storage, no network, no tracking.
//
// Numbers are rounded from USDA FoodData Central (public domain) per standard
// portion. The energy target is the Mifflin–St Jeor resting estimate times an
// activity factor and a goal adjustment — an estimate, not a prescription, and
// never medical or dietary advice.

const GOAL_ADJUSTMENT = {
  'fat-loss': -0.15,
  muscle: 0.1,
  strength: 0.05,
  endurance: 0.02,
  general: 0,
};

const PROTEIN_PER_KG = {
  'fat-loss': 2.0,
  muscle: 1.9,
  strength: 1.8,
  endurance: 1.6,
  general: 1.6,
};

export const FOOD_CATEGORIES = [
  { id: 'protein', label: 'Protein' },
  { id: 'carbs', label: 'Carbs' },
  { id: 'veg', label: 'Vegetables' },
  { id: 'fruit', label: 'Fruit' },
  { id: 'extras', label: 'Extras' },
];

// Per-portion values (kcal, protein g) rounded from USDA FoodData Central.
export const FOODS = [
  { id: 'chicken-breast', name: 'Chicken breast', category: 'protein', portion: '150 g cooked', kcal: 248, proteinG: 46 },
  { id: 'turkey-breast', name: 'Turkey breast', category: 'protein', portion: '150 g cooked', kcal: 203, proteinG: 44 },
  { id: 'lean-beef', name: 'Lean beef mince', category: 'protein', portion: '150 g cooked', kcal: 326, proteinG: 39 },
  { id: 'salmon', name: 'Salmon fillet', category: 'protein', portion: '150 g', kcal: 312, proteinG: 38 },
  { id: 'tuna-tin', name: 'Tuna (tin, water)', category: 'protein', portion: '1 tin, 145 g drained', kcal: 168, proteinG: 38 },
  { id: 'eggs', name: 'Eggs', category: 'protein', portion: '2 large', kcal: 144, proteinG: 12.6 },
  { id: 'greek-yogurt', name: 'Greek yogurt (0%)', category: 'protein', portion: '200 g', kcal: 118, proteinG: 20 },
  { id: 'cottage-cheese', name: 'Cottage cheese', category: 'protein', portion: '200 g', kcal: 196, proteinG: 22 },
  { id: 'whey', name: 'Whey protein', category: 'protein', portion: '1 scoop, 30 g', kcal: 120, proteinG: 24 },
  { id: 'tofu', name: 'Firm tofu', category: 'protein', portion: '150 g', kcal: 175, proteinG: 16 },
  { id: 'lentils', name: 'Lentils, cooked', category: 'protein', portion: '200 g', kcal: 232, proteinG: 18 },
  { id: 'chickpeas', name: 'Chickpeas, cooked', category: 'protein', portion: '200 g', kcal: 328, proteinG: 18 },
  { id: 'milk', name: 'Semi-skimmed milk', category: 'protein', portion: '250 ml', kcal: 125, proteinG: 8.5 },
  { id: 'cheddar', name: 'Cheddar', category: 'protein', portion: '30 g', kcal: 121, proteinG: 7.5 },
  { id: 'rice', name: 'White rice, cooked', category: 'carbs', portion: '200 g', kcal: 260, proteinG: 5.4 },
  { id: 'brown-rice', name: 'Brown rice, cooked', category: 'carbs', portion: '200 g', kcal: 222, proteinG: 5.2 },
  { id: 'pasta', name: 'Pasta, cooked', category: 'carbs', portion: '200 g', kcal: 262, proteinG: 10 },
  { id: 'oats', name: 'Porridge oats', category: 'carbs', portion: '60 g dry', kcal: 233, proteinG: 7.8 },
  { id: 'wholemeal-bread', name: 'Wholemeal bread', category: 'carbs', portion: '2 slices', kcal: 174, proteinG: 6.4 },
  { id: 'potato', name: 'Potato, boiled', category: 'carbs', portion: '250 g', kcal: 218, proteinG: 5 },
  { id: 'sweet-potato', name: 'Sweet potato', category: 'carbs', portion: '250 g', kcal: 215, proteinG: 4 },
  { id: 'quinoa', name: 'Quinoa, cooked', category: 'carbs', portion: '180 g', kcal: 216, proteinG: 8 },
  { id: 'wrap', name: 'Wholemeal wrap', category: 'carbs', portion: '1 large', kcal: 186, proteinG: 6 },
  { id: 'broccoli', name: 'Broccoli', category: 'veg', portion: '150 g', kcal: 51, proteinG: 4.2 },
  { id: 'spinach', name: 'Spinach', category: 'veg', portion: '100 g', kcal: 23, proteinG: 2.9 },
  { id: 'peppers', name: 'Peppers', category: 'veg', portion: '150 g', kcal: 47, proteinG: 1.5 },
  { id: 'tomatoes', name: 'Tomatoes', category: 'veg', portion: '150 g', kcal: 27, proteinG: 1.4 },
  { id: 'carrots', name: 'Carrots', category: 'veg', portion: '150 g', kcal: 62, proteinG: 1.4 },
  { id: 'mixed-salad', name: 'Mixed salad', category: 'veg', portion: '100 g', kcal: 20, proteinG: 1.5 },
  { id: 'banana', name: 'Banana', category: 'fruit', portion: '1 medium', kcal: 105, proteinG: 1.3 },
  { id: 'apple', name: 'Apple', category: 'fruit', portion: '1 medium', kcal: 95, proteinG: 0.5 },
  { id: 'berries', name: 'Berries', category: 'fruit', portion: '150 g', kcal: 86, proteinG: 1.1 },
  { id: 'orange', name: 'Orange', category: 'fruit', portion: '1 medium', kcal: 62, proteinG: 1.2 },
  { id: 'grapes', name: 'Grapes', category: 'fruit', portion: '150 g', kcal: 104, proteinG: 1.1 },
  { id: 'olive-oil', name: 'Olive oil', category: 'extras', portion: '1 tbsp, 14 g', kcal: 119, proteinG: 0 },
  { id: 'peanut-butter', name: 'Peanut butter', category: 'extras', portion: '2 tbsp, 32 g', kcal: 188, proteinG: 8 },
  { id: 'almonds', name: 'Almonds', category: 'extras', portion: '30 g', kcal: 174, proteinG: 6.3 },
  { id: 'hummus', name: 'Hummus', category: 'extras', portion: '100 g', kcal: 166, proteinG: 7.9 },
  { id: 'dark-chocolate', name: 'Dark chocolate', category: 'extras', portion: '25 g', kcal: 150, proteinG: 2 },
];

const FOOD_BY_ID = new Map(FOODS.map((food) => [food.id, food]));

export function foodsByCategory(category) {
  return FOODS.filter((food) => food.category === category);
}

export function foodById(id) {
  return FOOD_BY_ID.get(id) || null;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Daily energy + protein target for one person.
 * `activityDays` is training days per week (0–7); `goal` is an Arise goal id.
 * Returns null when the inputs are missing or implausible.
 */
export function dailyTargets({ bodyKg, heightCm, ageYears, sex = 'other', activityDays = 3, goal = 'general' } = {}) {
  const kg = Number(bodyKg);
  const cm = Number(heightCm);
  const years = Number(ageYears);
  if (!Number.isFinite(kg) || kg < 30 || kg > 300) return null;
  if (!Number.isFinite(cm) || cm < 120 || cm > 230) return null;
  if (!Number.isFinite(years) || years < 14 || years > 100) return null;
  const constant = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  const bmr = 10 * kg + 6.25 * cm - 5 * years + constant;
  const days = clamp(Number(activityDays) || 0, 0, 7);
  const factor = days <= 1 ? 1.3 : days <= 3 ? 1.45 : days <= 5 ? 1.6 : 1.75;
  const adjustment = GOAL_ADJUSTMENT[goal] ?? 0;
  const kcal = Math.round((bmr * factor * (1 + adjustment)) / 10) * 10;
  const proteinG = Math.round(kg * (PROTEIN_PER_KG[goal] ?? 1.6));
  return {
    kcal,
    proteinG,
    proteinPerKg: Number((proteinG / kg).toFixed(1)),
    bmr: Math.round(bmr),
    activityFactor: factor,
    goalAdjustment: adjustment,
  };
}

/**
 * Totals for the foods a person picked. `picks` maps food id → portions
 * (defaults to 1). Unknown ids and non-positive portions are ignored.
 */
export function plateTotals(picks = {}) {
  let kcal = 0;
  let proteinG = 0;
  let portions = 0;
  const items = [];
  for (const [id, raw] of Object.entries(picks || {})) {
    const food = FOOD_BY_ID.get(id);
    const count = Number(raw);
    if (!food || !Number.isFinite(count) || count <= 0) continue;
    items.push({ ...food, portions: count });
    kcal += food.kcal * count;
    proteinG += food.proteinG * count;
    portions += count;
  }
  return { kcal: Math.round(kcal), proteinG: Math.round(proteinG * 10) / 10, portions, items };
}

/** How a plate compares with the daily target: remaining kcal, protein and a short verdict. */
export function fuelGap(totals, target) {
  if (!target) return null;
  const kcalLeft = Math.round(target.kcal - totals.kcal);
  const proteinLeft = Math.round((target.proteinG - totals.proteinG) * 10) / 10;
  let verdict = 'on target';
  if (proteinLeft > target.proteinG * 0.15) verdict = 'protein short';
  else if (proteinLeft < -target.proteinG * 0.15) verdict = 'protein over';
  else if (kcalLeft > target.kcal * 0.2) verdict = 'room for more';
  else if (kcalLeft < -target.kcal * 0.2) verdict = 'over the estimate';
  return { kcalLeft, proteinLeft, verdict };
}
