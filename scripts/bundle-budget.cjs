#!/usr/bin/env node
// bundle-budget.cjs — enforce bundle size budgets as a build/CI gate.
//
// Baselines (this branch, measured locally after route splitting):
//   boot (index + vendor, gzip): 160.8 kB → budget 190 kB
//   single lazy chunk (gzip):     37 kB   → budget 45 kB (largest is the
//                                            analytics worker, on-demand)
//   total JS (gzip):             305.3 kB → budget 310 kB (worker included;
//                                            it never blocks the main thread)
//
// Re-baseline history: 300 → 310 kB with the resilience/expansion round
// (support diagnostics, salvage export, share codes, voice input, CSV
// importers, print report) — all lazy-route code, boot budget unchanged.
//
// 310 → 325 kB with the exercise-instruction round: every programme-used
// exercise now ships setup steps and common mistakes. This is primary
// product content in the data module, not incidental dependency/code growth;
// boot and largest-lazy budgets stay unchanged.
//
// 325 → 330 kB with the prospective-prescription audit trail: frozen snapshot
// identity (prescriptionId/revision) and supersede provenance
// (supersedesPrescriptionId/previousExerciseId/changeReason) plus the early
// observed follow-through signal. This is the requested evidence-chain feature
// in the core progression/product modules (boot chunk), not dependency growth;
// boot (184.3) and largest-lazy (43.0) budgets stay unchanged.
//
// boot 190 → 195 kB and total 330 → 340 kB with the learning layer: named
// prospective outcome labels, prospective-only calibration with sample-gated
// shrinkage, and history-derived conservative personalisation. longitudinal.js
// is reached from App (boot) so the classifier/calibration land in the boot
// chunk, and the same code is bundled into the on-demand analytics worker
// (largest-lazy 45 → 48). All of it is requested product logic, not incidental
// dependency growth; headroom above measured (boot 191.2, lazy 45.1, total 335.4).
//
// total 340 → 342 kB with the prospective field-validation round: the
// gradeable prospective field comparison (evaluation.js, also bundled into the
// analytics worker), pooled prospective comparison + local field-study status
// (fieldStudy.js), logging-friction stats (telemetry.js), the coaching-evidence
// selector (product.js) and the two runner instrumentations plus the expert
// Coaching-evidence / field-study-status surfaces. Requested product logic in
// boot + worker chunks, not dependency growth; measured boot 194.1 (budget 195
// unchanged), largest-lazy 46.9 (budget 48 unchanged), total 341.6.
//
// boot 195 → 196 kB and total 342 → 344 kB with the assigned-arm validation
// fix: pooled assigned-arm comparison with participant-clustered bootstrap
// (fieldStudy.js), shadow-evidence labelling (evaluation.js), primary-based
// coaching evidence + shadow diagnostic (product.js), write-time timing/target
// gating plus the value-free interaction taxonomy and friction v2
// (telemetry.js), and field-commit/swap/add instrumentation in both runners.
// Measured boot 195.0, largest-lazy 47.0 (budget 48 unchanged), total 343.0.
//
// total 344 → 345 kB with the participant-identity integrity pass: the
// canonical participantOf/participantOfStore helpers in longitudinalCore
// (imported from both evaluation and fieldStudy, boot + worker chunks), the
// between-person clustered-bootstrap branch, and the study-loader
// restoration of participant-consented exports. Zero identity drift — one
// person is one participant everywhere. Boot and largest-lazy budgets
// unchanged (195.1 / 47.1); measured total 344.1.
//
// total 345 → 346 kB with the observed-evidence scoping pass: the shared
// all/prospective/trusted scope helpers, trusted-only observed summaries and
// shadow gates in evaluation, and the trusted-scoped dashboard metrics with
// separate diagnostic disclosure in evidenceMetrics. Requested product logic
// in boot + worker chunks, not dependency growth; boot (195.5) and
// largest-lazy (47.4) budgets unchanged; measured total 345.3.
//
// total 346 → 347 kB with the per-mode timing pass: value-free mode:enter
// anchors (runner mount + gym toggle) and the latest-entry anchor lookup in
// the friction core. Requested product logic, not dependency growth; boot
// (195.5) and largest-lazy (47.4) budgets unchanged; measured total 346.0.
//
// total 358 → 359 kB with the study-lifecycle pass: withdraw/rejoin actions,
// the full eligibility→consent→export→withdraw onboarding card, and the
// participation.js state machine in the More chunk. Operator-side study
// modules (cohortOps.js, productSuccess.js) ship ZERO bundle bytes — they are
// imported only by scripts/ and tests/. Boot (196.2) and largest-lazy (47.4)
// unchanged; measured total 358.1.
//
// total 357 → 358 kB with the guided both-arms treatment pass: one shared
// application path in guidedMode (reps/load/assistance, value-diffed so
// re-application is a no-op), the generalised study-policy disclosure line,
// and the treatment.js extraction. Guided now executes whichever arm it was
// assigned — the same prescription recorded, displayed and performed. Requested
// product logic, no dependency growth; boot (196.1) and largest-lazy (47.4)
// unchanged; measured total 357.1.
//
// boot 196 → 197 kB and total 347 → 357 kB with the competitive-gaps pass:
// the exercise teaching layer (derived setup/execution/breathing/mistakes/
// safety/progressions content + the lazy TeachingPanel chunk + richer browser
// detail), the template editor (rest, reorder, duplicate, kit preview —
// isolated in a lazy templateEditor module so boot never pays for it), the
// peer-device sync registry, the study self-onboarding card, and the
// participant-balanced friction report wiring. All requested product
// content/logic in existing chunks, no new dependencies; largest-lazy
// unchanged (47.4 ≤ 48); measured boot 196.1, total 356.1.
//
// total 359 → 362 kB with the dedicated study-export boundary pass: the study
// serializers move OUT of export.js into a dedicated lazy-loaded studyExport.js
// chunk (every scalar type-locked — hostile shapes fail closed to null), so the
// study export no longer rides in the backup path. The lazy chunk's own closure
// (longitudinal, telemetry, exportPolicy data-source adapters) is the +2.4 kB;
// MoreView, boot and every other chunk are byte-identical, and boot (196.2 ≤ 197)
// plus largest-lazy (47.4 ≤ 48) budgets are UNCHANGED — user-perceived load is
// untouched. Re-baseline is the documented total only; measured total 361.8.
//
// total 362 → 367 kB with the opt-in feedback triage product surface:
// redaction, semantic classifier labels, conservative confidence bands, the
// local metadata-only review store, and the operator review UI. Boot and the
// largest lazy chunk remain within their existing budgets; measured total 365.9.
//
// total 367 → 368 kB with the consent-scope/share-separation pass: independent
// feedback and coach-routing permissions, explicit redacted-share preview,
// and deterministic lane-only coach routing. Boot and largest-lazy budgets
// remain unchanged; measured total 367.5.
//
// total 368 → 369 kB with the user-facing AI coach lane router: deterministic
// intent routing now gates the existing explanation call, with classifier.dev
// used only as an opted-in semantic fallback. Boot and largest-lazy budgets
// remain unchanged; measured total 368.3.
//
// total 369 → 367 kB after compacting the generated exercise-illustration
// registry: 295 runtime records now retain only upstream slug/type/secondary
// muscle/stretch data, while name/equipment/primary muscle come from Arise's
// canonical exercise catalogue and the universal 3-frame shape is a constant.
// The generator dependency is declared and CI checks the committed registry is
// reproducible. Measured total 364.9 kB; boot/largest-lazy are unchanged.
//
// analytics worker 47.2 → 10.5 kB after making its evaluation input explicit:
// the main thread now passes the ledger (workers cannot read localStorage), and
// the worker imports only pure evaluation aggregation instead of the full
// recommendation-recording/study graph. Total measured 327.9 kB and the
// largest lazy chunk is now MoreView at 31.8 kB. Lock in that recovered
// headroom rather than spending it immediately.
//
// boot 192.9 → 110.1 kB after making Today/Onboarding true route boundaries,
// moving exercise recommendations into the already-lazy Exercise Browser and
// pinning the shared 200 kB source catalogue to its own 26.4 kB gzip chunk.
// Linux CI measures total gzip at 342.3 kB after route/settings splitting; the
// increase from 327.9 kB is duplicated chunk wrapper/shared-module overhead, not
// new product logic. Lock the boot gain in aggressively and keep only narrow
// total headroom above the authoritative CI measurement.
//
// total 345 → 349 kB with the backup/sync/rollback trustworthiness pass:
// portable archived history (live + archived in every full backup, encrypted
// backup and sync payload), single-transaction atomic snapshots, the canonical
// recompose-then-gate rollback check, deterministic singleton merges (active
// workout/schedule revision, per-exercise Gym rest presets, portable prefs),
// newest-wins tombstone union with entity-aware application, tombstone-aware
// archive/restore, and fail-closed study merges. No new product surface, no
// dependency growth; boot (113.8 ≤ 120) and largest-lazy (26.4 ≤ 34) budgets
// are UNCHANGED. Measured total 348.6. Conscious re-baseline for required
// correctness infrastructure; revisit only by shipping less code, never more
// budget.
//
// total 349 → 351 kB with the data-loss-protection pass: the once-per-device
// persistent-storage request after the first logged session (storageQuota.js),
// backup recency ("Last backup: N days ago", overdue at >14 days or >=10
// sessions) shown in More plus a quiet Today nudge, and one-tap backup export
// through navigator.share({ files }) with a download fallback (nativeShare.js
// + backupService.exportFullBackup). This is the requested top-priority
// durability work in small, lazily-loaded modules — not dependency growth and
// not incidental code. Boot and largest-lazy budgets are UNCHANGED
// (114.0 ≤ 120, 26.4 ≤ 34); measured total is 350.1, so ~1 kB of binding
// headroom is retained above it.
//

