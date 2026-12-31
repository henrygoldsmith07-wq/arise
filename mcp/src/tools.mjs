// tools.mjs — the MCP tool registry: names, descriptions, input schemas and
// handlers. Read tools run against a fresh snapshot of the store file; write
// tools run inside runWithStore (serialised, atomic, dry-run aware).

import { runWithStore, readStoreFile } from './store.mjs';
import { validateArgs } from './validate.mjs';
import {
  ToolError,
  getTrainingContext,
  listWorkouts,
  getWorkout,
  getSchedule,
  listProgrammes,
  getProgramme,
  searchExercisesOp,
  getExerciseOp,
  getExerciseHistory,
  getExerciseProgress,
  getMuscleVolumeReport,
  getConsistencyReport,
  listPersonalBests,
  getRecoveryReadiness,
  getTrainingCalendar,
  getTrainingSetup,
  getAriseMethod,
  startProgramme,
  generateProgrammeOp,
  createWorkout,
  editWorkout,
  moveWorkout,
  logSet,
  logWorkout,
  deleteWorkout,
  updateTrainingSetup,
} from './engine.mjs';

const dateSchema = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Calendar date, YYYY-MM-DD.' };

const loggedSetSchema = {
  type: 'object',
  properties: {
    reps: { type: 'number', minimum: 0.5, maximum: 1000, description: 'Reps performed.' },
    weightKg: { type: 'number', minimum: 0, maximum: 1000, description: 'Load in kg. Omit or 0 for bodyweight.' },
    rpe: { type: 'number', minimum: 1, maximum: 10, description: 'RPE 1–10 (optional).' },
    failed: { type: 'boolean', description: 'Mark the set as failed.' },
    skipped: { type: 'boolean', description: 'Mark the set as skipped (not performed).' },
    assistedKg: { type: 'number', minimum: 0, maximum: 500, description: 'Assistance in kg for assisted lifts (optional).' },
    pain: { type: 'boolean', description: 'Flag pain/discomfort on this set (optional).' },
  },
  required: ['reps'],
};

const loggedExerciseSchema = {
  type: 'object',
  properties: {
    exerciseId: { type: 'string', minLength: 1, description: 'Exercise id from search_exercises (or a custom exercise id).' },
    sets: { type: 'array', minItems: 1, maxItems: 30, items: loggedSetSchema, description: 'Sets performed for this exercise.' },
  },
  required: ['exerciseId', 'sets'],
};

const plannedExerciseSchema = {
  type: 'object',
  properties: {
    exerciseId: { type: 'string', minLength: 1, description: 'Exercise id from search_exercises.' },
    sets: {
      description: 'Either a whole number of sets (with reps as a target string) or an array of planned sets [{ reps, weightKg? }].',
      oneOf: [{ type: 'integer', minimum: 1, maximum: 20 }, { type: 'array', minItems: 1, maxItems: 20, items: { type: 'object', properties: { reps: { type: 'number', minimum: 1, maximum: 1000 } }, required: ['reps'] } }],
    },
    reps: { type: 'string', maxLength: 20, description: 'Rep target such as "8–12", "5" or "30–45s" when sets is a number.' },
    restSec: { type: 'number', minimum: 0, maximum: 900, description: 'Rest between sets in seconds (default 90).' },
    loadHint: { type: 'string', maxLength: 40, description: 'Optional load note, e.g. "light dumbbells".' },
    position: { type: 'integer', minimum: 0, maximum: 30, description: 'Insert position for add_exercise (default end).' },
  },
  required: ['exerciseId', 'sets'],
};

