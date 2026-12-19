# Design overview — the Dawn Ledger

Written 2026-12-11 under the "specific, not generic" design skill. This file
is the lock-in record: values live in `src/le-studio.css` (tokens) and
`src/index.css` (Arise-only pieces); this file says what each token is for, so
a fresh session does not re-add a style that clashes with the system.

## The idea sentence

> Arise feels like a coach's dawn training ledger because every set, session
> and week is ruled in as a line under a rising amber horizon, and the thing
> you would describe to a friend is the ascent line that climbs as your real
> logged work climbs.

Swap test: put "Strong" or "Hevy" on these screens and the amber ascent rule
under a serif session title, ruled-in set rows and margin-style coach reasons
feel wrong — none of that is theirs. Before this pass the screens passed a
swap test for a generic fitness SaaS kit (white rounded cards, emoji nav,
four accent colours), which is the failure this pass fixes.

Real intent (from `docs/PRODUCT.md`, the raw source): logger first, coach
second, evidence third. Sam, the self-directed intermediate, wants quiet
competence, reasons on every number, and data that never leaves the device.
Every choice below serves that order: nothing that slows logging between
sets shipped.

Feel words: dawn, exact, earned.

## References (idea only; no layouts, copy or assets copied)

1. **A coach's paper logbook / clipboard.** Sets are rows written in as they
   happen; the coach's reasoning sits in the margin. Why it works: (a)
   logging a set between reps is entering a line in a book — a habit lifters
   already have; (b) ruled rows group sets without boxes around each group;
   (c) the margin is where "shows its work" belongs visually.
2. **The ascent profile on a trail map, at sunrise** — the world the logo
   already comes from (an amber peak over a horizon bar, `public/logo.svg`).
   Why it works: (a) "arise" is literally ascent; (b) progress from logged
   work is elevation gained, drawn from the user's own sessions, never
   decorative; (c) amber-on-warm-charcoal is a colour space the generic
   monochrome kit does not use.
3. **An engineer's bench log.** Tabular figures in aligned columns, every
   claim carrying its reason. Why it works: (a) sets compare down a column;
   (b) evidence trails read as annotations, not marketing badges; (c) it
   makes the trust promise (honest math, on-device) visible in the layout.

Rejected directions: (A) pure type-led editorial redesign — elegant, but
nothing in it only fits training; (B) dark "gym board" theme — the dark-dev-
tool default look, and a reduced-motion/contrast risk in bright gyms;
(C) dawn illustration hero (sunrise imagery) — decoration that fails when
there is no session data yet, and slows the logger. The chosen direction is
reference 1's structure carrying reference 2's one signature move, with
reference 3's annotation habit.

## The one signature move: the ascent rule

One move, spent in a few linked places, quiet everywhere else:

- A horizon track with an amber fill whose top edge slopes up to a peak
  caret at the filled end (`.ascent-track` / `.ascent-fill` in
  `src/index.css`). Width is always a real fraction from the user's data:
  programme sessions done (`done/total`) on Today, sets completed in the
  session runner header, XP into the current level on Progress.
- The active tab indicator is the same language at small size: a short
  amber ascent segment.
- Set rows are "ruled in": hairline ledger rules between rows, set numbers
  in a ruled column, completed sets ruled off in ink (the check glyph and
  `aria-pressed` carry the state, never colour alone).

The move respects reduced motion (width transitions already honour the
app's reduce-motion setting), works with keyboard/touch (it is decoration
over text that states the same numbers), and needs no scripts.

## Tokens (values in `src/le-studio.css`, one warm grey family)

| Job | Light | Dark | Notes |
|---|---|---|---|
| `--bg` canvas | `#f7f2e7` warm paper | `#141210` | matches logo ground `#171513` family |
| `--surface` | `#fffdf7` | `#201b17` | cards/sheets |
| `--surface-2` | `#efe7d7` | `#2c2620` | nested fills, tracks |
| `--line` | `#ddd2bd` | `#3d352c` | decorative hairlines and borders |
| `--control-line` (interactive boundaries) | `#8a7c66` | `#8f8270` | 3:1 non-text floor: light 3.31:1 and dark 3.98:1 on `--surface-2`; form controls and `.check-mark` use it, decorative `--line` stays quiet |
| `--ink` | `#211a13` | `#f5eee3` | text; primary button fill |
| `--ink-2` | `#51473a` | `#c9bda9` | secondary text |
| `--ink-3` | `#6b6252` | `#a89a85` | smallest text (AA on every ground: light 5.38:1 canvas / 5.91:1 surface / 4.89:1 surface-2 hardest, dark 5.43:1+; darkened 2026-12-12, the old `#746a5c` failed surface-2 at 4.31:1) |
| `--ascent` (text/active) | `#92400e` | `#fbbf24` | the one accent: active states, progress text |
| `--ascent-fill` (graphic) | `#b45309` | `#f59e0b` | ascent rule fill (≥3:1 vs track) |
| `--ascent-soft` | `#f7ead2` | `#33260f` | tint behind ascent states |
| `--success` / `--review` / `--danger` / `--speak` | `#166f3e` / `#955110` / `#b3403f` / `#2a62d2` | unchanged | semantic state only (saved/PR, attention, destructive, voice), always paired with words or glyphs, never brand decoration. Light success/review darkened 2026-12-12: they cleared their soft tints but failed AA as text on `--surface-2` (4.15:1 / 4.20:1); now 5.06:1 / 4.93:1 there and 5.50:1 / 5.31:1 on their soft tints. Speak (4.52:1) and danger (4.59:1) already cleared surface-2 |

Contrast was computed for the token pairs on 2026-12-11 and recomputed
2026-12-12 against each text colour's hardest ground (canvas, surface and
surface-2; soft tints for the semantic colours). Every pair above clears
WCAG AA 4.5:1 for small text in light (smallest: ink-3 on surface-2 at
4.89:1) and dark (smallest: ink-3 on surface-2 at 5.43:1); the ascent-fill
graphic clears 3:1 on its track (4.08:1 light, 6.96:1 dark); white on
`--accent` ink buttons is unchanged. High-contrast mode overrides in
`le-studio.css` still win for ink/line. Placeholder text is pinned to
`--ink-3` at full opacity for every input/textarea (`le-studio.css`):
Chrome's default 50% alpha measured 2.43:1 on field inputs in the dark
theme on 2026-12-13 — the token alone was AA, the rendered text was not.
A browser test now measures the rendered placeholder pair in both themes.

Type: two faces, both system (the app loads no webfonts — offline-first and
the CSP in `index.html` forbid third-party fonts):

- **Display** (`--font-display`: Charter/Iowan/Georgia serif stack) — short
  headlines and the one big number per screen only (session title, level).
  Never body copy, buttons or data entry.
- **Sans** (`--font-sans` system stack) — everything else. The dyslexia
  preference overrides the display face back to the sans stack
  (`src/index.css`), so no reader is locked into the serif.

Radii scale (theme tokens): inputs/actions 8px, cards 12px, hero/sheets
16px, pills full. One button pair: `.btn-primary` (ink fill) and
`.btn-secondary`/`.btn-ghost`; amber never fills a button — it means
"active / progress", so a filled amber button would spend the accent's one
meaning. Shadows: `.card` is flat (border only); elevation tokens are
reserved for nav, sheets and popovers.

