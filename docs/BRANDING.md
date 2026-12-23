# Branding, trademark, and naming audit

Original audit: 2026-09-06. Appendix E handover update: 2026-12-18.
Scope: name, master mark, icons, splashes, public copy, metadata, screenshots,
fonts, licences, and release limits.

## Name: "Arise"

**Risk level: moderate, documented and not legally cleared.**

- “Arise” is a common English verb and a weak standalone mark.
- A same-class collision exists with “Arise: Level Up In Real Life”, a mobile
  health and fitness app. “Training log and coach” is used as the product name
  to reduce that similarity.
- “ARISE Gym & Fitness” uses the word in a related brick-and-mortar class.
- No professional trademark clearance has been run. Before a company, store
  listing, or formal launch, the owner should obtain class 9/44 advice and
  consider a distinctive secondary mark. This document is not legal advice.

## Brand sentence, signature, and review limits

**Brand sentence:** Arise feels like a coach's dawn training ledger because
every set, session and week is ruled in as a line under a rising amber horizon.
The thing a person can describe is the ascent driven by real logged work.

**Signature move:** a horizon track and amber ascent whose filled fraction comes
from actual programme sessions, completed sets, or level progress. Landing
decoration carries no numeric claim. Reduced motion removes smooth scrolling
and holds illustration frame 1; the static HTML and text equivalents preserve
the meaning without animation or script.

**Blind test: not run.** No proven isolated, zero-context reviewer saw shuffled
brand candidates. Author visual review is not a blind verdict. A second helper
wave or fresh reviewer requires fresh owner approval.

**Rejected directions filed:**

- Pure type-led editorial: attractive but not specific to training.
- Dark gym board: the dark-developer-tool default and a bright-gym contrast risk.
- Dawn illustration hero: decoration without session data and slower logging.
- Card-kit recolour: still a generic card grid.
- Type-only minimal: nothing training-specific survives a competitor swap.

## Master assets and reproducibility

| Asset | Real path | Source and check |
|---|---|---|
| Scalable master | `public/logo.svg` | Only master; do not redraw per size |
| Any/maskable icons | `public/icon-192.png`, `public/icon-512.png` | Rendered from the master at 192 and 512 px |
| Apple icon | `public/apple-touch-icon.png` | Rendered from the master at 180 px |
| Eight iOS splashes | `public/splash-dark-*.png`, `public/splash-light-*.png` | 1170×2532, 1179×2556, 1284×2778, 1290×2796 |
| Generator | `scripts/generate-brand-assets.mjs` | Existing Playwright, no new dependency or network |
| Reproducibility gate | `npm run brand:check` | Fresh byte comparison, dimensions, opacity, nonblank pixels and maskable safe zone |
| One-page use sheet | `docs/brand-use-sheet.html` | Same master in every do/don't example |

`npm run brand:generate` writes all 11 PNGs only after every render passes
inspection. `--check` never writes. On 2026-12-18 all 11 were byte-reproducible,
opaque and nonblank. The icon mark had zero visible pixels outside the maskable
safe zone. The old blank splashes were replaced, not merely re-labelled.

On 2026-12-19, Linux CI exposed different splash bytes from Windows because
the first generator used OS text rendering. Splash wording now uses original
vector stroke glyphs in `scripts/generate-brand-assets.mjs`; the icons are
unchanged and no font file is loaded for generated artwork. All eight sizes
were inspected at full size and in a contact sheet. The byte gate remains
required on every platform; the cross-platform CI result is recorded with the
pull request rather than claimed here before it passes.

**Clear space:** keep empty space equal to 25% of the mark width on every side.
**Minimum digital size:** 32 px for the full mark, adopted after contact-sheet
review at actual 32, 48 and 64 px. **Print minimum:** not set and unchecked.
The full tagline lockup is not used below 32 px.

## Colour tokens and measured contrast

Ratios below are calculated from the hex values using WCAG relative luminance.
They are not physical-display measurements.

| Token pair | Ratio | Use boundary |
|---|---:|---|
| Light ink `#211a13` on `#f7f2e7` | 15.39:1 | Body text |
| Light muted `#51473a` on `#f7f2e7` | 8.13:1 | Secondary text |
| Light accent `#b45309` on `#f7f2e7` | 4.4978:1 | Large/bold or graphical accents only; not small normal text |
| Dark ink `#f5eee3` on `#141210` | 16.21:1 | Body text |
| Dark muted `#c9bda9` on `#141210` | 10.09:1 | Secondary text |
| Dark accent `#fbbf24` on `#141210` | 11.19:1 | Active and progress accents |
| Logo amber `#f59e0b` on `#171513` | 8.48:1 | Master mark |
| Logo light amber `#ffd166` on `#171513` | 12.63:1 | Master gradient |
| Logo cream `#fff0c9` on `#171513` | 16.10:1 | Horizon bar |

