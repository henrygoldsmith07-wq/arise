# 3D exercise demos

Exercise detail cards in **Exercises** can play a 3D form demo: the body animates the movement, the working muscles light up with their share of the work, and common mistakes can be compared against the correct form with the camera moved to the spot. It uses the MIT-licensed [TalktoFit 3D Exercises](https://github.com/cihataykas/talktofit-3d-exercises) player and data set (`v2.2.4`, pinned), vendored and wired into Arise; full notices are in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

## What the user sees

Open any exercise with a 3D demo (Exercises → tap a card). Between the header and "How to perform it" sits the **3D form demo** panel:

- **Play / Pause** and **0.5× / 1×** speed (slow-mo for the eccentric or a tricky transition).
- **Frame scrubber** (pauses while dragging) and a frame counter.
- **Male / Female** body model (remembered per device).
- **Working muscles** chips with each muscle's share of the work; tap a chip — or tap the body itself — to isolate that muscle, tap again for all.
- **Form check** chips: each common mistake plays the wrong form, highlights the spot and moves the camera to it; **Correct form** shows the same moment done right; **Show whole body** clears it.
- Drag to rotate, scroll or pinch to zoom. With `prefers-reduced-motion: reduce` the demo opens paused.

Exercises without a mapped clip simply show no 3D panel — the rest of the card is unchanged.

## Where the data comes from

The full TalktoFit data set is ~300 MB (682 clips, rigs, skins, equipment), so **none of it is committed**:

| Mode | When | Data base |
|---|---|---|
| Remote (default) | `public/exercise3d/data/catalog.json` is absent | `https://cdn.jsdelivr.net/gh/cihataykas/talktofit-3d-exercises@v2.2.4/data` — pinned release tag, public static files, cached by the service worker after first use |
| Local subset | after `npm run exercise3d:fetch` | `./exercise3d/data` — same origin, works offline, self-hosted |
| Override | `VITE_ARISE_3D_DATA=https://mirror.example/data npm run build` | any mirror of the same layout |

`src/lib/exercise3d/config.js` holds the tag/commit/URLs; `vite.config.js` resolves the base at build time and injects it as `__ARISE_3D_DATA__`. `src/lib/exercise3d/catalog.js` maps Arise exercise ids to TalktoFit clip ids (`map.json`) and fetches the catalog once per page load for muscle names/shares and mistake labels.

### Fetching a local subset

```bash
npm run exercise3d:fetch                                     # all 248 mapped exercises (≈ 430 clips + shared rigs)
npm run exercise3d:fetch -- --exercises push-up,bench-press-dumbbell
npm run exercise3d:fetch -- --force                          # re-download
npm run exercise3d:fetch -- --base https://mirror.example/data --out public/exercise3d/data
```

The script downloads the clips for the chosen exercises, reads each TTF1 clip header to find the rig and equipment models it references, downloads those plus the two skin textures, the catalog and the two licence files, and writes `manifest.json`. It skips files already present (so re-runs are incremental), prints a summary and exits non-zero if anything failed. Output goes to `public/exercise3d/data/`, which is gitignored.

## Coverage

`src/lib/exercise3d/map.json` maps **248 of the 324** Arise exercises to **215 distinct TalktoFit clips** (each clip has a male and a female version). 65 of the 68 exercises used by built-in programmes have a demo; the three without are `brisk-walk`, `run-easy` and `cable-leg-curl`, which have no TalktoFit clip. `tests/exercise-3d.test.js` checks every key is a real Arise exercise id, the format of every value, programme coverage ≥ 90 %, the pinned source and the licence notices.

## Security, privacy and offline behaviour

- **CSP** (`scripts/gen-csp.cjs`): `https://cdn.jsdelivr.net` is added to `connect-src` and `img-src` (the skins are images). Nothing else is widened. `tests/security-csp.test.js` pins the exact external list.
- **Service worker** (`public/sw.js`): requests to `cdn.jsdelivr.net/gh/cihataykas/talktofit-3d-exercises@…` use cache-first with background refresh in their own `arise-3d-v1` cache, so an exercise you opened once keeps working offline. A new pinned tag is a new URL and never serves stale data.
- **Network boundary** (`docs/NETWORK_BOUNDARY.md`, `docs/PRIVACY.md`): the only request is for public static files, only when a mapped exercise is opened, with no cookies or user data. `npm run exercise3d:fetch` removes the third-party request entirely.
- **Bundle**: three.js and the player are imported only by `Exercise3D.jsx`, which `ExerciseBrowser` lazy-loads — boot stays untouched. `scripts/bundle-budget.cjs` records the conscious re-baseline for the 3D chunk.

## Files

| Path | Role |
|---|---|
| `src/lib/exercise3d/config.js` | pinned tag, commit, remote/local base, `DATA_BASE` |
| `src/lib/exercise3d/map.json` | Arise exercise id → TalktoFit clip id (248 entries) |
| `src/lib/exercise3d/catalog.js` | map lookups + catalog fetch + `threeDMeta(exerciseId)` |
| `src/lib/exercise3d/player/*.ts` | vendored TalktoFit player (MIT, provenance header in each file) |
| `src/components/Exercise3D.jsx` | the panel: player lifecycle, controls, muscle/mistake state |
| `scripts/exercise3d-fetch.mjs` | subset downloader + `manifest.json` writer |
| `tests/exercise-3d.test.js` | map, config, licence and clip-header tests |
| `THIRD_PARTY_NOTICES.md` | TalktoFit, gym3d and three.js licence texts |

## Credits

- 3D player and data: **TalktoFit 3D Exercises** © 2026 Mustafa Cihat Aykaş, MIT.
- Gym equipment models (`gym-*`): **gym3d** © 2026 devteamdrew, MIT.
- Renderer: **three.js** © 2010-2026 three.js authors, MIT.

Arise does not use the TalktoFit name or logo as its own branding; the in-app credit links to the upstream project.
