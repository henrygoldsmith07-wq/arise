# Arise — Training, levelled up

A game-like, offline-first training companion. Not a nutrition app.

**Stack:** Vite + React + Tailwind v4 + `le-studio.css` design tokens. Local-first — the canonical store is **IndexedDB on your device**, no backend, no account. PWA-ready (installable, offline, shortcuts). **Progression engine** in `progression.js` + `substitutions.js`, **template engine** in `templates.js`, **analytics** in `analytics.js`, fatigue-aware ordering in `warmup.js`.

## Quickstart

```bash
npm install
npm run dev        # http://localhost:5173
```

Open it on your phone, **Add to Home Screen** (`docs/INSTALL.md`), and you
have a full offline training app in under a minute. First run walks you
through onboarding (goal → location → equipment → level → schedule); then
**Train → pick a program** and today's session appears on **Today**.

Full walkthrough: [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) · Screenshots: [`docs/screenshots/`](docs/screenshots/README.md)

## Documentation

| | |
|---|---|
| **Using the app** | [User guide](docs/USER_GUIDE.md) · [FAQ](docs/FAQ.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Install (PWA)](docs/INSTALL.md) |
| **How it thinks** | [Methodology](docs/METHODOLOGY.md) · [Evidence tiers](docs/EVIDENCE.md) · [What Arise cannot prove](docs/CANNOT_PROVE.md) |
| **Your data** | [Data dictionary](docs/DATA_DICTIONARY.md) · [Storage schema](docs/STORAGE_SCHEMA.md) · [Import & export](docs/IMPORT_EXPORT.md) · [Backup & recovery](docs/BACKUP_RECOVERY.md) · [Sync guide](docs/SYNC_GUIDE.md) |
| **Trust** | [Privacy guide](docs/PRIVACY.md) · [Threat model](docs/THREAT_MODEL.md) · [Accessibility statement](docs/ACCESSIBILITY.md) · [Support](docs/SUPPORT.md) |
| **Legal** | [Terms of use](docs/TERMS.md) · [Privacy policy (hosted)](docs/PRIVACY_POLICY.md) · [Disclaimers (medical/safety/age/ownership)](docs/DISCLAIMERS.md) · [Branding audit](docs/BRANDING.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) |
| **Project** | [Roadmap & backlog](docs/ROADMAP.md) · [Product strategy](docs/PRODUCT.md) · [Design overview](docs/DESIGN.md) · [Testing](docs/TESTING.md) · [Mobile testing checklist](docs/mobile-testing.md) · [Contributing](CONTRIBUTING.md) · [License (MIT)](LICENSE) |
| **Architecture** | [Architecture map](docs/architecture-map.md) · [ADRs](docs/adr/) · [Native wrapper (optional)](docs/capacitor-wrapper.md) · [Device test matrix](docs/device-test-matrix.md) |
| **Exercise demos** | [3D exercise demos](docs/EXERCISE_3D.md) — 3D form playback, muscle highlights, mistake-vs-correct comparison, find-by-muscle tabs, weekly plan and dumbbell starter · [Third-party notices](THIRD_PARTY_NOTICES.md) |

Your training data is yours: export is always available in open formats,
and there is no account to delete. See the [privacy guide](docs/PRIVACY.md).

## What it does — in order