The light accent rounds to 4.50 but is fractionally below the 4.5:1 normal-text
threshold. Do not round that fact into a small-text pass.

Expanded 128 px illustration pixels were also measured in
`e2e/illustration-contrast.spec.js` on 2026-12-18:

| Browser project | Dark | Light |
|---|---:|---:|
| Desktop Chromium | 4.89:1 | 3.84:1 |
| Mobile Chromium emulation | 14.94:1 | 17.08:1 |

Before the light-theme background fix, desktop light measured 1.15:1 while the
dark control measured 4.89:1. These values cover the tested push-up frame and
pixel method, not every illustration, browser, or physical display.

## Fonts and licence status

- Display stack: Charter, Bitstream Charter, Iowan Old Style, Georgia, serif.
- Interface stack: `ui-sans-serif`, `system-ui`, `-apple-system`, Segoe UI,
  Roboto, sans-serif.
- No font files are bundled, downloaded, or redistributed by this repo.
  Application and landing font rendering depends on fonts already present
  under the user's OS/browser licences. No blanket open-licence claim is made
  for those system fonts. Generated icon and splash artwork does not use OS
  fonts: splash lettering is original vector strokes in the generator.
- Application code is MIT. Exercise illustration frames are by **Bryl Lim**,
  derived from **Everkinetic**, under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See the
  [upstream attribution](https://github.com/bryllim/workout-guide/blob/main/packages/workout-guide/ATTRIBUTION.md)
  and [Everkinetic source](https://github.com/everkinetic/data).
- The package identifies 76 Everkinetic-source exercises; 74 are shipped in the
  current runtime mappings. Arise's changes are frame selection/timing, a
  reduced-motion frame-1 hold, and a light-theme artwork filter with a
  transparent element background. No creator endorsement is implied.

## Current public metadata and store draft

Current app title: **Arise — Training log and coach**.
Current app description (144 characters):
“A training log with scheduled programs and honest progression math.
Offline-first; data stays in this browser unless you export, sync or opt in.”

Current landing description (130 characters):
“Offline-first training log with explainable progression. No account; data
stays in this browser unless you export, sync or opt in.”

`public/manifest.webmanifest` carries the same product name and bounded local-
first description. No `og:image`, `og:url`, canonical URL, sitemap, or schema is
invented without a verified absolute deployment URL and real profile facts.

**Store draft only, not submitted or approved:**

> **Arise — Training log and coach**
> Log lifts, follow a scheduled programme, and see the reason behind each
> suggestion. Training data stays in this browser unless you export, sync or
> opt into an integration. Offline logging works after the app shell is cached.
> Export a versioned backup at any time.
>
> For healthy adults; not medical advice. Real-device and store review remain
> required before publication.

Short description (73 characters):
`Training log with honest progression math. Local-first; exports optional.`

## Screenshot and capture handover

`npm run screenshots` runs the real production build on an isolated preview,
clears and restarts the auto-started programme, logs a session, and captures
seven distinct 390×844 CSS-pixel frames. It uses stable accessible field labels,
dismisses consent and successful toasts, resets window and dialog-descendant
scroll, rejects visible alerts, unloaded viewport images and duplicate frames,
then writes the same buffers atomically to:

- `docs/screenshots/`
- `public/screenshots/`

The fixture is synthetic. Both landing figures carry visible **Synthetic app
data** captions and the gallery README states the fixture. The final frames were
visually inspected at 390 px; the scheduled frame no longer contains the install
card, consent, save toast, mid-scroll runner, or low-contrast inverted chip.
No physical-device or store-console screenshot review is claimed.

## Use rules

Open [`docs/brand-use-sheet.html`](./brand-use-sheet.html) for the visual sheet.
Use the master on plain backgrounds in token colours. Do not stretch, recolour,
add shadows or gradients, or place it on a busy background without a contrast
check. The sheet was rendered at 1440 and 390 px with JavaScript disabled; all
nine images loaded and neither width overflowed.

## Residual risks and approvals

1. The name collision and trademark class clearance remain owner decisions.
2. Blind brand review, print minimums, physical displays, real screen readers,
   Firefox/WebKit, and store-console review are unchecked.
3. Community translations need the same terminology and claims sweep before release.
4. Commit, push, PR, merge, deploy, store submission, publication, and sending
   all remain unapproved. This handover grants none of them.
