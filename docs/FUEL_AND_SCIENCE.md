# Fuel estimate and the science layer

Two small additions on the Exercises tab that borrow the *shape* of public training-guide sites (click a muscle → exercises, pick foods → numbers, read the evidence) without borrowing their code, data or licence problems. Nothing here is stored, uploaded or used to change training prescriptions.

## The fuel estimate (`src/lib/fuel.js`, `src/components/FuelCard.jsx`)

- **Daily target** — `dailyTargets({ bodyKg, heightCm, ageYears, sex, activityDays, goal })`:
  - Mifflin–St Jeor resting estimate: `10×kg + 6.25×cm − 5×age + (5 man | −161 woman | −78 other)`
  - × activity factor by training days (0–1 → 1.3, 2–3 → 1.45, 4–5 → 1.6, 6–7 → 1.75)
  - × goal adjustment (fat-loss −15 %, muscle +10 %, strength +5 %, endurance +2 %, general 0)
  - protein g/kg by goal: general/endurance 1.6, strength 1.8, muscle 1.9, fat-loss 2.0
- **Foods you like** — 39 foods in 5 categories (protein, carbs, vegetables, fruit, extras), each with a labelled portion and per-portion kcal + protein rounded from USDA FoodData Central (public domain). Tap a food to add one portion; totals update live (`plateTotals`) and are compared with the target (`fuelGap` → kcal left, protein left, one-word verdict).
- **Honest framing** — the card states it is an estimate from a formula and food values, not medical or dietary advice. It is not a food diary: nothing is saved (no history, no sync, no export), which is why the store schema does not change.

## The science layer (`src/lib/exerciseScience.js`)

For each muscle in the library: what it does, the weekly hard-set range the research points at, why, and the cited source:

- `MUSCLE_SCIENCE` — per muscle `what`, `weeklySets: [min, max]`, `why`, `refs`.
- `REFERENCES` — real reviews with URLs: Schoenfeld et al. 2017 (J Sports Sci, volume dose–response), Pelland et al. 2024 (meta-regression of 67 studies), Refalo et al. 2023 (proximity to failure), Morton et al. 2018 (protein plateau), WHO 2020 (activity guidelines).
- `weeklySetsByMuscle(history, todayISO, { days = 7 })` — performed sets per muscle in the last 7 days (skipped, failed and incomplete sets never count).
- `setsVerdict(sets, muscle)` — one plain line: inside the range / below it / above it.

The "The science · {muscle}" disclosure sits under the Warm-up / Exercises / Stretch tabs in `MuscleExplorer.jsx` and shows the person's own weekly count next to the range.

## Where it came from

Henry (29 Dec 2026) pointed at https://thegymguide.github.io (repo `thegymguide/thegymguide.github.io`, **no licence file**) after genneelcool's X post. That site does: click a muscle on a body → exercises, warm-up/exercises/stretch tabs, build my week, pick your dumbbells, how much to eat a day, meals from food you like, progress logger, science behind each exercise. The verified shape was rebuilt from scratch on Arise's own data and tokens (`docs/EXERCISE_3D.md` covers the 3D + muscle explorer half); **no code, data, images or text from that site or its sibling `genneel/free-trainer` was copied**. The food values come from USDA FoodData Central (public domain) and the science from the published reviews listed above.

Skipped: the progress logger (Arise's Progress tab already covers it), AI-generated equipment pictures (Arise uses its own illustrations) and the "follow on X to unlock" gate (never gate a feature on social follows).
