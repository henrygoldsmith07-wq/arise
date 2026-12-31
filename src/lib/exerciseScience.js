// exerciseScience.js — the evidence layer behind the muscle explorer: what a
// muscle does, how many hard sets a week the research points at, how many the
// person actually logged this week, and the sources for each claim.
// Pure data + counting; the numbers mirror the guidance in docs/METHODOLOGY.md.

import { EXERCISES } from './data.js';

// Weekly hard-set guidance per muscle (working sets taken close to failure).
// Sources are the review ids in REFERENCES below.
export const MUSCLE_SCIENCE = {
  Chest: {
    what: 'Presses the arm forward (the pecs), and assists the front of the shoulder.',
    weeklySets: [10, 20],
    why: 'Weekly sets show a dose–response with growth up to roughly 10–20 hard sets per muscle, with diminishing returns after that.',
    refs: ['schoenfeld2017', 'pelland2024'],
  },
  Back: {
    what: 'Pulls the arm down (lats) and back (rhomboids, mid-traps) — the mirror of the chest.',
    weeklySets: [10, 20],
    why: 'Vertical and horizontal pulling spread the load across the lats and mid-back; match pulling and pressing volumes to keep shoulders healthy.',
    refs: ['schoenfeld2017', 'pelland2024'],
  },
  Legs: {
    what: 'Quads straighten the knee, hamstrings bend it, calves push the foot down.',
    weeklySets: [12, 20],
    why: 'Quadriceps and hamstrings both respond to sets taken to within a few reps of failure; hamstrings need a hip-hinge or curl pattern, not just squats.',
    refs: ['refalo2023', 'schoenfeld2017'],
  },
  Glutes: {
    what: 'Extends the hip (glute max) and steadies the knee and pelvis (glute med).',
    weeklySets: [10, 20],
    why: 'Hip thrusts and squats train the glutes at different lengths; both count toward weekly sets.',
    refs: ['schoenfeld2017', 'pelland2024'],
  },
  Shoulders: {
    what: 'The delts lift the arm forward, out to the side and behind; the rotator cuff steadies it.',
    weeklySets: [8, 16],
    why: 'Pressing volume already loads the front delt — side delts need their own raises to add sets.',
    refs: ['schoenfeld2017'],
  },
  Arms: {
    what: 'Biceps bend the elbow and turn the forearm; triceps straighten it.',
    weeklySets: [8, 16],
    why: 'Arms get indirect sets from rows, pulldowns and presses, so direct arm work adds on top of that.',
    refs: ['schoenfeld2017', 'pelland2024'],
  },
  Core: {
    what: 'The trunk muscles resist bending, twisting and uncompensated movement.',
    weeklySets: [6, 16],
    why: 'Core work is trained through stability (planks, carries) and movement (curls, twists); anytime the trunk resists a brace counts lightly.',
    refs: ['schoenfeld2017'],
  },
  'Full body': {
    what: 'Whole-body patterns that tie the legs, hips, trunk and arms together.',
    weeklySets: [4, 12],
    why: 'Whole-body lifts are a small part of a week; their sets already land on several muscles above.',
    refs: ['pelland2024'],
  },
  Cardio: {
    what: 'Raises the heart and breathing rate to build stamina.',
    weeklySets: [0, 0],
    why: 'Cardio is measured in minutes, not sets. Aim for 150 minutes of moderate activity a week plus two strength sessions.',
    refs: ['who2020'],
  },
};

export const REFERENCES = [
  {
    id: 'schoenfeld2017',
    label: 'Schoenfeld, Ogborn & Krieger (2017). Dose–response relationship between weekly resistance training volume and increases in muscle mass. J Sports Sci 35(11).',
    url: 'https://pubmed.ncbi.nlm.nih.gov/27433992/',
  },
  {
    id: 'pelland2024',
    label: 'Pelland et al. (2024). The Resistance Training Dose Response: Meta-Regression of 67 Studies (SportRxiv preprint).',
    url: 'https://doi.org/10.51224/SRXIV.406',
  },
  {
    id: 'refalo2023',
    label: 'Refalo et al. (2023). Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis. Sports Med 53.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/36505007/',
  },
  {
    id: 'morton2018',
    label: 'Morton et al. (2018). A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. Br J Sports Med 52.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/28698222/',
  },
  {
    id: 'who2020',
    label: 'World Health Organization (2020). WHO guidelines on physical activity and sedentary behaviour.',
    url: 'https://www.who.int/publications/i/item/9789240015128',
  },
];

export function scienceForMuscle(muscle) {
  const entry = MUSCLE_SCIENCE[muscle];
  if (!entry) return null;
  return {
    ...entry,
    sources: entry.refs.map((id) => REFERENCES.find((ref) => ref.id === id)).filter(Boolean),
  };
}

function performedSets(history) {
  const out = [];
  for (const session of Array.isArray(history) ? history : []) {
    if (!session || session.deletedAt) continue;
    for (const block of session.blocks || []) {
      for (const set of block.sets || []) {
        if (!set || set.skipped || set.failed || set.completed === false) continue;
        out.push({ dateISO: session.dateISO, exerciseId: block.exerciseId });
      }
    }
  }
  return out;
}

function daysBetween(fromISO, toISO) {
  const a = Date.parse(`${String(fromISO).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(toISO).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

/**
 * Performed sets per muscle over the last `days` days ending at `todayISO`.
 * Sets that were skipped, failed or left incomplete never count.
 */
export function weeklySetsByMuscle(history, todayISO, { days = 7, exercises = EXERCISES } = {}) {
  const byId = new Map(exercises.map((ex) => [ex.id, ex]));
  const counts = new Map();
  for (const set of performedSets(history)) {
    const ago = daysBetween(set.dateISO, todayISO);
    if (ago == null || ago < 0 || ago >= days) continue;
    const entry = byId.get(set.exerciseId);
    if (!entry || entry.isStretch) continue;
    const muscle = entry.muscle;
    if (!muscle) continue;
    counts.set(muscle, (counts.get(muscle) || 0) + 1);
  }
  return counts;
}

/** One line comparing the person's week with the guidance for a muscle. */
export function setsVerdict(sets, muscle) {
  const entry = MUSCLE_SCIENCE[muscle];
  if (!entry || entry.weeklySets[1] === 0) return null;
  const [min, max] = entry.weeklySets;
  if (sets >= min && sets <= max) return { tone: 'in-range', text: `${sets} sets this week — inside the ${min}–${max} range.` };
  if (sets < min) return { tone: 'below', text: `${sets} ${sets === 1 ? 'set' : 'sets'} this week — the research range starts at ${min}.` };
  return { tone: 'above', text: `${sets} sets this week — above the ${min}–${max} range; that is fine if you are recovering well.` };
}
