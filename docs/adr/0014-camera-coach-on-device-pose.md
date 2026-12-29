# ADR 0014 — Camera Coach: on-device pose tracking for automatic rep counting

Date: 2026-12-29 · Status: accepted

## Context

Arise logs sets by hand: pick a lift, type reps and load, tap save. The
headline gap against camera-first training apps is that the user has to tap
more than they lift. Auto rep counting needs a pose model, a camera, and a
reliable way to turn noisy joint angles into reps without breaking Arise's
local-first, offline, no-third-party guarantees.

## Decision

1. **On-device pose model, self-hosted.** MediaPipe Pose Landmarker (lite,
   Apache-2.0) runs in WebAssembly from static files shipped with the app
   under `public/pose/` (`vision_bundle.mjs`, SIMD + non-SIMD WASM runtimes,
   `pose_landmarker_lite.task`, LICENSE + ATTRIBUTION). The assets load on
   first use, are cached by the service worker, and are fetched from the
   app's own origin only. No frame is recorded or uploaded; only joint angles
   leave the local model.
2. **CSP stays an allowlist.** `script-src` becomes
   `'self' 'wasm-unsafe-eval'` so the same-origin WASM runtime can
   instantiate. `'wasm-unsafe-eval'` does not enable `eval()` or remote
   scripts, and `connect-src` is unchanged. `scripts/gen-csp.cjs` remains the
   single source of truth for both `index.html` and `vercel.json`.
3. **Pure engine, browser adapter at the edge.** `poseMetrics.js` (landmark
   geometry) and `repCounter.js` (median/EMA smoothing, hysteresis, set
   detection, form rules) are pure and unit-tested with synthetic angle
   sequences. `poseDetector.js` is the only browser adapter (dynamic import,
   camera stream, model lifecycle). `cameraLog.js` converts sets into the
   normal Arise session payload so history, analytics, PRs and backups treat
   camera workouts like any other logged session.
4. **Permission first, manual always.** The camera is requested only after
   the user taps *Turn on camera*; the permission card states the on-device
   guarantee before any prompt. Denied, missing or unsupported camera and
   model-load failure all fall back to manual counting with the same
   Log reps / Log set flow. The coach is a lazy route opened from Today (and
   `?coach=camera`), so boot and tab routing are unchanged.
5. **Muscle figure without a 3D library.** `MuscleBody.jsx` renders front and
   back anatomical silhouettes in a CSS 3D flip card, lighting the exercise's
   primary and secondary muscles in the ascent amber. The sibling TalktoFit
   3D exercise library integration (OPEN-218) can replace the figure later
   against the same primary/secondary/view contract.

## Consequences

- The public tree grows by about 25 MB of static pose assets (the model is
  5.8 MB; only the SIMD or non-SIMD runtime is fetched at runtime, ~9.6 MB,
  and only when the camera is enabled). First use needs a connection; after
  that the service worker serves them offline.
- `tests/security-csp.test.js` and `tests/camera-assets.test.js` pin the CSP
  entry, the presence of the self-hosted assets and the absence of any remote
  URL or recording API in the coach modules.
- `scripts/bundle-budget.cjs` total JS budget is re-baselined for the lazy
  Camera Coach chunk; boot and largest-lazy budgets are unchanged.
- AI calorie tracker, running tracker and daily progress photos from the
  reference app are deliberately out of scope for this build.