Motion: crisp, per the frequency gate — press feedback ≤100ms, sheets
~280ms, nothing animates on its own. No new motion shipped in this pass
beyond the ascent fill's existing width transition. Every programmatic
smooth scroll routes through `scrollIntoViewWithReducedMotion`
(`src/lib/a11y.js`) — including the More settings-search jump, which
bypassed it until 2026-12-12 — and the OS/app reduced-motion settings
collapse animation and transition durations to ~0 (measured 1e-05s).

## Landing page (`public/landing.html`) — the ledger cover

The landing is the cover of the same book, not a second design system:
the app's warm tokens in light and dark, the real `logo.svg` (not a
letter box), serif display headlines in ink (an amber italic word was
rejected as the paper-edition cluster tell), ruled ledger rows instead
of identical cards in grids, and the app's own screenshots as pages
with margin captions (`width`/`height` 780x1688, so no layout shift).
Small text uses the app's `--ink-3` (5.38:1 on the light ground, 5.91:1 on
surface), the nav links are padded to the 44px gate in both dimensions
(they measured 44px tall but only 30–36px wide for "Trust"/"Install"), the
favicon is the real mark, paths are relative, theme-color matches the
tokens, and smooth scrolling is gated behind
`prefers-reduced-motion: no-preference`. The ascent motif under the
hero is brand decoration with no data claim; inside the app the same
move is always a real logged fraction — keep that distinction, never
put a fake number on the landing. No `og:image`/`og:url`: no verified
absolute deployment URL exists in the repo, and none is invented.
Rejected directions: card kit recoloured (still generic), dark gym
board (dark-dev default look), type-only minimal (nothing training-
specific survives a swap).

## Finish-rule counts (skill step 15) — breaks and waivers on record

- Text sizes per screen: unchanged app-wide (the app's dense data screens
  legitimately exceed the simple-page rule of three; recorded exception for
  an app, hierarchy carried by size/weight). Measured 2026-12-13: rendered
  text under 11.5px runs to the hundreds on dense screens (Exercises:
  290 elements at 10px) — the 9/10/11px microcopy scale is kept on this
  record because every token carrying it clears AA contrast and the
  Larger-text preference bumps those classes to 12/12.5px (verified
  persisting across reload on a real profile; demo mode never re-persists
  the store by design, so it cannot prove persistence).
- Headings: the shell brand is the app's single h1 (measured 2026-12-13:
  no h1 on any app screen before — every view opened at h2, the brand was
  a span). The landing keeps its own separate h1.
- Accent hues: one brand accent (amber ascent). Semantic success/review/
  danger remain as state colours with text/glyph partners — recorded
  waiver, same as the RIR effort scale in the set row, which encodes data
  (numerals carry the value; hue is redundant emphasis).
- Emojis in interface chrome: 0 in nav, theme toggle, session header and
  rest dock after this pass (inline SVG, one stroke family, `currentColor`).
  Emoji inside body copy (status lines deep in More/Progress) were left;
  they are content, not controls — revisit if they start acting as icons.
  Same waiver, measured 2026-12-12: the exercise catalogue's leading
  glyphs (🏋️/🤸/🪑) and the session-effort scale (🔥👍👌😵 with words)
  stay as content paired with text; icon-only controls are SVG or a
  plain text glyph (✕/✗), never colour emoji. The deeper 2026-12-12 pass
  also removed colour emoji used as decoration on chrome (the setup
  banner's 👋, the guided runner's ⏱/🏁 header chips — the numbers and
  labels stay). Kept on the record: the guided completion screen's 🎉
  (aria-hidden, under a "Workout complete" heading — a celebration
  state, not a control) and emoji leading safety/evidence sentences,
  which are body copy paired with their full message.
- Touch targets: the house gate is 44px (`e2e/hit-target.js`, size AND
  cover). The set-type badge is a true 44px box in a 44px column — its
  earlier 28px + `::before` expansion failed the cover half (the weight
  field and the row below intercepted the expanded zone), measured
  2026-12-12. Measured again 2026-12-13 in open and hidden states:
  gym-mode skip-to-exercise search at 42px, the completed set's tick
  button 30px wide (its width depended on the Done/✓ glyph), sheet "All"
  filter chips at 40–41px (records wall, training notes, quick workout),
  the runner's assisted-load and ROM inputs ~26px tall by construction
  (pinned by `tests/design-invariants.test.js`; no demo block reaches
  them), and WhyExplainer's nested "Show the working" summary at
  `min-h-7` — a utility class beats the global `details > summary` rule
  by specificity, and its parent box only renders after full onboarding.
  All brought to the 44px gate (`min-h-11`/`min-w-11`). Waivers:
  mid-sentence inline links (More "Appearance & accessibility", Train
  "Undo", the Terms/Privacy/Disclaimers sentence in More), bare
  checkboxes inside whole-label rows (the label is the target, per the
  `check-control` pattern), and landing footer prose links. Former
  waiver, retired 2026-12-17: the Progress weekly-volume chart bars used
  to shrink to 29px wide at 320px (38px at 390px); the row now scrolls
  horizontally with every bar pinned at ≥44px and the selected week kept
  in view (measured 44×116 at 320px, page overflow 0). Native
  `<summary>` rows get
  the 44px minimum from `details > summary` in `src/index.css`
  (measured: 0 small, 0 truncated across tabs). Conditional-state
  buttons the visible-DOM audit could not see (backup reminder, salvage
  export, experiment "Never mind", sync "Retry now") were source-swept
  2026-12-12 and brought to 44px; hidden file inputs stay hidden inside
  44px labels.
- Primary names wrap instead of ellipsizing (measured truncating with
  real demo data at 320/390px on 2026-12-12, extended 2026-12-13 when the
  regenerated runner screenshot itself showed "Dumbbell Be…" in the rest
  dock): the Today hero session title, next-best-action title, programme
  tagline and the level/trends row; the Train programme name, session
  rows and weekday-plan rows; exercise card titles in the browser; the
  Today session-preview exercise rows; both runner header titles; the
  toast title (measured 201>180px at 320px); the rest-dock label in full
  and mini forms; the teaching dialog title; records-wall headline rows;
  quick-workout picked/result rows; custom-exercise rows (user names run
  to 48 chars); exercise-preference rows; weekly-volume and block-plan
  session titles; rest-preset exercise rows in More; programme-editor
  day titles; guided-runner recap rows; and substitution option names.
  Remaining single-line ellipsis rows are a narrowed recorded exception:
  the substitution-option reason line and the EvidenceSettings arm-name
  table cell (dense secondary data; the primary name beside them wraps).
  A post-fix recount measured zero ellipsized text on demo screens at
  320/390px including gym mode with the rest dock running.
- Eyebrow labels above every heading: the Today hero's programme/date line
  moved under the title. Other sections keep small caps labels where the
  label names a distinct record block (evidence sections); waived per block.

### Fresh post-merge audit (2026-12-17)

