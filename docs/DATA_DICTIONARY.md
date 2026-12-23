# Data dictionary

Every field Arise stores and what it means. The canonical store is
recomposed from fifteen IndexedDB object stores (see
`docs/STORAGE_SCHEMA.md` for the storage mechanics); this page is the
vocabulary.

## Identity and IDs

IDs are branded strings (`exerciseId`, `sessionId`, `programId`,
`templateId`) validated by Arise's local runtime schemas on every write. Records also carry
provenance metadata:

| Field | Meaning |
|---|---|
| `id` | stable identifier; upserts de-duplicate on it |
| `savedAt` | ISO timestamp of the last write to the record; the LWW tie-breaker in merges and sync |
| `dataSource` | where the record came from: `manual`, `import`, `adapter`, `generator` |
| `provenance` | for recommendation/outcome pairs: policy version, priors version, snapshot basis |
| `deletedAt` / tombstones | soft-delete flag; tombstone records carry deletions into merges/sync |

## Onboarding (profile store)

| Field | Meaning |
|---|---|
| `goal` | strength / hypertrophy / endurance / general — drives rep ranges, policy defaults, volume advice priority |
| `location` | gym / home / outdoors — biases conditioning and equipment honesty |
| `equipment[]` | the honest kit list; the hard gate on recommendations |
| `level` | training experience tier; sets priors until history takes over |
| `daysPerWeek`, `availableMinutes` | schedule resampling and time-cap enforcement |
| `preferredExerciseIds[]` / `dislikedExerciseIds[]` | ranking biases (likes float, dislikes excluded) |
| `plateConfig` | bar weight, per-side plate inventory, dumbbell pairs, machine increment — makes barbell/dumbbell/machine targets achievable-by-construction |

## Schedule (programme store)

| Field | Meaning |
|---|---|
| `programId`, `startDateISO` | what was started and when |
| `sessions[]` | dated sessions: `id`, `dateISO`, `week`, `day`, `title`, `blocks[]`, `status` (`planned` / `done` / `missed` / `skipped`) |
| `blocks[]` | exercise blocks: `exerciseId`, `sets` prescription, optional `substitutionFrom` + `substitutionReason` |

## History (sessions + sets stores)

| Field | Meaning |
|---|---|
| `dateISO` | local date the workout was actually performed; the primary history index |
| `scheduledDateISO?` | original scheduled date when it differs from `dateISO` (for example, starting an upcoming session early) |
| `startedAt` / `finishedAt` / `savedAt` / `durationMinutes` | timing; `savedAt` is the merge tie-breaker |
| `programId` / `templateVersion` / `week` / `day` | what prescribed this session |
| `equipmentSnapshot[]` | kit at training time — old sessions stay interpretable after onboarding changes |
| `substitutions[]` | `{ from, to, reason }` audit trail |
| `exerciseOrder[]` | actual order performed |
| `blocks[].sets[]` | `{ reps, weightKg, rpe, side, rom, assistedKg, tempo, completed, skipped, failed, pain, setType? }` — all optional beyond reps; blanks are legitimate (bodyweight). `setType` is `drop` or `failure` (a failure set with no RPE is saved as RPE 10) |
| `blocks[].warmupSets[]?` | `{ reps, weightKg }` — sets the lifter tagged as warm-ups; kept apart from `sets[]` so volume, fatigue, PR and follow-through math never count them |
| `gym?` | where the session was trained (one line, ≤40 chars); optional |
| `note` / `noteTags[]` | free-text note plus structured quick tags (pain, soreness, quality) |
| `painDiscomfort?`, `skippedSetsCount?` | session-level signals feeding quality weighting and guardrails |

## Events (events store)

Consent-gated measurement records: `{ id, schemaVersion, type, at, …payload }`.
Types include set-logging time, session abandonment, recommendation
acceptance/rejection. Exportable and clearable independently; the events
ledger never feeds the engine.

## Readiness

Per-entry `{ dateISO, sleep, soreness, motivation }` (plus derived score
0–100). Dated at or before the session to count; future entries cannot
classify past sessions.

