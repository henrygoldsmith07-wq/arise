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
| `--ink-3` | `#746a5c` | `#a89a85` | smallest text (AA checked: 4.75:1 on light bg, 6.2:1+ dark) |
| `--ascent` (text/active) | `#92400e` | `#fbbf24` | the one accent: active states, progress text |
| `--ascent-fill` (graphic) | `#b45309` | `#f59e0b` | ascent rule fill (≥3:1 vs track) |
| `--ascent-soft` | `#f7ead2` | `#33260f` | tint behind ascent states |
| `--success` / `--review` / `--danger` | unchanged from Le Studio | unchanged | semantic state only (saved/PR, attention, destructive), always paired with words or glyphs, never brand decoration |

Contrast was computed for the new light/dark pairs on 2026-12-11 (ink-3 and
ascent text clear WCAG AA 4.5:1 on their grounds; white on `--accent` ink
buttons is unchanged). High-contrast mode overrides in `le-studio.css`
still win for ink/line.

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
beyond the ascent fill's existing width transition.

## Finish-rule counts (skill step 15) — breaks and waivers on record

- Text sizes per screen: unchanged app-wide (the app's dense data screens
  legitimately exceed the simple-page rule of three; recorded exception for
  an app, hierarchy carried by size/weight).
- Accent hues: one brand accent (amber ascent). Semantic success/review/
  danger remain as state colours with text/glyph partners — recorded
  waiver, same as the RIR effort scale in the set row, which encodes data
  (numerals carry the value; hue is redundant emphasis).
- Emojis in interface chrome: 0 in nav, theme toggle, session header and
  rest dock after this pass (inline SVG, one stroke family, `currentColor`).
  Emoji inside body copy (status lines deep in More/Progress) were left;
  they are content, not controls — revisit if they start acting as icons.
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