- Scope: merged `main` at `aa3b2d0` (branch `feat/sng-pass-2026-12-17`), production build, Chromium. Fresh sweep of all five views at 320/390px in both themes (forced through the app's own theme control, class read back), plus open states: quick-workout sheet, training-notes sheet, records wall, runner, gym mode, completed set — 32 measured states.
- Results: horizontal overflow 0 in all 32 states; exactly one h1 in every state; zero live ellipsis (leaf elements with `text-overflow: ellipsis` and real clipping) anywhere, including open states with demo data; every visible input/textarea placeholder renders at opacity 1 and at least 4.5:1 against its effective background in both themes; in-browser token floors (var over var): light ink-3/bg 5.38, success/surface-2 5.06, review 4.93, speak 4.52, danger 4.59; dark 6.79/6.66/6.41/5.80/4.99 — matching the 2026-12-12 offline computations digit for digit.
- Small-target sweep: the only sub-44px measurements are the recorded waivers, unchanged: weekly-volume week buttons 29px@320 / 38px@390 (values in aria-labels), bare checkboxes inside 44px whole-label rows, and the More mid-sentence links (Appearance & accessibility, Terms, Privacy, Disclaimers). Runner, gym-mode and completed-set states measured zero.
- Screenshots regenerated (`npm run screenshots`) and eyeballed at 390px (today-scheduled, session-runner, theme-dark): byte diffs against the committed gallery are date-anchored demo data only (12-29 vs earlier dates; design identical), so the regenerated copies were discarded, not committed. Swap/squint re-checked on the fresh shots (author review, labelled guessed as before): verdict unchanged — warm paper ledger and dawn dark are not reproducible by Strong or Hevy.
- No fixes required: zero source changes this pass. Standing suite 25/25, unit 2292/2292, production build and bundle budget pass (415.5/416 kB, boot 54.2/120, largest lazy 34.0/34). The temporary audit spec/config were deleted after the run; the standing suite keeps the per-state assertions.

### Competitor pass with Inspicado offline (2026-12-17, later)

- Inspicado is down entirely (HTTP 503, "we'll be back — heavy bot traffic" on every page, app pages included), so this pass used the iTunes store API plus official product pages, as the research brief allows. Eight apps not covered before, one by one: StrongLifts 5×5 (trackId 488580022), Gymverse (1048454034), FitnessAI (1446224156), Freeletics (654810212), Whoop (933944389), MacroFactor (1553503471), Habitica (994882113), Streaks (963034692).
- Feature comparison against the code: every candidate idea the store listings suggested is already built — calculated warm-up sets with a per-lift skip toggle (`warmup.js`, runner), per-block "Next time" preview with delta (`gymMode.js` `nextTimePreview`), planned-vs-completed adherence on the Consistency card (`plannedVsCompletedStats`), readiness-informed Today trimming (`readinessTrimPlan`), body-weight trend + sparkline + relative strength (`bodyweightLog.js`). Habitica/Streaks day-streaks stay a deliberate non-goal ("counted kindly", never a guilt score); MacroFactor nutrition is out of scope by charter.
- The one defect that survived as a standing waiver got fixed instead: the weekly-volume bars measured 29.3px wide at 320px in a fresh browser run (waived since 2026-12-13). `WeeklyVolumeCard` now scrolls the bar row horizontally (`overflow-x-auto`, row `w-max min-w-full`), pins each bar at `min-w-11`, and keeps the selected week in view (scrollIntoView, reduced-motion aware). Measured after the fix: every bar 44×116 at 320px, page overflow 0, selected (newest) bar fully in view in both themes.
- Checks: unit 2292/2292; format/content/encoding/type-check clean; production build exit 0; bundle 415.7/416 kB (+0.2 from the card change), boot 54.2/120, largest lazy 34.0/34; weekly-volume spec extended to gate BOTH dimensions ≥43.5 on all 8 bars and passing on chromium + mobile-chrome; Progress-neighborhood specs (progress-insights, checkbox-hit-targets, product-polish) 26/26 across both projects; static production suite 25/25; screenshots eyeballed at 320/390 in both themes. Visual-regression baselines untouched (Linux-CI-only, 1280px, where the card's rendering is unchanged).

### Keyboard audit + third research ring (2026-12-17, pass 3)

- Inspicado still offline (503). Third research ring via the iTunes store API, one search each: Peloton (792750948), FitOn (1442473191), Centr (1382530817), Motra formerly Train Fitness (1548577496), JuggernautAI (1515756471), Oura (1043837948), HabitMap (6466727374), Grit (6446997766). Coverage now 35 products across passes. Ideas checked against code and parked with reasons: automatic watch rep tracking (no wearable platform), class/video content (no assets), streak challenges (deliberate "counted kindly" posture), readiness "limiter" attribution (would over-claim from ~three self-rated sliders; the Weekly Review already states score + confidence + coverage, and docs/CANNOT_PROVE.md sets that bar).
- Keyboard-only audit (temporary spec, deleted after): 30 Tab stops across Today and 30 inside the session runner — every visible stop carries the 2px `:focus-visible` ring (the one unringed reading was `document.activeElement === body` at the wrap point after Tab resumed from a removed dialog, an artifact, not a tab stop); the runner's Tab trap held for all 30 stops; a set was completed entirely by keyboard (type load, type reps, Enter on the per-set "Done" button, aria-pressed flips true); Escape opens the discard guard with focus on the safe action "Keep editing", and a second Escape cancels back.
- Harness lesson (failure log): on the dev server the guard-cancel restore strands focus on `body` (StrictMode double-invoke recaptures the opener as the dialog's own focused button, so the restore targets a disconnected node). On the production build the same cycle restores focus to the reps input — verified with a focusin trace on both. Rule: audit focus-restore paths against the production build (`playwright.static.config.js`), not the dev server.
- Zero source changes this pass; the tree keeps only the earlier 2026-12-17 pass's files (WeeklyVolumeCard fix + spec gate + DESIGN.md).

## Failure log (so the next session does not repeat these)

- 2026-12-11: audit found the app rendering the Le Studio monochrome kit
  with four decorative accent hues and emoji chrome while its own logo is
  an amber dawn peak. Fix: tokens recoloured to the logo's warm family,
  amber locked to ascent/active jobs, emoji controls replaced with SVG.
  Lesson: check the swap test against the app's own mark before reaching
  for the shared kit's defaults.
- 2026-12-11: stored screenshots (`docs/screenshots/`) were stale enough
  to show a truncated session title and a mis-columned Progress card.
  Lesson: re-shoot after visual changes (`npm run screenshots`) and look
  at the images; do not trust code alone.
- 2026-12-12: a checkpoint claimed target-size fixes across eight
  components, but the recovered tree held only part of that pass —
  browser measurement found 60 small targets on More alone (mostly
  40px segmented controls), a 32px toast dismiss and a smooth-scroll
  bypass. Lesson: trust the tree and fresh measurements over checkpoint
  prose; re-audit after any checkout recovery before reporting counts.
  The fixes were re-applied (102 min-height bumps plus the specific
  spots) and re-measured; the `public/screenshots/` copies the landing
  serves are not written by the screenshots script and must be synced
  by hand.
- 2026-12-12 (deeper pass): the visible-DOM audit and the token table
  still hid four gap classes — light success/review text failed AA on
  surface-2 (only their soft tints had ever been checked), four
  conditional-state buttons were text-height, landing nav links were
  44px tall but 30–36px wide, and primary names ellipsized at phone
  widths. Lesson: compute every text token against its hardest ground,
  source-sweep buttons including states the audit cannot reach, and
  measure both dimensions of every target. Fixes landed with this
  entry; the temporary audit spec was folded into
  `e2e/design-ascent.spec.js` and deleted.
- 2026-12-13: the audit harness itself was rendering dark in every pass
  that used the `Desktop Chrome` device descriptor — a phase-2 run that
  asked Playwright for `colorScheme: 'light'` produced byte-identical
  dark placeholder values to the dark run beside it. Lesson: never trust
  the requested scheme; force each theme through the app's own theme
  control and read the class back (the permanent placeholder test now
  cycles the theme button to both states explicitly). Token-level
  contrast tables also missed that Chrome renders placeholders at 50%
  alpha — compute the effective rendered colour, not the token alone.
- 2026-12-13: two temporary audit specs burned their full 10-minute
  timeouts on navigation, not findings — the quick-workout search filters
  by the profile's kit, so an assisted-machine lift simply never appears
  for a dumbbell profile; and completing onboarding auto-starts the
  recommended programme, so "Start programme"/"Schedule" buttons the
  script waited for do not exist. Lesson: assert the state the app is
  actually in first, prefer `data-testid` hooks over guessed button
  text, and keep temporary audits single-purpose — the permanent tests
  folded from them use the paths that provably exist.
- 2026-12-13/15 (orderliness, from Henry's "fix the ui make it orderly"):
  a rendered-geometry audit (section radius/padding/borders, stacked
  gaps, control heights) found the Train current-programme card wearing a
  success-green border and percent pill while every sibling card wore the
  line colour, and the "View programme" disclosure rendering as a borderless
  beige slab. Those landed 2026-12-13 (line border, neutral pill, bordered
  disclosure with padded body) and were re-verified 2026-12-15. Two audit
  readings were artifacts and needed no fix: the Exercises "Search" label
  weight (the audit measured the label wrapper; the visible span already
  shared the Muscle/Level classes) and the 46px More-tab gaps (non-section
  headings between cards, deliberate rhythm). The Today hero meta line broke
  mid-date at the hyphen; date plus week now ride in one nowrap span and the
  line wraps at the separator instead (verified in the regenerated
  screenshot and a desktop line count).
- 2026-12-15 (competitor pass, Inspicado-first): Inspicado's public pages
  are a teaser library — app summaries, screen counts and the first screen
  strips load, the rest sits behind login plus a Cloudflare check, and its
  text search does not resolve app names (a "Strong" search returns
  screenshot-text matches). Boostcamp and JEFIT return 404 at their App
  Store ids. Lesson: treat Inspicado as discovery and first-impression
  evidence (Hevy's Recent Exercises picker, Fitbod's numbered onboarding
  with Skip, Ladder's sign-in wall were all directly visible), and verify
  behaviour on official help/store pages before building on it. Two ideas
  shipped from the pass: programme pause (Train "Take a break" 1/2/4 weeks;
  Today swaps hero and missed-debt prompts for a paused card; resume folds
  overdue sessions forward via replanSchedule) and recently-logged lifts
  leading the unfiltered quick picker. Bundle total re-baselined
  414 to 416 kB with the reason recorded in scripts/bundle-budget.cjs;
  boot and largest-lazy budgets unchanged. Parked with reasons: in-session
  PR flags (records would need draft-set evaluation; the post-session PR
  card and records wall already carry it), collapsing finished blocks
  (hides the ledger rows that are the signature), sign-in walls and
  community feeds (offline, no-account product decision),
  skip-on-every-onboarding-step (steps feed the programme builder; the
  final-step skip with defaults already exists), video demos and watch
  integrations (no assets or platform surface here).
- 2026-12-15 (calendar follow-up): [Strava training log](https://support.strava.com/en-us/articles/15402077-training-log)
  and [Caliber release notes](https://feedback.caliberstrong.com/announcements)
  both connect days to activity details. In Progress, open the actual ledger
  rows under the selected day. Keep Repeat on the existing Quick path with
  full history. Weekday labels and underlines supplement colour. Below
  seven 44px targets, show a wrapping list of trained dates. No animations,
  scheduling changes, sharing or new storage.
- 2026-12-17: audit-harness lesson: in the demo programme the Train session
  rows render only "Move to" controls — the per-session Start button the
  train-view code can render is not reached by demo data, so a runner-state
  audit must enter from Today's hero "Start workout" button (what the
  standing suite already does). Two audit attempts timed out on this before
  the route was fixed.
- 2026-12-17 (pass 3): keyboard-audit harness lesson: the dev server's
  StrictMode double-invoke breaks DialogShell's focus restore for any
  dialog closed via its own Escape handler (the second effect run
  recaptures the opener as the dialog's own focused button; the restore
  then targets a disconnected node and focus strands on body). The
  production build restores correctly — verified with a focusin trace on
  both. Audit focus-restore paths against `playwright.static.config.js`,
  never the dev server.
- 2026-12-17 (pass 4): jargon sweep of the Train surface found raw programme
  vocabulary shown untranslated: the pick card printed the progression slug
  ("• 4w • weekly-load"), the detail line said "progression weekly-load"
  with no explanation of mesocycle, and the editor's superset badge assumed
  the reader knows the word. Fixes: PROGRESSION_LABEL maps the four shipped
  slugs (linear, weekly-load, reps, double-progression) to plain words with
  a readable fallback for unknown slugs (dashes become spaces); "Mesocycle"
  and "Superset" get JargonHelp chips backed by new glossary entries; the
  pick-card pill now reads "• 4w • load climbs each week". No test pinned
  the old strings; new wiring tests cover TrainView mesocycle and
  ProgrammeEditor superset chips, and a glossary test fails if a programme
  slug ships without a plain label. Bundle: copy trimmed once after the
  total crossed 416.1/416; budget holds at 416 with boot and largest-lazy
  unchanged. Idea and signature move untouched.
- 2026-12-17 (pass 5): extreme-data audit — the layout gates hold under the
  biggest content the product can hold. Research ring 5 (Inspicado still 503;
  iTunes store API): Alpha Progression, Gym WP, FitNotes, Progression,
  HeavySet, Iron Path, StrengthLog surfaced; all parked with reasons
  (per-set adaptive loads need validated history math the CANNOT_PROVE bar
  gates, video libraries have no assets, watch/camera features have no
  platform, broad cardio is charter scope). Audit lens: extremes at 320px in
  both themes — a 40-character day title (the editor cap), the longest lift
  name available to a bodyweight profile (29 chars), the 8-set cap, and a
  999.9 kg logged set flowing into records wall and weekly volume. Result:
  zero source changes. Long titles and long lift names wrap instead of
  clipping; the sets stepper disables at 8; the extreme set saves and the
  records wall and volume card render it with overflow 0, zero live
  ellipsis and one h1 everywhere; the extreme state survives reload through
  the editor. Harness lessons for the failure log: the app's own theme
  control sits behind any open dialog's scrim, so audits must cycle theme
  with no modal open (between open/close, not inside); the editor's
  add-exercise list filters to the profile's onboarding equipment, so a
  bodyweight-only profile cannot reach dumbbell-named lifts (longest
  reachable name 29 chars); the editor's rename control is generically
  named "Rename day" while its prompt carries the day title.
- 2026-12-17 (pass 6): real feature work from the repo's own backlog. The
  pick is roadmap #5, the workout note snippet picker: while writing the
  session note, your own recent note text (newest first, deduped
  case-insensitively, up to three) comes back as wrap-chips under the
  field; one tap appends the full text after what is written. Chips wrap
  rather than truncate (the audit gate allows no live ellipsis) and carry
  the full text in the title. Implementation: recentNoteSnippets +
  appendSnippet in sessionNotes.js (pure, unit-tested), a reuse-chip group
  in the runner's SessionSummary fed from history the runner already holds,
  hidden until history has notes (fresh-profile e2e proves the absence).
  The demo generator now writes occasional seeded, contextual plain-word
  notes with matching noteTags, so demo mode exercises the journal, search
  and the picker together. Docs: ROADMAP #5 struck through as shipped,
  USER_GUIDE gained "Reusing a recent note". Bundle: total re-baselined
  416 → 417 kB in scripts/bundle-budget.cjs with the reason recorded (repo
  precedent for requested product logic); the demo fixture's new seeded
  notes move the leaves chunk, so the largest-lazy gate was re-baselined
  34 → 35 kB the same way. Measured total 416.5/417, boot 54.3/120,
  largest lazy 34.2/35. Bug sweep found no open GitHub
  issues, no TODO/FIXME in src; the picker's own edge cases (empty
  history, non-string fields, empty snippet, dedupe) are pinned by tests.
- 2026-12-17 (pass 6 verification, final numbers): unit 2303/2303,
  integrations 2327/2327, format/content/encoding/type-check clean, build
  exit 0, bundle-budget passed (boot 54.3/120, largest lazy 34.2/35, total
  416.5/417), browser: note-snippets 2/2 + demo-dependent set 6/6 on the
  production build, static suite 25/25.
- 2026-12-17 (pass 7, feature: visible chart-data explorer, roadmap #3):
  the e1RM trend chart's numbers were screen-reader-only; sighted users who
  wanted the exact per-session estimates had no path. A "Show the numbers"
  disclosure (details/summary, min-h-11, testid trend-data-explorer) now
  renders the same table the sr-only block carries: session number, date,
  fmtWeight e1RM, bounded scroll. The sr-only table is untouched, matching
  the roadmap's "screen-reader data remains available". No new computation:
  the disclosure reuses trendBand.rows and fmtWeight. Docs: ROADMAP #3
  struck shipped, USER_GUIDE "Reading your progress" bullet. Bundle: no
  re-baseline needed (total 416.6/417, boot 54.2/120, largest lazy 34.2/35;
  the disclosure cost ~0.1 kB gz).
- 2026-12-17 (pass 7 verification): unit 2303/2303, integrations 2327/2327,
  format/content/encoding/type-check clean, build exit 0, bundle-budget
  passed, browser e2e chart-data-explorer 2/2 on the production build
  (disclosure opens, 44px summary floor, per-row date/weight, sr-only table
  still present with the same row count; fresh profile: no explorer, no
  broken surface), static suite 25/25.
- 2026-12-17 (pass 8, feature: faster profile re-editing, roadmap #4):
  reopening "Edit onboarding" forced a linear walk through all five steps
  with Save only on the last one. Editors (initial=store.onboarding present)
  now get a jump-chip nav (Goal/Place/Kit/Schedule/Fine-tune,
  aria-current=step, data-testid onboarding-step-jumps) and a "Save changes"
  secondary button on every non-final step (data-testid
  onboarding-save-changes); complete() already sent the full state, so
  saving from any step is safe by construction. First-run onboarding renders
  neither, matching the roadmap's "useful shortcut" framing. An exports
  audit (untracked hidden-exports-audit.mjs) confirmed the previous
  computed-but-unrendered seam is closed: 0 of 1208 lib exports are
  unreferenced by UI code, so no hidden-signal feature was available this
  pass. Docs: ROADMAP #4 struck shipped, USER_GUIDE "Changing your setup
  later". Bundle: no re-baseline (total 416.8/417, boot 54.2/120, largest
  lazy 34.2/35; the chips cost ~0.2 kB gz; total headroom now 0.2 kB - the
  next product feature will need a total re-baseline).
- 2026-12-17 (pass 8 verification): unit 2303/2303, integrations 2327/2327,
  format/content/encoding/type-check clean, build exit 0, bundle-budget
  passed, browser e2e profile-reedit 1/1 on the production build (first run
  shows no chips and no save shortcut; edit mode shows 5 chips with
  aria-current, jumps to Kit, Barbell tick persists through Save changes and
  a reopen), static suite 25/25.
- 2026-12-17 (pass 9, catalogue: one honest search everywhere, brief
  "improve the workout catalogue"): the Exercises tab searched with a raw
  substring test (data.js searchExercises) while the onboarding picker and
  Quick workout used exercisePicker.js's forgiving matcher (case/diacritic/
  punctuation-insensitive, prefix-per-word, run-together "pulldown", gym
  shorthand db/bb/kb/rdl/ohp/lat/pec...). Provable misses in the catalogue:
  "push up", "pushups", "squats", "crunches", "sit ups" all returned nothing.
  searchExercises now delegates to matchesQuery; haystackFor additionally
  reads e.aliases so registered aliases stay meaningful under token matching
  (the legacy alias test pins this). New: plural tolerance via a conservative
  singular strip (from 3 letters, alias keys exempt so "abs" keeps its
  expansion), plus pressup/pressups -> "push up" aliases. Exercises tab got
  an empty-results card with Clear filters (data-testid catalogue-empty) -
  a zero-result search was previously a bare count line and nothing else.
  Bundle: total re-baselined 417 -> 418 kB in scripts/bundle-budget.cjs with
  the reason recorded (measured 417.1; boot 54.2/120, largest lazy 34.3/35).
- 2026-12-17 (pass 9 verification): unit 2309/2309 (+6), integrations
  2333/2333 (+6), format/content/encoding/type-check clean, build exit 0,
  bundle-budget passed, browser e2e catalogue-search 2/2 on the production
  build (three spellings of push-up; dead-end search shows the empty card and
  Clear filters restores the list), static suite 25/25.
- 2026-12-17 (round 11, archive per-session browsing + selective restore,
  continuous-loop round): the last open backlog item with a clear user need
  was roadmap #2's parked half. Bulk archive/restore already existed in More
  → Storage health & maintenance; "Restore archive" was all-or-nothing, so a
  user who archived three years of history and wanted one session back had to
  restore everything. Added: listArchivedSessions() (newest-first summaries:
  date, optional title, set count; meta row excluded) and
  restoreArchivedSessions(ids) in archive.js — the bulk path's integrity
  rules scoped to a selection (tombstone-covered rows stay deleted and are
  dropped from the archive; a newer live row wins and its archived copy stays
  archived; restores move rows atomically with flattened set mirrors
  rebuilt). Service boundary gained listArchive()/restoreArchived(ids).
  StorageDiagnostics gained a "Browse archived sessions (n)" disclosure
  (visible when diag.archived > 0) with a title/date filter input, per-row
  Restore behind dialogs.confirm, honest result messages (restored / newer
  copy already live / deleted-more-recently stays deleted), and UTC-pinned
  date formatting (same pattern as ProgressView month headers). Also fixed a
  staleness defect the e2e caught: the panel computed its snapshot once at
  mount, so a CSV import on the same tab left "Archive old sessions" disabled
  and counts stale — MoreView now passes the live history count and inspect()
  awaits whenPersisted() before reading IDB (swallowing its error so a
  persistence failure surfaced elsewhere can't blank the panel). Bundle: no
  re-baseline needed (total 418.0/418 exactly at the gate, boot 54.2/120,
  largest lazy 34.3/35; headroom now 0.0 kB — the next feature must
  re-baseline the total gate with a recorded reason).
- 2026-12-17 (round 11 verification): unit 2314/2314 (+5 archive-browser
  tests: list shape/sort, selective restore, live-wins keeps the archived
  copy, tombstone never restored and dropped, empty/unknown selection),
  integrations 2338/2338, format/content/encoding/type-check clean, build
  exit 0, bundle-budget passed, browser e2e archive-browser 1/1 on the
  production build (imports three sessions old/new via the Strong CSV path,
  archives exactly the two old ones, browses, filters, restores one behind
  its confirm, verifies 2 live sessions afterwards and 1 still archived),
  static suite 25/25. Round-10's keyboard-journey e2e remains in the suite
  (2/2) from its own run.
- 2026-12-18 (insane-depth specific-not-generic pass): route was app plus landing, with the Always and App tiers and Lifecycle where triggered. Three read-only audit lanes had disjoint files; notes/progress and landing/motion returned, while the catalogue/archive lane was interrupted after the lead covered it directly. The referee was production-browser measurement, not helper assertion.
- Proven defects fixed: archive rows used `truncate` (458>123px at 320px); long note chips cut at 42 characters with an ellipsis; unilateral Side set selects measured 38px and the Kit jump chip 40.8px; edit mode exposed first-run quick-start, sample-data and final-skip actions; jump focus stayed in the footer; Start over did not reset sport or ride days; `appendSnippet` duplicated terminal punctuation; form control borders measured about 1.2:1; landing title/OG used the documented level-up metadata risk, amber spread beyond the ascent move, and `today-scheduled.png` showed Train.
- Fixes: archive titles wrap; note labels keep full text with a 44px minimum and punctuation-safe append; side-select and jump targets are 44px; first-run actions are gated by `!editing`; jump focus moves to the step heading; Start over resets sport and ride days; `--control-line` (`#8a7c66` light, `#8f8270` dark) carries interactive borders; landing metadata is "Arise — Training log and coach", labels/checks/quote are neutral, and the screenshot capture plus alt text now match Today.
- Verified: unit 2318/2318, integrations 2342/2342, format/content/encoding/type-check clean, build exit 0, bundle 418.1/419 after the recorded 418 to 419 re-baseline (boot 54.2/120, largest lazy 34.3/35), production browser 40/40. Post-fix audit: zero archive ellipsis, zero note unicode ellipsis, zero runner small targets, zero control-border failures. The corrected Today screenshot was eyeballed.
- Unchecked: real screen reader, physical device, CI-hosted run, independent blind reviewer, Firefox/WebKit and a full motion walkthrough. Inspicado still returned 503, so no new reference screens were inspected; existing Dawn Ledger references and raw history were used. Helper findings about announcer queueing, disabled/hidden focus-trap boundaries, multiple-Escape arbitration and save-failure recovery were not reproduced and remain unverified, not shipped fixes.
- Approvals still needed: commit, push, PR, merge and deploy. All changes are local and uncommitted.
- 2026-12-18 (focus-trap repair): the worst reproduced keyboard defect was in the shared dialog boundary logic. Both `useDialogA11y` and `DialogShell` counted disabled, hidden and negative-tabindex controls as focusable. In onboarding's Kit step, unticking Bodyweight disabled Next; Tab from Back then escaped the dialog instead of wrapping to Close. The production-browser regression failed before the fix and passed after it.
- Fix: new `focusableElements(root)` in `src/lib/a11y.js` excludes disabled controls, elements without client rects, CSS-hidden/collapsed controls and `tabIndex < 0`; both dialog implementations now use it. Unit coverage is in `tests/a11y.test.js`, and the keyboard regression is in `e2e/onboarding-draft.spec.js`.
- Verified 18 Dec 2026: unit 2320/2320, integrations 2344/2344, format/content/encoding/type-check/screenshots/exercise-images clean, production build exit 0, bundle gate passed at 418.2/419 kB (boot 54.2/120, largest lazy 34.3/35), related production browser specs 11/11 and design/Strong-import specs 28/28. Nothing committed, pushed, merged or deployed.
- Unchecked: real screen reader, physical devices, CI-hosted run, independent blind reviewer, Firefox/WebKit and the remaining unverified announcer/multiple-Escape/save-failure hypotheses.
- 2026-12-18 (round 14, announcer and Guided cancel-focus repair): two defects were reproduced before editing. The app announcer dropped distinct messages inside its 800 ms global window with no trailing delivery; a fake-timer regression expected `['First', 'Third']` but got `['First']`. Guided's unfinished-save confirmation used `restoreFocus={false}` for both confirm and cancel, so Escape closed the dialog and left focus on `<body>`; the production regression failed before the fix.
- Fixes: `announce` now holds one replaceable pending message and delivers the latest distinct message at the existing global boundary, while preserving per-key repeat suppression and clearing timers on reset/unmount. Guided now refs its Save session button and restores focus only in `onCancel`; the confirm path remains unchanged. Added `tests/a11y.test.js` and `e2e/guided-mode.spec.js` coverage, including a confirm-save guard.
- Verified: both regressions failed before and passed after. Unit 2321/2321; integrations 2345/2345; format/content/encoding/type-check/screenshots/exercise-images clean; production build exit 0; bundle 418.3/419 kB (boot 54.2/120, largest lazy 34.3/35), no re-baseline. Selected production browser specs 38/38, including design/Strong-import 28/28 and Guided 3/3. A real-browser Guided probe showed the live region advance to the current set after a rapid burst, with the intermediate message coalesced.
- Save/recovery audit: no save/data-loss defect was reproduced, so no save-path code changed. Multiple-Escape behavior was not broadened without new evidence.
- Unchecked: real screen reader, physical devices, CI-hosted run, independent blind reviewer, Firefox/WebKit. Nothing committed, pushed, merged, deployed or sent; all earlier uncommitted work preserved.
- 2026-12-18 (round 15, reduced-motion browser audit): the specific-design review targeted the backlog's remaining motion path rather than starting a generic redesign. Two defects were reproduced with the OS explicitly set to no-preference and Arise's own Reduce motion preference enabled. Weekly volume still requested `behavior: "smooth"` when an older week was selected; its new browser regression failed with `Expected: "auto", Received: "smooth"`. Exercise illustrations also kept cycling through frame 1, 2, 3 and back to 1; their new regression found 3 distinct sources instead of 1.
- Fixes: `WeeklyVolumeCard` now uses the existing `scrollIntoViewWithReducedMotion` helper, which honors both the OS media query and the app root class. `ExerciseIllustration` includes that root class in its existing reduced-motion check, leaving the normal frame timer unchanged. Regressions are in `e2e/weekly-volume.spec.js` and the new `e2e/reduced-motion.spec.js`.
- Verified: both regressions failed before and passed after. Preservation probes showed normal mode still cycles through 3 frames, OS reduction holds frame 1, and a real profile retains the in-app setting after reload with 1 stable frame. Unit 2321/2321; integrations 2345/2345; format/content/encoding/type-check/screenshots/exercise-images clean; production build exit 0; bundle 418.3/419 kB (boot 54.2/120, largest lazy 34.3/35), no re-baseline; selected production browser specs 41/41.
- Unchecked: real screen reader, physical devices, CI-hosted run, independent blind reviewer, Firefox/WebKit and a full motion walkthrough. Other parked flows were not audited this round. Nothing committed, pushed, merged, deployed or sent; all earlier uncommitted work preserved.
- 2026-12-18 (round 16, weekly review and More keyboard audit): three defects were reproduced on the production build. Choosing a settings-search result with Tab and Enter scrolled to `sec-guided` but left focus on `<body>` after the result button disappeared. Accept week dismissed the weekly card and also left focus on `<body>`. With no structural directives, Show reasons changed to Hide reasons without revealing any content. All three new browser regressions failed before the fixes.
- Fixes: `MoreView.jumpToSetting` now focuses the destination heading with `tabIndex = -1` after scrolling, so clearing the query cannot strand focus. `WeeklyReviewCard` tracks its section and, only when Accept disconnects it and focus is on the body, moves focus to the existing `#main` landmark. The reasons button renders only when structural directives exist. Review calculations and settings matching are unchanged. Regressions were appended to `e2e/design-ascent.spec.js`.
- Verified: all three regressions failed before and passed after. Unit 2321/2321; integrations 2345/2345; content, encoding, type, screenshot, exercise-image and format checks clean; standalone production build exit 0; bundle 418.5/419 kB (boot 54.2/120, largest lazy 34.3/35), no re-baseline; selected production browser specs 44/44. The combined `npm run verify` wrapper hit its 300 s limit during the build after both test suites passed, so build and budget were rerun separately and passed explicitly.
- Unchecked: the directive-bearing weekly-review variant, remaining More workflows, real screen reader, physical devices, CI-hosted run, independent blind reviewer and Firefox/WebKit. Nothing committed, pushed, merged, deployed or sent; all earlier uncommitted work preserved.
- 2026-12-18 (round 17, weekly-review acknowledgement persistence): solo small-fix route inside the app-flow review. Idea sentence: “This weekly review feels like Arise’s own training ledger because accepting a week is kept in the same on-device store as the training, and the thing a person should notice is that Arise does not ask again after a reload.” The signature move and Dawn Ledger visual system are unchanged; the closest default was a generic dashboard card, but no visual restyle was evidence-backed. Swap test: no visual section changed, and a competitor swap would not alter this storage defect; no blind brand test was applicable. Inspicado returned 503 at 13:01 UTC, so no new external reference was claimed. Logo, SEO, paywall, swarm and routine sections were skipped as inapplicable.
- Reproduced: with normal saves enabled, Accept week dismissed the card and moved focus to `#main`, but the canonical profile row contained no `lastWeeklyReviewAck`; reload brought the same card back. The field was omitted from both `decompose()` and `loadStoreFromIdb()`. The first demo-only reproduction was not persistence evidence because demo mode intentionally skips saves, so the audit repeated with `demo: false` and a canonical storage round-trip. Both new regressions failed before the fix: the unit read `undefined`, and the browser found one card where zero were expected.
- Fix: `src/lib/storage.js` now writes and reads `lastWeeklyReviewAck` through the existing profile row, defaulting to null. Review calculations, UI and export/import policy are unchanged; demo mode remains intentionally non-persistent. Regressions live in `tests/idb-storage.test.js` and `e2e/design-ascent.spec.js`. The browser fixture enables normal saves on demo data; it is not a from-scratch onboarded profile. `docs/DATA_DICTIONARY.md` now names the field.
- Verified: both regressions failed before and passed after. Unit 2322/2322; integrations 2346/2346; format, content, encoding, type, screenshot and exercise-image checks clean; standalone production build exit 0; bundle 418.5/419 kB (boot 54.2/120, largest lazy 34.4/35), no re-baseline; selected production browser specs 43/43 (32 standing + 11 adjacent). Phone (390px) and desktop (1440px) screenshots were looked at before and after; `week:2026-12-14` read back after Accept and after reload, the card count stayed zero, and sideways overflow stayed false at both widths.
- Unchecked: the directive-bearing weekly-review variant, a from-scratch onboarded profile with a completed week, remaining More workflows, real screen readers, physical devices, CI-hosted run, independent blind review, Firefox/WebKit and a full motion/haptic walk (neither changed). Nothing committed, pushed, merged, deployed or sent; all earlier uncommitted work preserved.
- 2026-12-18 (round 18, directive-bearing weekly review): solo small-fix route inside the app-flow review. Idea sentence: “This weekly review feels like Arise’s own training ledger because every proposed change keeps its own margin note, and the thing a person should notice is that a planned deload is explained as part of the programme rather than called no deload needed.” The signature move and Dawn Ledger visual system are unchanged; no visual restyle was evidence-backed. Swap test: a competitor swap would not alter the contradictory deload state, shared reason toggle or Accept crash, so no blind brand test was applicable. Inspicado returned 503 at 14:09 UTC, so no new external reference was claimed. Logo, SEO, paywall, swarm and routine sections were skipped as inapplicable.
- Reproduced: a programmed mesocycle deload produced 11 recovery directives with `mesoDeloadDue: true`, `deloadDecision.yes: false` and readiness `as-planned`. The card said “11 changes next week” and “Programme: no deload needed,” with no deload banner; Markdown export also omitted the planned deload. Each Why button measured 16.5px high, had no `aria-expanded`, and opened all 11 reasons at once. Accept week reached the error boundary because the acknowledged branch returned partial data and rendering read `data.completion.done`. The programmed-deload Markdown regression and both new browser regressions failed before the fixes, including one `Something broke` render.
- Fix: all acknowledged reviews now return null, so Accept dismisses the card with or without directives and stays dismissed after reload; the broken persistent `alreadyApplied`/Done path was removed. Shared `isDeloadPlanned()` covers fatigue, programmed mesocycle and genuine-readiness deloads, while recovery-session alone stays false; the card and Markdown export use it. Reason state is a Map keyed by review week, exercise, kind and substitution target. Rotation reasons default open, others default closed, and individual and global toggles work independently with 44px targets, `aria-expanded`, `aria-controls` and hidden reason paragraphs. Changes are in `WeeklyReviewCard.jsx`, `weeklyReviewMarkdown.js`, their unit tests and `e2e/design-ascent.spec.js`.
- Verified: unit 2325/2325; integrations 2349/2349; focused Markdown tests 13/13; format, content, encoding, type, screenshot and exercise-image checks clean; `git diff --check` clean; standalone production build exit 0; bundle 418.7/419 kB (boot 54.2/120, largest lazy 34.4/35), no re-baseline; selected production browser specs 45/45, including all five weekly-review tests. Phone (390px) and desktop (1440px) readback showed one banner, 44px Why controls, one reason opening individually, zero cards after Accept, persistent acknowledgement and no JavaScript errors. Final screenshots were inspected, including fresh banner captures in both OS color schemes; computed text contrast was 6.49:1 for the heading and 8.17:1 for the body. One initial scratch desktop seed timed out but did not reproduce on rerun or in the permanent suite.
- Unchecked: rotate-specific rendering, a genuine-readiness deload browser variant (helper units cover that logic), a from-scratch onboarded profile with a completed week, remaining More workflows, real screen readers, physical devices, CI-hosted run, independent blind review, Firefox/WebKit and a full motion/haptic walk. Nothing committed, pushed, merged, deployed or sent; all earlier uncommitted work preserved.
- 2026-12-18 (round 19, full-skill deep pass: public honesty, brand and install assets, landing, records): solo evidence-led route across the skill's remaining sections, not a generic redesign. Idea sentence: “Arise feels like a training ledger whose cover tells the truth, because every public claim, install image and illustration is generated from the same master evidence the app uses, and the thing a person should notice is that nothing promises what the build cannot do.” The signature ascent move and Dawn Ledger visual system are unchanged; no visual restyle was evidence-backed. Swap test: a competitor swap would not fix a 1.15:1 illustration, blank splash screens or overclaiming copy, so no blind brand test was applicable. No new external reference was claimed. Paywall, swarm and routine sections were skipped as inapplicable; no helper wave and no measurement routine was started.
- Reproduced: the bundle exceeded its cap at 420.5/420 kB; the expanded teaching illustration measured 1.15:1 contrast in desktop light theme (dark 4.89:1); install icons were not byte-reproducible and splash files could render blank; the screenshot gallery produced duplicate and mid-scroll frames; the landing had no skip link or main landmark, no synthetic-data captions and incomplete illustration attribution; several documents claimed screen-reader detection, felt haptics, completed device passes, a supported WebDAV path and vendor behaviour that the code and CSP do not have.
- Fixes: duplicated MoreView legal/accessibility copy was consolidated with warnings and behaviour intact (420.5 to 419.9 kB, cap not raised; a third Terser pass was tried and reverted); the light-theme illustration filter now uses a transparent background (3.84:1 light, dark unchanged 4.89:1, mobile 14.94:1 dark and 17.08:1 light); `scripts/generate-brand-assets.mjs` derives three icons and eight splashes from `public/logo.svg` with a byte `--check`, opacity, nonblank, pixel and safe-zone inspection, wired into `verify` as `brand:check`; `scripts/screenshots.mjs` now builds, clears and restarts the auto-started programme, resets dialog state, rejects alerts, unloaded images and duplicate frames and writes both galleries atomically; `public/landing.html` gained a skip link, main landmark, bounded copy, two visible `Synthetic app data` captions, full Bryl Lim/Everkinetic CC BY-SA 4.0 attribution with the 74-of-76 mapping notice and a light-theme adaptation notice; `tests/public-honesty.test.js` adds 11 static contracts; privacy, accessibility, network-boundary, roadmap, data-dictionary and ADR records were aligned to the actual coach gate, contextVersion 4 allowlist, local schema and CSP host limits; `docs/HANDOVER.md` and `docs/brand-use-sheet.html` were added.
- Local SEO baseline (no live claims): both publication surfaces are static HTML titled “Arise — Training log and coach” (30 characters); meta descriptions are 144 characters in `index.html` and 130 in `public/landing.html`; `public/robots.txt` is allow-all with no Sitemap line; there is no sitemap, canonical URL, JSON-LD schema, `og:image` or `og:url` because no verified absolute deployment URL exists in the repo and none is invented; the landing carries only `og:title`, `og:description` and `og:type`. No live indexing, ranking, AI-prompt visibility, conversion or revenue evidence exists and none is claimed; no SEO drift routine was scheduled. Live robots/header/indexing reads stay unchecked until the owner names a canonical URL.
- Verified: unit 2337/2337; integrations 2361/2361; content, encoding, type, format, screenshot-syntax, brand and exercise-image gates clean; standalone production build exit 0; bundle 419.9/420 kB (boot 54.7/120, largest lazy 34.4/35), no re-baseline; public-honesty contracts 11/11; brand check 11/11 byte-reproducible assets; final production-browser batch 32/32 across desktop and mobile Chromium (haptics, illustration contrast, reduced motion, weekly volume and the five landing tests), plus history-edit 10/10 and the evidence export-retry test on both projects. On the dev server, `e2e/evidence-error.spec.js` passed 4/4 across both projects and the recovery grep passed 3/3 (recovered-draft discard with focus restore, delayed-save exit blocking, failed-save announcement until dismissed). JavaScript-disabled landing and brand use sheet were rendered at 390 and 1440 px with zero scripts, one main, both captions, all images loaded and no overflow, and both captures were visually inspected. Final app gallery frames are distinct and byte-identical across `docs/screenshots` and `public/screenshots`.
- Harness note: `e2e/evidence-error.spec.js` and `e2e/helpers.js` `awaitPersisted()` read the store through a dev-only dynamic `import('/src/lib/store.js')`, which a production preview cannot serve. On the production build the unreadable-summary alert and its Reload app button passed in both projects and only that import failed; the spec and the recovery grep were therefore run on the dev server like earlier rounds. This is a test-harness limit, not an app defect, and it is not claimed as production evidence.
- Unchecked: real screen readers, physical devices, haptic feel, CI-hosted runs, independent blind review, Firefox/WebKit, a full motion walkthrough, a full restore drill from backup, live SEO/indexing reads, a canonical deployment, custom CSP hosts and any real-user measurement baseline. Nothing committed, pushed, merged, deployed or sent; all earlier uncommitted work preserved.
- 2026-12-18 (round 20, production-safe recovery and evidence harness): solo small-fix route under skill revision 34. No app UI or visual system changed. Inspicado returned HTTP 503, so no new competitor screen was claimed.
- Reproduced: the round-19 evidence history assertion and recovery onboarding depended on dev-only `/src` imports. After replacing those reads, the production save tests still did not observe their module routes; delayed-save and failed-save assertions failed before the route fix. Blocking service workers for that test group made both routes observable and both tests pass. These were harness defects, not reproduced app regressions.
- Fix: `e2e/helpers.js` adds direct IndexedDB row reads and an onboarding-specific durable wait; `e2e/evidence-error.spec.js` reads canonical session rows; `e2e/resilience.spec.js` uses that wait for onboarding and blocks service workers only in the active-workout group so save routes reach the network. The general `awaitPersisted()` queue drain is unchanged for later-write dev callers.
- Verified: syntax, format, type, content and encoding checks clean; production build exit 0; bundle 419.9/420 kB (boot 54.7/120, largest lazy 34.4/35), cap unchanged. Final focused production browser result 14/14 across desktop and mobile Chromium: unreadable evidence with preserved history, persistent export error and retry, draft reload recovery, recovered-draft discard and focus, delayed-save exit blocking, persistent failed-save announcement, and completed-set discard confirmation. An earlier dev run during 100% CPU load timed out and crashed a browser target, so it is not counted as passing evidence. Unit and integration suites were not rerun because app source did not change; their round-19 results remain 2337/2337 and 2361/2361.
- Unchecked: a complete e2e sweep, other dev-only import callers and the resilience theme tests, real screen readers, physical devices, Firefox/WebKit, hosted CI and independent blind review. Next parked item: convert later-write waits to explicit expected-state reads before making more specs production-safe. Nothing committed, pushed, merged, deployed or sent; no Notion write in this routine.