// The budgets are regression bounds with headroom, not aspirations: a change
// that crosses one must either undo the bloat or consciously re-baseline here
// and say why in the PR.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const dist = path.join(__dirname, '..', 'dist');
if(!fs.existsSync(dist)){
  console.error('bundle-budget: dist/ missing — run the build first.');
  process.exit(2);
}

const BOOT_BUDGET_KB = 120;
// largest lazy 34 → 35 kB (2026-12-17, note snippet picker pass): the demo
// fixture in demoData.js (leaves chunk) now carries seeded, contextual session
// notes so demo mode exercises the notes journal, search and the picker
// together. Product demo content, on-demand chunk; boot budget unchanged.
const CHUNK_BUDGET_KB = 35;
// total 351 → 364 kB with the adaptive-programming product pass: the training
// experiment engine (trainingExperiments.js, lazy via ProgressView), the
// cross-exercise plateau investigation (plateauInvestigation.js, lazy), the
// post-workout quality debrief (workoutQualityReport.js riding the lazy
// workoutService chunk), and the why-changed explanation trail on the Today
// hero — measured on the tree that also merges origin/main's XP/performance/
// settings refactor, which restructured the boot chunk (boot 108.8) and adds
// its own product code. All new feature logic is lazy-route; largest-lazy
// 26.4 unchanged; measured total 363.4.
//
// total 364 → 369 kB with the session-speed & clarity round: swap-time
// e1RM-equivalent carry (sessionRunnerModel), the on-row plate-check line and
// working-set guide (SessionRunner/SetRow), the first-run programme shelf
// (programShelf.js + TrainView cards), and the local 4-week progression
// preview (progressionPreview.js + lazy ProgressionPreview). TrainView's own
// chunk grows (shelf cards); boot 108.8 and largest-lazy 26.4 unchanged;
// measured total 366.4.
//
// total 369 → 381 kB with the adaptive-coach product pass: the unified
// coaching orchestration layer (lib/coach/coachingState.js) feeding Today's
// What's different / Why / After-the-workout sections and the time-budget
// fit strip, the progressive-disclosure WhyExplainer, the programme-lifecycle
// timeline (ProgrammeLifecycle), the personal training-model card
// (lib/coach/trainingProfile.js + TrainingProfileCard), weekly-review
// learnings + per-row confidence, post-workout debrief confidence, the
// question-first experiment entry and the first-plan auto-start on onboarding
// completion. All of it lives in lazy routes (Today/Progress chunks) — boot
// 109.1 (≤120) and largest-lazy 26.4 unchanged; no new dependencies;
// measured total 378.7. The paired bundle-diff allowance moves 10 → 15 kB in
// the workflow with the same rationale (advisory gate, consciously overridden
// for requested product logic).
// total 381 → 386 kB with the local-first AI coach: coachingState.js +
// trainingProfile.js land in the AiCoachSettings chunk (it already imported
// both transitively), adding the localCoach.js answerer which composes prose
// from their outputs. The exercise-name lookup previously pulled the full
// catalogue into that chunk; it now resolves through coaching state, keeping
// the delta to the prose template itself. No new dependencies. Boot (109.7
// ≤ 120) and largest-lazy (26.4 ≤ 34) budgets UNCHANGED; measured total 385.8.
// NOTE: the pre-existing baseline on Node 22 (CI) measured ~385.5 kB — this
// re-baseline reconciles local (Node 24) and CI measurements.
// total 387 → 389 kB with the correctness + surfaced-intelligence pass: the
// prescription reference set now comes from the best working set of the last
// session instead of its last set (progression.js + sessionBestSummaries), and
// ProgressView finally renders two engine outputs that were computed and
// unit-tested for years but never imported by a component — volume balance per
// goal-priority muscle (volumeBalanceAdvice) and pooled left/right imbalance
// (sideImbalance + isUnilateralExercise). These are lazy-route/Progress chunks,
// not boot: boot (109.9 ≤ 120) and largest-lazy (26.4 ≤ 34) are UNCHANGED,
// which is what user-perceived load actually depends on. Measured total 387.5,
// so ~1.5 kB of binding headroom is retained above it.
// total 389 → 391 kB with the coach follow-up memory round: antecedent
// resolution ("and for rows?" / "and?") in localCoach + coachService, the
// lift-token matcher shared by intent builders, the variant-ladder step/total
// metadata in progression.js and its rendering in the policy Simple explanation,
// and the two follow-up labels in the settings panel. All requested product
// logic in lazy/settings chunks; boot (110.5 ≤ 120) and largest-lazy (26.4 ≤ 34)
// budgets are UNCHANGED, which is what user-perceived load depends on. Measured
// total 389.9, ~1.1 kB of binding headroom retained above it.
//
// total 391 → 393 kB with the coach-in-the-main-loop pass: the surfaced
// on-device coach (CoachPanel, lazy) now answers after the Weekly Review on
// Today and after the "Am I improving?" assessment on Progress — the entire
// local coach (localCoach + coachingState + trainingProfile) was previously
// reachable only through More → Settings → "AI coach (optional)". The new
// CoachPanel chunk (1.8 kB) plus the re-homed shared localCoach chunk (4.8 kB)
// is partially offset by deduplication at the cross-chunk import sites. The
// Today/Progress entry points cost nothing (the panel is lazy()); the panel
// decl lives after the React import so module init order is intact (a lazy
// reference above its import crashed the view). Boot (110.5 ≤ 120) and
// largest-lazy (26.4 ≤ 34) budgets are UNCHANGED, which is what user-perceived
// load depends on. Requested product surface, no new dependencies; measured
// total 393.0, headroom retained above it.
// total 393 → 396 kB with the weekly-review continuity pass: the review's
// recovery row now reads the engine's graduated verdict (mesocycle.js already
// computes readinessDecision; the card stopped re-deriving with an unbounded
// 8-row average), and backlog item 6 ships — the week exports as Markdown
// through the existing share path (weeklyReviewMarkdown.js, a pure builder
// riding the already-loaded Weekly Review card; ~0.7 kB, no new dependency).
// Boot (110.5 ≤ 120) and largest-lazy (26.4 ≤ 34) budgets are UNCHANGED,
// which is what user-perceived load depends on. Measured total 394.7.
// Requested product surface, no new dependencies.
// total 393 → 397 kB across the weekly-review continuity and check-in-surface
// passes: the review's recovery row now reads the engine's graduated verdict
// (readinessDecision) plus the week's check-in coverage; the week exports as
// Markdown through the existing share path (weeklyReviewMarkdown.js, a pure
// builder riding the already-loaded review card); and the check-in channel
// gains user-visible surfaces — a zero-coverage nudge on the Today check-in
// line (it always rendered; the nudge is a caption, one pure helper away),
// a bounded 14-day direction read (readinessTrend) shown on the Progress
// assessment and quoted by the coach, and the Train recommendation hero
// mounting the lazy CoachPanel with the scorer's stored reasons. No new
// dependency; boot (110.6 ≤ 120) and largest-lazy (26.4 ≤ 34) budgets
// UNCHANGED — what user-perceived load depends on. Measured total 396.3.
// total 397 → 405 kB with the sync/offline correctness pass (WebDAV folder
// creation, conditional writes + conflict retry, encryption-mode detection —
// all in the lazy sync chunks, +0.5 kB). The total had been raised by 1–4 kB
// in nearly every PR, sitting within 0.1 kB of the line, so it gated nothing
// and failed the next change by default. It now carries ~2% headroom; boot
// (110.6 ≤ 120) and largest-lazy (26.4 ≤ 34) remain the strict gates for what
// users actually wait on. Measured total 397.4.
//
// Headroom cut (budget unchanged at 405): long-form exercise text — setup
// steps, common mistakes and every cue after the first — moved out of the
// catalogue chunk into data/exercise-text.json, a hashed non-JS asset the SW
// precaches and the teaching surfaces fetch on first open. 404.8 → 397.4 kB.
// total 405 → 408 kB with the competitor-parity round (custom exercises,
// warm-up/drop/failure set types, muscle recovery map, body measurements):
// +3.3 kB, part paid by cutting duplicated Progress rows (−0.6 kB). All of it
// is lazy or in route chunks; boot is UNCHANGED (57.4 / 120). Measured 407.4.
// total 408 → 410 kB with the Hevy Oct-2026 round (programme-day notes, gym
// tag, yearly records, RPE colour scale): +0.9 kB, −0.2 kB by dropping the
// duplicate "What improved" list on Progress. Boot UNCHANGED (57.4 / 120).
// Measured 408.5.
// total 410 → 412 kB with the site-hardening round: import-boundary checks
// (size/depth caps, gzip inflation cap, dangerous-key stripping, backup header
// validation, share-code validation), demo-mode isolation, canonical repair of
// impossible set values and logger accessibility fixes. All requested product
// logic, not dependency growth. Boot preload FELL from 234.8 to 232.3 kB after
// extracting the two gymPrefs helpers out of the App boot graph; largest lazy
// chunk stays on its unchanged 34 kB budget (measured 33.96). Measured 411.1.
// total 412 → 414 kB with the Strong CSV import (strongCsvImport.js, routed
// through the existing app-CSV importer; the parser stays in the lazy More
// graph): measured total 412.6, boot 54.1 / 120 and largest-lazy 34.0 / 34
// UNCHANGED — neither gate the user feels on load moved.
// total 414 → 416 kB with the programme pause + recently-logged quick picker
// (2026-12-15 competitor pass): pauseProgramme/resumeProgramme in the lazy
// programming graph, the Take-a-break/paused surfaces in Train/Today, and
// recentlyLogged in the lazy sheets graph. Measured total 415.2, boot
// 54.2 / 120 and largest-lazy 34.0 / 34 UNCHANGED.
// total 416 → 417 kB with the workout note snippet picker (2026-12-17,
// roadmap backlog #5): recentNoteSnippets/appendSnippet in the shared
// sessionNotes module and the reuse-chip row in the runner's session summary.
// The demo fixture's new seeded notes move the leaves chunk — see the
// largest-lazy note above. Measured boot 54.2 / 120 UNCHANGED.
// total 417 → 418 kB with the catalogue search fix (2026-12-17, "improve the
// workout catalogue"): searchExercises now shares the exercisePicker matcher
// (forgiving: hyphens, plurals, diacritics, gym shorthand), which pulls that
// module into the shared graph and adds the empty-results card to the
// Exercises tab. Measured total 417.1, boot 54.2 / 120, largest lazy 34.3 / 35.
// total 418 → 419 kB with the 2026-12-18 insane-depth design/accessibility
// pass: a separate 3:1 control-border token, full wrapping note chips,
// archive-title wrapping, 44px unilateral/jump targets, and edit-mode onboarding
// focus/action fixes. Measured total 418.1, boot 54.2 / 120, largest lazy 34.3 / 35.
// total 419 → 420 kB with the 2026-12-18 remote-coach privacy fix: structured
// directives and categorical evidence replace free-text reasons and exact logged
// sets in the optional remote payload, and the prompt now refuses to invent
// withheld reasons. A compact allowlist was tried first; the final measured total
// is 419.03 kB. Boot 54.2 / 120 and largest lazy 34.4 / 35 are UNCHANGED. This is
// required privacy logic, not a new dependency or product surface.
// 2026-12-18 full-skill pass: recovery, history/evidence, motion and honesty
// fixes measured 420.5 kB. Consolidating duplicated MoreView legal/accessibility
// copy, while retaining every warning and behavior, brought the total to 419.9.
// Boot 54.7 / 120 and largest lazy 34.4 / 35 are unchanged. Budget stays 420;
// no re-baseline was needed.
const TOTAL_BUDGET_KB = 420;

