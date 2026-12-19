# Roadmap & public backlog

Arise is deliberately stable in shape: local-first, no account, offline,
evidence-honest. The roadmap below is the living plan; the historical
analysis of *why* each item is gated the way it is remains in
`docs/IMPROVEMENTS.md` (note: its baseline numbers date from 2026-08-14 and
the "today" columns are stale — the architecture gate is still accurate).

## Shipped recently

- **Check-in coverage as a run, not a glance** — the Weekly Review now frames
  check-in evidence across recent weeks (`readinessCoverageTrend` +
  `readinessCoverageLine` in `readinessLog.js`, using the same Monday-start
  buckets as the review itself) and quotes the log's direction read
  (`readinessTrend` — the same source Progress uses); both refuse to exist
  from sparse data. A first-run data-posture badge on Today states the
  local-first contract the moment onboarding completes, and disappears once
  real sessions exist
- **Real-user validation layer, end to end**: pseudonymous participant
  identity (one person × many exports = one participant), self-service study
  onboarding with the full lifecycle (eligibility → plain-language consent →
  enrolled → withdrawn), withdrawal that stops treatment while preserving
  observed history, a cohort-operations report (`npm run study:report`)
  with data-quality warnings and analysis-gate eligibility, and
  product-success metrics (retention, adherence, acceptance, mode usage)
  computed from consented exports only
- Guided workout mode with audio/haptics/voice coaching and its own settings
- Entity-based IndexedDB persistence, integrity gate, snapshots, recovery
- Repository/service layer, DI container, typed errors, ADR record
- Progression policy layer with confidence/evidence/uncertainty and
  explanation modes
- Evidence metrics, calibration and dashboards over the evaluation ledger
- Gym Mode (focus, gestures, equipment-aware load controls), a11y pass
- **Programme template editing in the app** — create, edit, duplicate and
  reorder custom templates from the Train tab; editor swaps preview the same
  substitutions the scheduler would make
- Exercise teaching layer (how-to instructions per exercise)
- Performance: code splitting, budgets, service-worker layering
- Security/privacy: CSP, hostile-import hardening, consent center
- WebDAV sync with E2E encryption, partial + coach exports (code and Sync
  panel ship, but custom hosts are currently refused by the shipped CSP, so
  this is not a usable sync path yet — see `docs/NETWORK_BOUNDARY.md`)
- PWA: install onboarding, shortcuts, splashes, safe areas, haptics module
- Testing: 600+ unit, property/fuzz suites, resilience e2e, device matrix
- **Unit-complete workout UX** — kg/lb now covers workout entry, summaries,
  recommendations and equipment setup while canonical storage remains kg
- **Self-contained screenshot gallery capture** — `npm run screenshots`
  builds production, starts a temporary preview, captures synthetic app states
  and cleans up automatically; `SHOT_URL` remains available for intentional
  remote captures
- CI/CD: format gate, bundle-diff reporting, license gate, release
  automation and release provenance checks
- Visual regression baselines: six deterministic Chromium views now fail CI on
  material pixel drift instead of only uploading screenshots for manual review
- Nightly mutation testing for cross-tab reconciliation and shared
  recommendation/evidence boundaries, with an 80% regression floor
- Repository/release integrity: Node-24-compatible GitHub Actions, PR/status
  protection for `main`, tag provenance back to a successful `main` CI run,
  and release-time browser/PWA/bundle revalidation
- Multi-peer WebDAV registry: bounded peer-device last-seen/write metadata is
  recorded from the shared encrypted payload and shown in Sync status (same
  CSP limit as above: no custom host can be reached yet)
- Progression architecture: training-age policy and prescription/set-identity/
  swap mechanics extracted behind the existing `progression.js` API
- Evidence worker integrity: the main thread explicitly sends the evaluation
  ledger into the worker; its pure bundle is ~10.5 kB gzip instead of ~47.2 kB

## Next (planned)

| Item | Why now | Gate |
|---|---|---|
| First cohort of consented field-study participants | onboarding, lifecycle and the operations tooling all ship; the study now needs people | participant recruitment + the analysis gates in `docs/EVIDENCE.md` |

## Public backlog (unclaimed, roughly ordered)

1. **Widget/shortcuts deep links** on native wrappers (needs Capacitor —
   documented, optional)
2. ~~**History archive browser / selective restore**~~ — **shipped**: bulk
   archive/restore was already integrity-safe; the archive browser in More →
   Storage health & maintenance now lists archived sessions (newest first,
   filter by title or date) and restores one session at a time behind its own
   confirmation, under the same tombstone/live-wins rules as the bulk path
3. ~~**Visible chart-data explorer**~~ — **shipped**: the e1RM trend chart's
   per-session numbers are now also visible on demand behind a "Show the
   numbers" disclosure in Exercise history (ProgressView); the screen-reader
   table is unchanged
4. ~~**Faster profile re-editing**~~ — **shipped**: reopening Edit onboarding
   shows jump chips (Goal/Place/Kit/Schedule/Fine-tune) and a Save changes
   button on every step; first-run onboarding is unchanged
5. ~~**Workout note snippet picker**~~ — **shipped**: while writing the
   session note, your own recent note text (newest first, deduped) is offered
   back as wrap-chips under the field; one tap appends the full text
   (`recentNoteSnippets`/`appendSnippet` in `sessionNotes.js`, chips in the
   runner's session summary). Hidden until history has notes.
6. ~~**Weekly Review Markdown export**~~ — **shipped**: a pure builder
   (`weeklyReviewMarkdown.js`, riding the already-loaded review card) shares
   the week through the platform share sheet / clipboard; it renders exactly
   what the card computed, including the engine's readiness verdict
7. **Cohort report scheduling helper** (the `npm run study:report` CLI is
   manual by design; a wrapper that reminds when exports are due could help
   operators — only if operators ask for it)

## Not planned (and why)

- **Nutrition** — out of scope by charter.
- **Hosted accounts/server sync — including hosted Google-account sync** —
  breaks the no-server guarantee, and a Google account cannot even be issued
  for a device-local, offline-first app without introducing exactly the
  hosted identity layer the charter forbids. Google Sign-In was evaluated
  for the app suite and rejected on this ground (see `docs/PRODUCT.md`):
  the local-first posture IS the product's trust model. If the product
  charter ever changes, that is an ADR and a strategy rewrite — not a
  feature request. User-owned WebDAV (E2E-encrypted) is the intended sync
  path and its code ships, but custom hosts are currently refused by the
  shipped CSP, so no sync path is usable today (see
  `docs/NETWORK_BOUNDARY.md`).
- **Notifications** — the first feature that proactively interrupts users;
  conflicts with the consent posture. Revisit only as explicit opt-in.
- **Social features** — identity/graph requirements contradict the
  local-first, no-account posture.

## How to propose

Open an issue with the use case, not the solution. Anything touching the
ground rules (local-first, prior-only, evidence posture) needs an ADR —
see `CONTRIBUTING.md`.