## Evaluation ledger (recommendations / outcomes / adaptations)

- `recommendations`: the frozen pre-workout snapshot — target session identity (`targetSessionId` for new records), scheduled due date, basis (visible session count, previous best, training-age phase, priors version, policy version), the prescription, confidence/uncertainty/evidence.
- `outcomes`: what actually happened for the targeted session.
- `adaptations`: programme-level changes with their basis and evidence.
- All three live in stores that dashboards read and the engine never does.

## Preferences (profile store)

| Field | Meaning |
|---|---|
| `units` | `kg` / `lb` display |
| `theme` | null (system) / light / dark |
| `soundCues`, `voiceCoach`, `voiceRate` | rest audio + speech settings |
| `haptics` | vibration patterns on/off |
| `gymPrefs` | portable Gym Mode settings such as focus-by-default and per-exercise rest presets |
| `syncEnabled` + `sync` | sync toggle + WebDAV config — **device-local by policy: stripped from exports, denied on import** |
| `telemetryEnabled`, `pulseEnabled`, `healthSummaryEnabled` | independent, revocable consents (null = never asked) |
| `accessibility` | `largeText`, `highContrast`, `reduceMotion` |

## Weekly review (profile store)

| Field | Meaning |
|---|---|
| `lastWeeklyReviewAck` | last accepted review key (`week:YYYY-MM-DD`), or null; keeps the same review from being asked again after reload |

## Health summary (optional adapter)

`{ source, asOf, steps?, sleepHours?, weightKg?, restingHeartRate? }` — a
small derived summary only, never raw health history. Consent-gated,
minimised by design.

## Training experiments (experiments store)

One row per self-run A/B question ("does 16 weekly chest sets beat 12?").
Arise records the claim the user made and measures the outcome from logged
history only — experiments are measurement, never treatment: the ledger
never feeds the recommender. Rows travel in backups/sync like custom
templates (union by id; a terminal `completed`/`cancelled` status outranks
mere recency in merges).

| Field | Meaning |
|---|---|
| `id` | deterministic `exp:YYYY-MM-DD:N` (prefix + creation date + counter) |
| `status` | `draft` / `active` / `completed` / `cancelled` — only the last two are terminal |
| `name`, `question` | what is being tested, phrased measurably (preset-backed) |
| `metric` | `strength` (weekly mean of best e1RM) or `session-quality` (weekly mean sessionQuality score) |
| `mode` | `exercise` (one movement) or `muscle` (all exercises of a muscle group) |
| `exerciseId`, `comparatorExerciseId` | scope; the comparator is optional context, never required |
| `startDateISO`, `expectedEndISO` | the two-phase window: logged history before `startDateISO` is the baseline, from `startDateISO` on is the intervention (no separate pre-phase exists in the row — weeks fully before start classify as `pre`) |
| `baselineDays`, `interventionDays` | phase lengths in days (priors-clamped, defaults from `priors.experiments`) |
| `minimumSessions` | intervention sessions required before a conclusion is allowed |
| `interventionNote` | what the user SAID they changed — recorded as a claim, never verified |
| `presetId` | which `EXPERIMENT_PRESETS` entry seeded the row, if any |
| `result` | `improved` / `no-difference` / `worse` / `inconclusive` — null until concluded; `inconclusive` is the honest default when sample size or variance gates fail |
| `concludedAtISO`, `conclusionNote` | when it was called and the auto/plain-language conclusion |
| `cancelledAtISO` | set on cancel; observations stay for the record |
| `deletedAt` | soft-delete tombstone, carried into merges/sync like templates |

Evaluations are computed on demand (`evaluateExperiment`), never stored:
phase means, effect size vs the minimal detectable effect, and a
`low`/`medium`/`high` confidence derived from week counts, intervention
sessions and whether the diff clears the noise floor.

## Quarantine / snapshots / archive / tombstones

Support stores: boot-failure quarantine payloads, rolling local backup
snapshots, archived old history, and deletion tombstones for merge/sync.
See `docs/STORAGE_SCHEMA.md`.