const editOperationSchema = {
  type: 'object',
  properties: {
    op: {
      type: 'string',
      enum: ['add_exercise', 'remove_exercise', 'replace_exercise', 'move_exercise', 'update_exercise', 'add_set', 'update_set', 'remove_set'],
      description:
        'add_exercise / remove_exercise / replace_exercise / move_exercise work on scheduled and logged workouts; update_exercise edits a scheduled prescription; add_set / update_set / remove_set edit logged sets.',
    },
    exerciseId: { type: 'string', description: 'Target exercise id (for remove/replace/move/update and set operations).' },
    replacementId: { type: 'string', description: 'New exercise id for replace_exercise.' },
    toIndex: { type: 'integer', minimum: 0, maximum: 30, description: 'Destination index for move_exercise.' },
    position: { type: 'integer', minimum: 0, maximum: 30, description: 'Insert position for add_exercise.' },
    sets: { description: 'For add_exercise / update_exercise: number of sets or an array of planned sets.', oneOf: [{ type: 'integer', minimum: 1, maximum: 20 }, { type: 'array', items: { type: 'object' } }] },
    reps: { description: 'For update_exercise / update_set: rep target or performed reps.', oneOf: [{ type: 'number' }, { type: 'string' }] },
    restSec: { type: 'number', minimum: 0, maximum: 900 },
    loadHint: { type: 'string', maxLength: 40 },
    index: { type: 'integer', minimum: 0, maximum: 60, description: 'Set index (0-based) for update_set / remove_set.' },
    set: loggedSetSchema,
    weightKg: { type: 'number', minimum: 0, maximum: 1000 },
    rpe: { type: 'number', minimum: 1, maximum: 10 },
    failed: { type: 'boolean' },
    skipped: { type: 'boolean' },
    assistedKg: { type: 'number', minimum: 0, maximum: 500 },
    pain: { type: 'boolean' },
  },
  required: ['op'],
};

const OBJECT = { type: 'object', additionalProperties: false };

