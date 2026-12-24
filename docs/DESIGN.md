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
| `--line` | `#ddd2bd` | `#3d352c` | hairlines, borders |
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
  All brought to the 44px gate (`min-h-11`/`min-w-11`). Waivers: Progress weekly-volume chart bars (38px wide at
  390px, 29px at 320px — a dense data series; values carried by
  aria-labels and summary text),
  mid-sentence inline links (More "Appearance & accessibility", Train
  "Undo", the Terms/Privacy/Disclaimers sentence in More), bare
  checkboxes inside whole-label rows (the label is the target, per the
  `check-control` pattern), and landing footer prose links. Native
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

## UI unslop rules (2026-12-24)

Source: @gkurttech, "How to unslop your UI, part 1 — 10 things that make an
interface look AI-generated, and how to fix each one"
(https://x.com/gkurttech/status/2136014514784989589). Henry: "Do all of this."
Every Arise screen follows these ten rules; a round that touches UI checks
them before opening a PR.

1. **No colored left borders.** No coloured accent bar on the left of a card,
   list row, callout or alert. Use spacing, weight, a neutral border or a
   plain background.
2. **Delete extra text.** Cut every word that does not help the user act or
   understand: helper sentences that repeat the label, eyebrows, subtitles
   under headings, "please note", filler.
3. **Never nest modals.** A dialog opened from inside a dialog is a slop
   tell. Use one layer: inline expansion, a popover, a separate page or a
   sheet.
4. **Write plain copy.** Short, concrete, human words. No jargon, no
   marketing voice ("seamlessly", "effortlessly", "unlock", "supercharge"),
   no exclamation marks. Say what the thing does and what happens next.
5. **Critique it, then delete more.** After the first pass, review the screen
   like a picky designer and remove what does not earn its place.
6. **Badges are for exceptions.** Status pills, chips and badges only for the
   unusual state (deload, PR, customised). Normal states are plain text.
7. **No layout shift.** Reserve space for images, fonts, async data and
   banners (fixed aspect boxes, skeletons with the final size).
8. **Make the full row clickable.** A list row is one target — the whole row
   is the link or button with hover/focus state, not a small "View" button
   repeated on the right.
9. **Study real apps.** Copy the patterns of real, well-made products in the
   niche (Linear, Stripe, Notion, Vercel, Apple) — spacing, type scale,
   table density, empty states — instead of inventing a look.
10. **Use one skeleton.** One loading skeleton style across the app (same
    shape language, same shimmer or none, same radius), matching the real
    content's layout.

### Audit (2026-12-24) — violations found and fixed

| Rule | Where | Before | After |
| --- | --- | --- | --- |
| 1 | `ProgrammeEditor.jsx` superset partner row | `border-ink border-l-4` coloured left bar | neutral `border-ink` full border |
| 2 | `AppShell.jsx` header | "Training, levelled up." tagline on every screen | removed |
| 2 | `TrainView.jsx` heading | subtitle "Start with the programme picked for you — …" | removed |
| 2 | `MoreView.jsx` heading | subtitle "Everything else — settings grouped by …" | removed |
| 2 | `MoreView.jsx` Gym mode | helper paragraph repeating the toggles | removed |
| 2 | `ProgressView.jsx` heading | "Derived from logged history, not from what you planned to do." | removed (training-age line stays) |
| 2, 4 | `EvidenceDashboard.jsx` gated copy | "Metrics unlock at 3 resolved decisions — … don't trust it yet" | "Metrics appear after 3 resolved decisions. Each proportion shows its 95% confidence interval." |
| 4 | `MoreView.jsx` encrypted import prompt | "Unlock backup" / "sealed with a passphrase" | "Decrypt backup" / "encrypted with a passphrase" |
| 6 | `TodayView.jsx` week phase | build week rendered as a pill like deload/recovery | build week plain text; deload/recovery keep the highlight |
| 6 | `TrainView.jsx` current programme | completion % in a pill | plain tabular text |
| 6 | `ExerciseBrowser.jsx` rows | every tag as a pill | plain "compound · push" text |
| 3 | `SessionRunner.jsx` → `ExerciseHistorySheet` | modal sheet opened inside the session dialog | inline panel inside the block (`inline` prop) |
| 3 | `SessionRunner.jsx`, `GuidedRunner.jsx` discard confirmation | `WorkoutDiscardDialog` (`alertdialog`) opened inside the session dialog | inline `RunnerConfirmBar` in the runner footer |
| 3 | `GuidedRunner.jsx` save-unfinished confirmation | `ConfirmDialog` "Save with unfinished sets?" opened inside the guided dialog | inline `RunnerConfirmBar` in the runner footer |
| 10 | `MoreView.jsx` sync settings fallback | text "Loading sync settings…" | same `animate-pulse` skeleton blocks as `TabFallback` |

Checked and already compliant: no nested modals in page-level sheets
(`HevyExportSheet`, `NotesHistorySheet`, `QuickWorkoutSheet`,
`HistoryEditSheet`, `RecordsWall` open from tabs, not from dialogs);
`ExerciseIllustration` sets width/height (no layout shift); fonts are system
fonts (no webfont swap); `ToggleRow` and `ExerciseBrowser` rows are full-row
labels/buttons; `TabFallback` is the single tab skeleton; no exclamation
marks or marketing verbs in UI copy.

Rule 3 follow-up (2026-12-24, Round 11): the runner's discard and
save-unfinished confirmations (`WorkoutDiscardDialog` in `SessionRunner.jsx`
and `GuidedRunner.jsx`, `ConfirmDialog` "Save with unfinished sets?" in
`GuidedRunner.jsx`) were the last nested modals. They are now one inline
`RunnerConfirmBar` (`role="group"`) in the runner footer: the safe action
gets focus on open, Escape cancels the bar before the runner, and focus
returns to the opener or the footer control that replaced it. No modal is
opened from inside another modal anywhere in the app.
