// guide.mjs — how Arise decides things, for agents explaining a recommendation.
// A compact summary of docs/METHODOLOGY.md; the doc stays the source of truth.

const TOPICS = {
  overview: {
    title: 'How Arise decides things',
    text: [
      'Arise is a local-first training companion. Every recommendation is pure and deterministic: the same history produces the same answer.',
      'Pipeline: prior-only slicing (only sessions on or before the workout date) → quality-weighted trends over 1/3/6/12-week windows → versioned progression policy (conservative / standard / aggressive / maintenance) → double progression (reps first, then load) → plate-aware load rounding.',
      'One bad session never moves the next target by itself; deloads and plateau calls need sustained evidence.',
      'Arise never invents exercises: substitutions, progressions and regressions are real ids from the library.',
      'Arise is training guidance, not medical advice.',
    ],
  },
  progression: {
    title: 'Progression (double progression)',
    text: [
      'Work in the rep range for the exercise; add reps until the top of the range is reached on the working sets, then add load and reset to the bottom of the range.',
      'Load is rounded to what the kit can actually make: barbell plates from the user\'s plate inventory, dumbbells from the entered rack, machine stacks by the stack increment (plates.js).',
      'Bodyweight lifts that top out on reps move along a variant ladder (for example push-up → wide → diamond → archer → weighted) when a harder rung exists and fits the user\'s kit.',
      'Reads: recommendNext() in src/lib/progression.js; recommendation snapshots and supersede provenance ride on the runner.',
    ],
  },
  volume: {
    title: 'Volume and muscle balance',
    text: [
      'Performed working sets are counted per muscle (skipped, failed and unfinished sets never count).',
      'Landmarks are rough context, not targets: low < 3 weekly sets, maintenance 3–6, moderate 6–10, high 10+.',
      'Balance advice is relative to the goal\'s priority muscles — a priority muscle at half its expected share is flagged under-trained even when absolute numbers look fine.',
      'Reads: volumeLandmarks() and volumeBalanceAdvice() in src/lib/analytics.js.',
    ],
  },
  readiness: {
    title: 'Readiness and recovery',
    text: [
      'A check-in records sleep, soreness and motivation (1–5 each) for a date; the score is computed by the engine\'s readinessScore().',
      'Recovery readiness in get_recovery_readiness is a simple days-since heuristic from logged sets: 0–1 days = recently trained, 2+ = ready, never = fresh.',
      'A single rough day does not trigger a deload; sustained low readiness does.',
    ],
  },
  strength: {
    title: 'Strength estimates (e1RM)',
    text: [
      'e1RM is the Epley estimate: weight × (1 + reps / 30), with reps capped at 12 so high-rep sets cannot overstate max strength.',
      'Bodyweight and unweighted sets carry no e1RM; compare reps or variants for those.',
      'PRs are tracked per rep band (1, 3, 5, 8, 12) and need at least ~1 kg over the previous best to count.',
      'Reads: e1rm() in src/lib/trainingMath.js, prEvents() in src/lib/personalRecords.js.',
    ],
  },
  schedule: {
    title: 'Programmes and schedule',
    text: [
      'A programme is weeks of workouts; starting one dates every session from the start date (two-day spacing inside a week, each week anchored to the start date).',
      'Completing a session upserts its history row by session id — completing the same session twice replaces it instead of duplicating it.',
      'Re-planning shifts missed sessions to the next free days and never folds two sessions onto one day.',
      'Kit adaptation swaps exercises the user\'s equipment cannot do and records the reason.',
    ],
  },
  data: {
    title: 'Data model and privacy',
    text: [
      'The canonical store is one JSON snapshot: history[] (completed sessions with blocks and sets), activeSchedule (planned sessions), onboarding, preferences, customTemplates, readinessLog, bodyweightLog, programHistory, gymPrefs, experiments, tombstones.',
      'Sets store reps, weightKg and rpe as strings (empty string = unset); a session id is shared between a scheduled session and its completed history row.',
      'Arise has no hosted account. The MCP server reads and writes a local store file; exporting writes the same arise.export.v1 envelope the app imports.',
    ],
  },
};

export function methodologyGuide(topic = null) {
  const key = topic ? String(topic).toLowerCase() : null;
  if (key && TOPICS[key]) return { topic: key, ...TOPICS[key], topics: Object.keys(TOPICS) };
  return {
    topic: 'overview',
    ...TOPICS.overview,
    topics: Object.keys(TOPICS),
    sections: Object.fromEntries(Object.entries(TOPICS).map(([id, t]) => [id, t.title])),
  };
}