export const TOOLS = [
  {
    name: 'get_training_context',
    title: 'Get training context',
    readOnly: true,
    description:
      'One-call snapshot of the athlete: profile and kit, active programme and progress, today/next scheduled session, recent training volume and streak, muscle volume bands, latest readiness check-in. Start here before answering any training question.',
    inputSchema: {
      ...OBJECT,
      properties: { days: { type: 'integer', minimum: 1, maximum: 365, description: 'Window for recent volume and sessions (default 28).' } },
    },
    run: (store, args, env) => getTrainingContext(store, args, env),
  },
  {
    name: 'list_workouts',
    title: 'List logged workouts',
    readOnly: true,
    description:
      'List completed (logged) workouts newest first, with per-exercise top sets, set counts and volume. Filter by date range or exercise. Use get_workout for one session in full, and get_schedule for planned sessions.',
    inputSchema: {
      ...OBJECT,
      properties: {
        from: dateSchema,
        to: dateSchema,
        exerciseId: { type: 'string', description: 'Only sessions that logged this exercise.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows to return (default 20).' },
        offset: { type: 'integer', minimum: 0, maximum: 10000, description: 'Rows to skip for paging.' },
      },
    },
    run: (store, args, env) => listWorkouts(store, args, env),
  },
  {
    name: 'get_workout',
    title: 'Get a workout in full',
    readOnly: true,
    description: 'Full detail for one logged workout (every block and set, flags, volume, PRs) or one scheduled session. Pass the id from list_workouts or get_schedule.',
    inputSchema: { ...OBJECT, properties: { id: { type: 'string', minLength: 1, description: 'Workout or scheduled session id.' } }, required: ['id'] },
    run: (store, args, env) => getWorkout(store, args, env),
  },
  {
    name: 'get_schedule',
    title: 'Get the schedule',
    readOnly: true,
    description:
      'The active programme\'s dated sessions with status (planned/done), exercises, set counts and rep targets. Filter by date range; set includeCompleted false for upcoming sessions only.',
    inputSchema: {
      ...OBJECT,
      properties: {
        from: dateSchema,
        to: dateSchema,
        includeCompleted: { type: 'boolean', description: 'Include completed sessions (default true).' },
      },
    },
    run: (store, args, env) => getSchedule(store, args, env),
  },
  {
    name: 'list_programmes',
    title: 'List programmes',
    readOnly: true,
    description: 'Built-in programmes and the user\'s custom templates, with the active programme and its progress. Call get_programme for the week-by-week plan, start_programme to make one active.',
    inputSchema: { ...OBJECT, properties: {} },
    run: (store, args, env) => listProgrammes(store, args, env),
  },
  {
    name: 'get_programme',
    title: 'Get a programme',
    readOnly: true,
    description: 'Week-by-week plan for a built-in programme, a custom template or the active programme (id omitted or "active"): workouts, exercises, sets, rep targets, rest. Active programmes also include dated scheduled sessions.',
    inputSchema: {
      ...OBJECT,
      properties: { programmeId: { type: 'string', description: 'Programme id from list_programmes; omit for the active one.' } },
    },
    run: (store, args, env) => getProgramme(store, args, env),
  },
  {
    name: 'search_exercises',
    title: 'Search exercises',
    readOnly: true,
    description:
      'Search the exercise library (324 exercises) by name, muscle, equipment, level or tag. Returns id, muscles, equipment, tags, whether it fits the user\'s kit, whether a 3D demo exists, and the user\'s history with it (sessions, last performed, best e1RM). Sort by recent, never, most-performed or name.',
    inputSchema: {
      ...OBJECT,
      properties: {
        query: { type: 'string', maxLength: 80, description: 'Words to match in the exercise name (e.g. "bench press").' },
        muscle: { type: 'string', enum: ['Chest', 'Back', 'Legs', 'Glutes', 'Shoulders', 'Arms', 'Core', 'Full body', 'Cardio'] },
        equipment: { type: 'string', description: 'Equipment id: bodyweight, dumbbells, barbell, bands, kettlebell, pullup-bar, bench, cable, machine.' },
        level: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
        tag: { type: 'string', description: 'Tag id: compound, isolation, unilateral, push, pull, explosive, conditioning, core-stability, low-impact, grip, mobility.' },
        availableOnly: { type: 'boolean', description: 'Only exercises that fit the user\'s kit.' },
        performedOnly: { type: 'boolean', description: 'Only exercises the user has actually logged.' },
        sort: { type: 'string', enum: ['relevance', 'name', 'recent', 'never', 'most-performed'], description: 'Result order (default relevance).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Results per page (default 20).' },
        offset: { type: 'integer', minimum: 0, maximum: 10000 },
      },
    },
    run: (store, args) => searchExercisesOp(store, args),
  },
  {
    name: 'get_exercise',
    title: 'Get an exercise',
    readOnly: true,
    description:
      'Full detail for one exercise: muscles, equipment, level, tags, cues, step-by-step instructions, common mistakes, coaching guidance (setup, execution, breathing, safety, easier/harder variations), substitutions, 3D demo availability, and the user\'s history with it plus the engine\'s next target.',
    inputSchema: { ...OBJECT, properties: { exerciseId: { type: 'string', minLength: 1, description: 'Exercise id from search_exercises.' } }, required: ['exerciseId'] },
    run: (store, args) => getExerciseOp(store, args),
  },
  {
    name: 'get_exercise_history',
    title: 'Get exercise history',
    readOnly: true,
    description: 'Performed sets for one exercise grouped by session (newest first) with top set, volume and e1RM, plus all-time bests and the engine\'s next target with its reason.',
    inputSchema: {
      ...OBJECT,
      properties: {
        exerciseId: { type: 'string', minLength: 1 },
        from: dateSchema,
        to: dateSchema,
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Sessions to return (default 10).' },
      },
      required: ['exerciseId'],
    },
    run: (store, args) => getExerciseHistory(store, args),
  },
  {
    name: 'get_exercise_progress',
    title: 'Get exercise progress',
    readOnly: true,
    description: 'Session-by-session progression for one exercise: best set, estimated 1RM (capped Epley), volume and performed sets, oldest to newest, with the change between the first and last point.',
    inputSchema: {
      ...OBJECT,
      properties: {
        exerciseId: { type: 'string', minLength: 1 },
        limit: { type: 'integer', minimum: 2, maximum: 100, description: 'Most recent sessions to include (default 20).' },
      },
      required: ['exerciseId'],
    },
    run: (store, args) => getExerciseProgress(store, args),
  },
  {
    name: 'get_muscle_volume_report',
    title: 'Get muscle volume report',
    readOnly: true,
    description:
      'Performed working sets by muscle over a window (default 28 days): total sets, weekly average, rough landmark band, days since last trained, top exercises; plus 4-week volume landmarks and goal-relative balance advice.',
    inputSchema: { ...OBJECT, properties: { days: { type: 'integer', minimum: 1, maximum: 365, description: 'Window in days (default 28).' } } },
    run: (store, args, env) => getMuscleVolumeReport(store, args, env),
  },
  {
    name: 'get_consistency_report',
    title: 'Get consistency report',
    readOnly: true,
    description: 'Training consistency: sessions and training days in a window, sessions per week, current and longest day streak, gaps of 7+ days, recent training dates, and schedule adherence (planned due vs completed vs missed).',
    inputSchema: { ...OBJECT, properties: { days: { type: 'integer', minimum: 7, maximum: 365, description: 'Window in days (default 28).' } } },
    run: (store, args, env) => getConsistencyReport(store, args, env),
  },
  {
    name: 'list_personal_bests',
    title: 'List personal bests',
    readOnly: true,
    description: 'Best estimated 1RM, heaviest set and best bodyweight reps per exercise from logged history, plus the most recent PR events (per rep band). Filter by muscle.',
    inputSchema: {
      ...OBJECT,
      properties: {
        muscle: { type: 'string', enum: ['Chest', 'Back', 'Legs', 'Glutes', 'Shoulders', 'Arms', 'Core', 'Full body', 'Cardio'] },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Exercises to return (default 30).' },
      },
    },
    run: (store, args, env) => listPersonalBests(store, args, env),
  },
  {
    name: 'get_recovery_readiness',
    title: 'Get recovery readiness',
    readOnly: true,
    description: 'Latest readiness check-in (sleep, soreness, motivation, score) and a per-muscle recovery heuristic from logged sets: which muscles are ready, recovering or fresh (never trained). Not medical advice.',
    inputSchema: { ...OBJECT, properties: {} },
    run: (store, args, env) => getRecoveryReadiness(store, args, env),
  },
  {
    name: 'get_training_calendar',
    title: 'Get training calendar',
    readOnly: true,
    description: 'Calendar days with completed sessions (from history) and planned sessions (from the schedule). Pass a month ("2026-12") or a from/to range; defaults to the current month.',
    inputSchema: {
      ...OBJECT,
      properties: {
        month: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'Month as YYYY-MM.' },
        from: dateSchema,
        to: dateSchema,
      },
    },
    run: (store, args, env) => getTrainingCalendar(store, args, env),
  },
  {
    name: 'get_training_setup',
    title: 'Get training setup',
    readOnly: true,
    description: 'The user\'s training setup: onboarding profile (goal, level, location, days, kit, plate/dumbbell config), units and experience, custom exercises, latest body weight, custom templates, and the vocabulary of valid goal/level/location/muscle/equipment ids.',
    inputSchema: { ...OBJECT, properties: {} },
    run: (store, args, env) => getTrainingSetup(store, args, env),
  },
  {
    name: 'get_arise_method',
    title: 'Read how Arise decides',
    readOnly: true,
    description: 'How Arise\'s engine works (progression, volume landmarks, readiness, e1RM, schedule, data model) so recommendations can be explained accurately. Pass a topic or omit for the overview.',
    inputSchema: {
      ...OBJECT,
      properties: { topic: { type: 'string', enum: ['overview', 'progression', 'volume', 'readiness', 'strength', 'schedule', 'data'] } },
    },
    run: (store, args) => getAriseMethod(args),
  },

  // ── Writes ────────────────────────────────────────────────────────────────
  {
    name: 'start_programme',
    title: 'Start a programme',
    readOnly: false,
    description:
      'Make a built-in programme or a custom template active, scheduling every session from a start date (default today). Refuses to overwrite an active schedule unless replace: true is passed. Pair with dryRun: true to preview.',
    inputSchema: {
      ...OBJECT,
      properties: {
        programmeId: { type: 'string', minLength: 1, description: 'Programme id from list_programmes.' },
        startDateISO: dateSchema,
        replace: { type: 'boolean', description: 'Replace an existing active schedule (default false).' },
        dryRun: { type: 'boolean', description: 'Return what would happen without saving.' },
      },
      required: ['programmeId'],
    },
    run: (store, args, env) => startProgramme(store, args, env),
  },
  {
    name: 'generate_programme',
    title: 'Generate a programme from the profile',
    readOnly: false,
    description:
      'Generate a dated programme from the athlete\'s profile with Arise\'s own generator (goal, level, days per week, available time, kit, preferences, history), with every substitution and reason returned. Pass preview: true to see the plan without saving; otherwise it becomes the active schedule.',
    inputSchema: {
      ...OBJECT,
      properties: {
        daysPerWeek: { type: 'integer', minimum: 1, maximum: 7 },
        goal: { type: 'string', enum: ['strength', 'muscle', 'endurance', 'fat-loss', 'general'] },
        level: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
        location: { type: 'string', enum: ['home', 'gym', 'outdoor', 'limited'] },
        availableMinutes: { type: 'integer', minimum: 10, maximum: 300 },
        equipment: { type: 'array', maxItems: 12, items: { type: 'string' }, description: 'Equipment ids to use instead of the onboarding kit.' },
        startDateISO: dateSchema,
        preview: { type: 'boolean', description: 'Preview only — do not save or replace the active schedule.' },
        dryRun: { type: 'boolean', description: 'Alias for preview when true.' },
      },
    },
    run: (store, args, env) => generateProgrammeOp(store, { ...args, preview: args.preview === true || args.dryRun === true }, env),
  },
  {
    name: 'create_workout',
    title: 'Create a planned workout',
    readOnly: false,
    description:
      'Create a one-off workout on a date in the schedule: title and exercises with sets and rep targets. It joins the active schedule (or starts a custom one). Log it later with log_workout or log_set, edit it with edit_workout, move it with move_workout.',
    inputSchema: {
      ...OBJECT,
      properties: {
        dateISO: dateSchema,
        title: { type: 'string', maxLength: 80 },
        exercises: { type: 'array', minItems: 1, maxItems: 30, items: plannedExerciseSchema },
        dryRun: { type: 'boolean' },
      },
      required: ['exercises'],
    },
    run: (store, args, env) => createWorkout(store, args, env),
  },
  {
    name: 'edit_workout',
    title: 'Edit a workout',
    readOnly: false,
    description:
      'Edit a scheduled session or a logged workout. Pass operations (add/remove/replace/move exercise; update_exercise for scheduled sets/reps/rest; add_set/update_set/remove_set for logged sets) or replace the whole exercises list. Also edits title, date and note.',
    inputSchema: {
      ...OBJECT,
      properties: {
        id: { type: 'string', minLength: 1, description: 'Workout or scheduled session id.' },
        dateISO: dateSchema,
        title: { type: 'string', maxLength: 80 },
        note: { type: 'string', maxLength: 2000 },
        exercises: { type: 'array', minItems: 1, maxItems: 30, items: { type: 'object' }, description: 'Full replacement list (planned or logged form depending on the session).' },
        operations: { type: 'array', minItems: 1, maxItems: 40, items: editOperationSchema },
        dryRun: { type: 'boolean' },
      },
      required: ['id'],
    },
    run: (store, args, env) => editWorkout(store, args, env),
  },
  {
    name: 'move_workout',
    title: 'Move a planned workout',
    readOnly: false,
    description: 'Reschedule a planned session to a new date. Refuses to land on a day that already has another planned session unless allowSameDay: true.',
    inputSchema: {
      ...OBJECT,
      properties: {
        id: { type: 'string', minLength: 1, description: 'Scheduled session id from get_schedule.' },
        dateISO: dateSchema,
        allowSameDay: { type: 'boolean' },
        dryRun: { type: 'boolean' },
      },
      required: ['id', 'dateISO'],
    },
    run: (store, args, env) => moveWorkout(store, args, env),
  },
  {
    name: 'log_set',
    title: 'Log one set',
    readOnly: false,
    description:
      'Log a performed set (reps, optional weightKg and RPE) for an exercise. It appends to today\'s planned session if there is one, or to the latest session on that date, or creates a new logged workout. Returns the set, session totals, any PR hit and the engine\'s next target. Pass sessionId or setIndex to target a specific session/set.',
    inputSchema: {
      ...OBJECT,
      properties: {
        exerciseId: { type: 'string', minLength: 1 },
        reps: { type: 'number', minimum: 0.5, maximum: 1000 },
        weightKg: { type: 'number', minimum: 0, maximum: 1000, description: 'Load in kg; omit or 0 for bodyweight.' },
        rpe: { type: 'number', minimum: 1, maximum: 10 },
        dateISO: dateSchema,
        sessionId: { type: 'string', description: 'Target a specific scheduled session or logged workout.' },
        setIndex: { type: 'integer', minimum: 0, maximum: 60, description: 'Replace the set at this index (or append when equal to the set count).' },
        title: { type: 'string', maxLength: 80, description: 'Title when a new session is created.' },
        note: { type: 'string', maxLength: 2000 },
        assistedKg: { type: 'number', minimum: 0, maximum: 500 },
        failed: { type: 'boolean' },
        dryRun: { type: 'boolean' },
      },
      required: ['exerciseId', 'reps'],
    },
    run: (store, args, env) => logSet(store, args, env),
  },
  {
    name: 'log_workout',
    title: 'Log a complete workout',
    readOnly: false,
    description:
      'Log a whole completed workout in one call: exercises with their performed sets. Uses the planned session on that date if there is one (and marks it done), otherwise creates a logged session. Returns volume, PRs hit and next targets.',
    inputSchema: {
      ...OBJECT,
      properties: {
        dateISO: dateSchema,
        title: { type: 'string', maxLength: 80 },
        note: { type: 'string', maxLength: 2000 },
        durationMinutes: { type: 'integer', minimum: 1, maximum: 600 },
        sessionId: { type: 'string', description: 'Log into a specific scheduled session or replace a specific logged workout.' },
        exercises: { type: 'array', minItems: 1, maxItems: 30, items: loggedExerciseSchema },
        dryRun: { type: 'boolean' },
      },
      required: ['exercises'],
    },
    run: (store, args, env) => logWorkout(store, args, env),
  },
  {
    name: 'delete_workout',
    title: 'Delete a workout',
    readOnly: false,
    description:
      'Permanently delete a logged workout from history (and set its scheduled session back to planned), or cancel a planned session. Requires confirm: true — without it the call explains what would be removed and changes nothing.',
    inputSchema: {
      ...OBJECT,
      properties: {
        id: { type: 'string', minLength: 1 },
        confirm: { type: 'boolean', description: 'Must be true to delete.' },
        removeFromSchedule: { type: 'boolean', description: 'Also remove the scheduled session instead of resetting it to planned.' },
        dryRun: { type: 'boolean' },
      },
      required: ['id'],
    },
    run: (store, args, env) => deleteWorkout(store, args, env),
  },
  {
    name: 'update_training_setup',
    title: 'Update training setup',
    readOnly: false,
    description: 'Change the athlete\'s training setup: goal, level, location, days per week, available minutes, equipment kit, preferred/disliked exercises, units (kg/lb) or display experience.',
    inputSchema: {
      ...OBJECT,
      properties: {
        goal: { type: 'string', enum: ['strength', 'muscle', 'endurance', 'fat-loss', 'general'] },
        level: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
        location: { type: 'string', enum: ['home', 'gym', 'outdoor', 'limited'] },
        daysPerWeek: { type: 'integer', minimum: 1, maximum: 7 },
        availableMinutes: { type: 'integer', minimum: 10, maximum: 300 },
        equipment: { type: 'array', maxItems: 12, items: { type: 'string' } },
        preferredExerciseIds: { type: 'array', maxItems: 50, items: { type: 'string' } },
        dislikedExerciseIds: { type: 'array', maxItems: 50, items: { type: 'string' } },
        units: { type: 'string', enum: ['kg', 'lb'] },
        experience: { type: 'string', enum: ['simple', 'standard', 'expert'] },
        dryRun: { type: 'boolean' },
      },
    },
    run: (store, args, env) => updateTrainingSetup(store, args, env),
  },
];