1. **Wires `data.js`** — single source of truth: `EQUIPMENT` / `LOCATIONS` / `MUSCLES` / `LEVELS` / `EXERCISES` + `PROGRAMS`. Every exercise declares `equipment[]` and `substitution[]`; validation is runnable (`npm run lint:content`).
2. **Exercise browser** — search + filters (muscle / equipment / level) plus an **Only my kit** toggle gated by onboarding. Always shows a substitution when kit is missing; never pretends a barbell lift is “recommended” to a bodyweight-only user.
3. **Export / restore / import** — validated, versioned, optionally encrypted backups (see [import & export](docs/IMPORT_EXPORT.md)) plus CSV and event-history export. `Merge` de-dupes by session `id` and event id; `Replace` overwrites with explicit confirmation. Hevy and Strong CSV exports import too (**More → Import from other apps**), with unknown lifts reported and unlabelled Strong weights asked about, never guessed.
4. **Programs are scheduled training** — picking a program in **Train** creates dated sessions via `scheduleProgram()`. Today shows the session for today (or up next); progress is `done/total`.
5. **Onboarding shapes recommendations** — goal + location + equipment + level/days/time + optional liked/avoided movements + barbell plate setup. `recommendExercises()` and `availablePrograms()` are deterministic and re-sort visibly when onboarding changes.
6. **Resistance / load tracking** — every logged set is `{ reps, weightKg, rpe }`. Leave weight blank for bodyweight. Session volume (`kg`) is derived live; `SessionRunner` enforces reps-filled before save.
7. **Attributes derive from history** — `deriveAttributes(history)` computes Strength / Endurance / Consistency / Technique from logged volume, loads (Epley 1RM), variety, cardio minutes, streak and logging discipline. Level is `avg/7`. Nothing derives from program labels.
8. **PWA** — `manifest.webmanifest` + `sw.js` (network-first navigations, the whole build precached at install, same-origin only; updates wait for your OK and never interrupt a workout), install onboarding, home-screen shortcuts, offline fallback UI. Install → airplane mode → reload keeps Today / Exercises / schedule from cache.
9. **Gym Mode** — one-thumb session runner: focus mode, large targets, swipe to complete/fail, equipment-aware load numpad, persistent rest dock.
10. **Accessibility** — landmarks, skip link, visible focus, throttled live announcements, dialog focus management, reduced motion, high-contrast/large-text modes. Statement: [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md).
11. **No nutrition system** — intentionally out of scope: Arise keeps no food diary, no meal history and no calories logged. What it does offer, on the Exercises tab, is a one-screen **fuel estimate** (`src/lib/fuel.js` + `FuelCard.jsx`): a rough daily energy and protein target from body weight, height, age, training days and goal (Mifflin–St Jeor × activity × goal adjustment), and what a few foods you already like add up to (39 foods, per-portion values rounded from USDA FoodData Central, public domain). Clearly labelled an estimate, not medical or dietary advice, nothing stored or uploaded.
12. **Progression engine (`progression.js`)** — policy layer (conservative → aggressive → maintenance) with confidence/evidence/uncertainty on every recommendation, multi-window trends, sustained-trend deloads, plateau confidence, guardrails, and an explanation string for every decision — including **bodyweight variant ladders**: when a bodyweight lift tops out on reps, the engine names a real harder variant of the same movement (kit-honest, never an on-ramp, advances past rungs you have already logged) and resets the rep ladder, instead of a generic "try harder" hint, and the Simple explanation renders the whole remaining path ("→ Diamond push-up, ladder step 1 of 5"). Methodology: [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md). Gated in `npm run benchmark` (variant-honesty checks) and covered in `tests/bodyweight-progression.test.js`.
13. **SessionRunner extras** — auto rest timer with sound cues/haptics/voice coach and per-exercise presets, wake lock, previous-session comparison, post-workout summary, crash-recovery draft restore.
14. **Programme template engine (`templates.js`)** — versioned blueprints over programs; `instantiateTemplate()` honestly swaps anything the user's kit can't do, with logged reasons.
15. **Volume balance advice (`analytics.js`)** — under/over-trained muscles flagged relatively with concrete rebalance suggestions.
16. **Fatigue-aware ordering (`warmup.js`)** — heavy compounds first, weak points early, same-muscle separation, cardio last.
17. **Session quality & recovery (`sessionQuality.js`)** — note signals, session quality classification, plateau attribution, deload readiness that never fires on a single-day dip, fake-PR scanning.
18. **Programme-level adaptation (`programming.js`)** — bounded, idempotent, evidence-storing changes per exposure.
19. **Long-break recovery and duplicate-safe history** — conservative restarts after a six-week gap; upsert-by-ID with newest-wins edits.
20. **Profile-to-programme generation** — `programmeGenerator.js` turns the captured profile into a dated, equipment-honest schedule with every reason and swap returned.
21. **Plate-aware loadability** — `plates.js` rounds barbell targets to your actual inventory and explains under/overshoot.
21a. **Programme adaptation, explained** — every engine change to a scheduled block carries its reason, and the Today hero surfaces an "Adjusted from your training" card with the evidence trail (`buildAdaptationTrail`; see [methodology](docs/METHODOLOGY.md)).
21b. **Post-workout debrief** — a 0–100 quality rating against the session's actual target (not just the average day), with what went well, what limited you, and what to change next (`workoutQualityReport.js`; also rides the save toast).
21c. **Plateau investigation** — when a movement is genuinely stalled, five cross-exercise checks (volume, effort drift, frequency, recovery, neighbouring movements) point at the cause and ONE next change, evidence attached (`plateauInvestigation.js`, rendered in Progress under the flagged exercise).
21d. **Training experiments** — run a question against your own data ("does 16 weekly chest sets beat 12?"): baseline → intervention → conclusion with confidence, including a plain "inconclusive". Experiments live in their own IndexedDB store and travel in backups/sync (`trainingExperiments.js`).
21e. **Local coach answers progression questions from the engine** — ask "what weight should I use next?", "why did my squat go down?", or "how do I make push-ups harder?" in the coach panel and the routing recognises a `progression` intent and answers with the live engine's own recommendation for that movement (next target, variant-ladder rung if applicable, reason and confidence) — no cloud round-trip, no fabricated advice (`coach/localCoach.js`). **Follow-up memory** keeps the thread: "and for rows?" re-asks the same question about the named lift, and a bare "and?" lists the engine's remaining decisions — grounded in lifts the engine actually knows, held only in component state, never persisted or synced. **The coach now lives in the main loop**: a lazy `CoachPanel` sits right after the Weekly Review on Today and after the "Am I improving?" assessment on Progress, with suggested questions derived from your real training data (your most-logged lift, only when it will actually answer). The Settings card keeps its explicit BYOK/cloud-consent role unchanged (`components/CoachPanel.jsx`).
22. **Durable measurements & consent** — consent-gated local event history (logging time, abandonment, acceptance), exportable and clearable independently.
23. **Health adapters** — optional minimised health-summary adapter; no platform SDK, no raw history.
24. **Real longitudinal validation (`longitudinal.js`)** — with consent, recommendations are frozen before the workout and scored against outcomes; segment conclusions are sample-size-gated; the ledger never feeds back. See [`docs/EVIDENCE.md`](docs/EVIDENCE.md).
25. **Real-participant study layer (`fieldStudy.js` + `cohortOps.js` + `participation.js`)** — pseudonymous participant ids fold repeated weekly exports into ONE person; self-service onboarding covers the full lifecycle (eligibility → consent → enrolled → withdrawn); withdrawal stops treatment but keeps observed history; the cohort-operations report (`npm run study:report`) audits arm balance, data quality and analysis-gate eligibility, and never ranks arms before the participant/session gates are met.
26. **Sync (optional)** — bring your own WebDAV storage, end-to-end encrypted: [sync guide](docs/SYNC_GUIDE.md). Hosted accounts (including hosted Google-account sync) are deliberately rejected — see [product strategy](docs/PRODUCT.md).
27. **Before any public/commercial release — rename franchise-adjacent terminology.** The codebase is already neutral fitness language. Audit app name, copy, icon and store listing before publishing.
28. **3D exercise demos + find-by-muscle (`src/lib/exercise3d/`, `Exercise3D.jsx`, `MuscleExplorer.jsx`)** — exercise detail cards play a 3D form demo (TalktoFit 3D Exercises, MIT: vendored player, 248 mapped exercises streamed from the pinned release or fetched locally with `npm run exercise3d:fetch`): play/pause, 0.5× slow-mo, frame scrub, male/female model, working-muscle highlights (chips or tap the body) and mistake-vs-correct form comparison. The Exercises tab also gets a click-a-muscle body map with **Warm-up / Exercises / Stretch** tabs, a **Your week** strip (from your schedule, or a preview-then-start "Build my week" using the profile generator), **Pick your dumbbells** starter weights from body weight, experience and your rack, and **The science** per muscle (the weekly hard-set range from published reviews beside your own performed sets this week, `src/lib/exerciseScience.js`). A one-screen **fuel estimate** (daily energy + protein, and what foods you like add up to) lives in [`docs/FUEL_AND_SCIENCE.md`](docs/FUEL_AND_SCIENCE.md). See [`docs/EXERCISE_3D.md`](docs/EXERCISE_3D.md) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Roadmap