function gzipSize(file){
  return zlib.gzipSync(fs.readFileSync(file)).length;
}

const files = fs.readdirSync(path.join(dist, 'assets')).filter((f)=> f.endsWith('.js'));
let bootKb = 0, totalKb = 0, worstChunkKb = 0, worstChunk = '';
const rows = [];
for(const f of files){
  const kb = gzipSize(path.join(dist, 'assets', f)) / 1024;
  totalKb += kb;
  if(f.startsWith('index') || f.startsWith('vendor')) bootKb += kb;
  else if(kb > worstChunkKb){ worstChunkKb = kb; worstChunk = f; }
  rows.push(`  ${f.padEnd(44)} ${kb.toFixed(1).padStart(7)} kB gz`);
}

console.log('Bundle sizes (gzip):');
console.log(rows.join('\n'));

const failures = [];
if(bootKb > BOOT_BUDGET_KB) failures.push(`boot chunk ${bootKb.toFixed(1)} kB > ${BOOT_BUDGET_KB} kB budget`);
if(worstChunkKb > CHUNK_BUDGET_KB) failures.push(`largest lazy chunk ${worstChunk} ${worstChunkKb.toFixed(1)} kB > ${CHUNK_BUDGET_KB} kB budget`);
if(totalKb > TOTAL_BUDGET_KB) failures.push(`total JS ${totalKb.toFixed(1)} kB > ${TOTAL_BUDGET_KB} kB budget`);

console.log(`boot ${bootKb.toFixed(1)} / ${BOOT_BUDGET_KB} kB · largest lazy ${worstChunkKb.toFixed(1)} / ${CHUNK_BUDGET_KB} kB · total ${totalKb.toFixed(1)} / ${TOTAL_BUDGET_KB} kB`);

if(failures.length){
  console.error('\nbundle-budget FAILED:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log('bundle-budget passed.');