const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

export function findTool(name) {
  return BY_NAME.get(name) || null;
}

export function listTools({ readOnly = false } = {}) {
  return TOOLS.filter((t) => !readOnly || t.readOnly).map(({ name, title, description, inputSchema }) => ({
    name,
    title,
    description,
    inputSchema,
    annotations: { readOnlyHint: Boolean(BY_NAME.get(name)?.readOnly), destructiveHint: name === 'delete_workout' },
  }));
}

function toolText(result) {
  const text = JSON.stringify(result, null, 2);
  return text.length > 60000 ? `${text.slice(0, 60000)}\n…[truncated ${text.length - 60000} chars]` : text;
}

export function toolResult(result, { isError = false } = {}) {
  const payload = isError ? { error: String(result?.message || result) } : result;
  return {
    content: [{ type: 'text', text: toolText(payload) }],
    ...(isError ? { isError: true } : { structuredContent: payload }),
  };
}

/**
 * Execute one tool call. Returns an MCP CallToolResult. Tool errors are
 * reported as isError results (per the MCP spec) rather than protocol errors.
 */
export async function executeTool(name, rawArgs, { paths, today, dryRun = false, readOnly = false, logger = console } = {}) {
  const tool = BY_NAME.get(name);
  if (!tool) {
    const error = new Error(`Unknown tool: ${name}`);
    error.rpcCode = -32602;
    throw error;
  }
  const args = rawArgs == null ? {} : rawArgs;
  const invalid = validateArgs(tool.inputSchema, args, 'arguments');
  if (invalid.length) return toolResult({ message: `Invalid arguments: ${invalid.join('; ')}` }, { isError: true });
  if (!tool.readOnly && readOnly) {
    return toolResult({ message: `This server is read-only, so ${name} is disabled. Start it without --read-only (or use a write token) to allow changes.` }, { isError: true });
  }
  const env = { today, dryRun: dryRun || args.dryRun === true, nowISO: new Date().toISOString() };
  try {
    if (tool.readOnly) {
      const { store } = readStoreFile(paths.dataFile);
      const result = await tool.run(store, args, env);
      return toolResult(result);
    }
    const outcome = await runWithStore({ file: paths.dataFile, dryRun: env.dryRun }, (store) => tool.run(store, args, env));
    const result = outcome.result ?? outcome;
    if (outcome.dryRun) {
      return toolResult({ dryRun: true, saved: false, ...result, note: 'Dry run: nothing was saved.' });
    }
    return toolResult({ ...(outcome.persisted ? { saved: true } : {}), ...result });
  } catch (error) {
    if (error instanceof ToolError || error?.name === 'ToolError') {
      return toolResult({ message: error.message, ...(error.details ? { details: error.details } : {}) }, { isError: true });
    }
    logger?.error?.(`[arise-mcp] ${name} failed: ${error?.stack || error}`);
    return toolResult({ message: `${name} failed: ${error?.message || 'unexpected error'}` }, { isError: true });
  }
}