The living plan and public backlog: [`docs/ROADMAP.md`](docs/ROADMAP.md).
(The historical tier analysis in [`docs/IMPROVEMENTS.md`](docs/IMPROVEMENTS.md)
keeps its 2026-08-14 baseline — the architecture gates are still accurate,
the "today" numbers are not.)

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # → dist/
npm run lint:content
npm run exercise3d:fetch # optional: self-host the 3D demo subset in public/exercise3d/data/ (else streamed from the pinned release)
npm run type-check # tsc --noEmit (jsconfig.json, src + scripts)
npm test           # node:test — 2000+ unit/integration/property/fuzz tests
npm run benchmark  # seeded engine gates + determinism artifacts (also in CI)
npm run verify     # lint:content && lint:encoding && type-check && screenshots:check && exercise-images:check && test && integrations && bundle:budget && build  (also in CI)
npm run e2e        # Playwright browser E2E (dev server)
npm run e2e:pwa    # Playwright E2E against the production build (service worker paths)
npm run screenshots # regenerate docs/screenshots/ from the real app
npm run study:report # cohort-ops + product-success reports from participant exports
```

No env vars. Data is local — clear via **More → Clear local data** (export
first; see [backup & recovery](docs/BACKUP_RECOVERY.md)). Arise is
local-first by default: no training data leaves the device automatically.
Cross-device sync is optional and user-owned (WebDAV, E2E-encrypted) —
offline-first is preserved either way. Explicit, user-initiated integrations
may send a deliberately minimised payload to a named third party: the
optional **AI coach** (defaults to a local loopback endpoint — zero cloud
required; or any OpenAI-compatible API the user configures — aggregated
training numbers + deterministic engine findings only — it explains the
engine's decisions and never creates training prescriptions; the BYOK API
key travels as the request credential and is session-only by default), **classifier.dev** (a redacted feedback
text, or a redacted ambiguous coach question for lane selection — both off
by default), and **Pulse** (a completed-workout summary via your own
adapter). No cloud AI is required for any training functionality. Full
accounting: [privacy guide](docs/PRIVACY.md). There are no hosted accounts
and there never will be under the current charter — including hosted
Google-account sync (see [product strategy](docs/PRODUCT.md)).

## Real-user study operations

Arise's progression claims are only as good as the real-world evidence
behind them. The participant pipeline is built in:

1. **Participants opt in** (More → Progression evidence → Join the study):
   eligibility is checked locally, consent is plain-language, and a
   pseudonymous id is created — never a name or email.
2. **Weekly exports** (More → Progression evidence → **Export study data**)
   are the study contribution — a dedicated file, not the personal backup.
   Repeated exports fold into one participant; duplicate,
   conflicting or malformed files surface as data-quality warnings, never
   silent overwrites.
3. **Operators aggregate** with `npm run study:report -- path/to/exports`,
   producing a cohort-operations report (enrollment, activity, withdrawals,
   arm balance, missing observations, analysis-gate eligibility) and a
   product-success report (retention, adherence, acceptance — consented
   data only, with sample sizes).
4. **Nothing ranks treatments** until the prespecified participant/session
   gates pass. Until then the reports say so, in words.

## Test on a real phone (30s checklist)

1. Open on phone (same Wi-Fi `vite --host` URL or preview deploy).
2. **Add to Home Screen** — verify standalone display, icon, splash.
3. **Airplane mode → reload** — Today + Exercises + schedule render from cache.
4. Log a session with varied loads — Progress attributes + PRs update immediately and survive reload.
5. **Export →** airplane off → **Import on a second device (Merge)** → history appears.
6. **Consent:** choose local measurement consent; verify the local event summary changes only when enabled and export contains event history.
7. **Study lifecycle:** More → Progression evidence → join the study → verify enrollment appears → withdraw → verify new sessions carry no study assignment while history remains.
8. **Keyboard-only:** Tab Today → Train → Exercises; focus ring visible everywhere, no trap.
9. **VoiceOver / TalkBack:** headings, session rows and form fields announced; result counts live-polite.

The public, expanded checklist: [`docs/mobile-testing.md`](docs/mobile-testing.md).

## Franchise note

This app shares the Le Studio monochrome design system and has no franchise, hero or “academy” branding in code. Before any serious public/commercial release, do a full copy/brand sweep (name, screenshots, store copy, icons) — if anything was franchise-adjacent under an earlier codename, rename it first.

## Project layout

```
src/lib/data.js        content source of truth (assembles src/lib/data/ — exercises by muscle, programmes) + schedule helpers + programme/template versioning
src/lib/xp.js          history-derived XP + level (level 1–60); derived metrics in performance.js
src/lib/storage.js     IndexedDB persistence + integrity gate + snapshots + recovery
src/lib/idb.js         IndexedDB wrapper (15 object stores, transactional writes)
src/lib/export.js      versioned backup (+ exportPolicy.js: contract, adapters, dangerous-field policy)
src/lib/fieldStudy.js   real-world study aggregator + pooled assigned-arm comparison (+ cohortOps.js, productSuccess.js, participation.js, studyIdentity.js)
src/lib/telemetry.js   consent-gated durable events + abandonment/acceptance/logging metrics
src/lib/health.js      optional health-platform summary adapter
src/lib/pulse.js       Pulse payloads + push/pull + integration E2E helper
src/lib/schedule.js    today/next/progress + startProgram
src/lib/progression.js progression + plateau/deload + RIR/RPE + bodyweight/unilateral + readiness (+ progressionPolicies.js)
src/lib/substitutions.js pattern/muscle/equipment/difficulty scoring + rankedSubstitutions
src/lib/templates.js   template engine: equipment-honest instantiation + profile recommendation + versions
src/lib/programmeGenerator.js profile → dated schedule generation with preference- and history-aware substitutions
src/lib/backtesting.js point-in-time replay validation of recommendations against later outcomes
src/lib/longitudinal.js consent-gated prospective recommendation→outcome ledger + segmented validation (+ longitudinalCore.js)
src/lib/plates.js      nearest achievable barbell load + per-side plate stack
src/lib/trainingExperiments.js  user-run training experiments: phases, honest conclusions, merge
src/lib/plateauInvestigation.js  five cross-exercise checks that explain a stall + one recommendation
src/lib/workoutQualityReport.js  post-workout debrief: quality vs target + what to change next
src/lib/analytics.js   weekly volume + frequency + strength series + volume-balance advice
src/lib/warmup.js      warm-ups + rest/duration + supersets + fatigue-aware ordering + weak points
src/lib/sessionGenerator.js test/benchmark harness: equipment- and history-aware session builder (not used by the app UI)
src/lib/sync.js + syncEngine.js + webdav.js  optional cross-device sync over user-owned WebDAV
src/components/*       Today / Train+SessionRunner(Gym Mode) / Exercises / Progress / More + Onboarding + AppShell
public/                manifest.webmanifest + sw.js + icons + splashes
scripts/lint-content.mjs  validates exercises/programs
scripts/screenshots.mjs   regenerates docs/screenshots/ from the real app
e2e/REAL_GYM_FIELD_TESTS.md  real gym, offline, recovery and connector protocol
tsconfig.json + jsconfig.json  real type-check (noEmit)
```
