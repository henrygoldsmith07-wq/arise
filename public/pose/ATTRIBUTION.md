# Pose model attribution

These files are vendored so Camera Coach can run pose detection on-device and
offline from the app's own origin. They are served as static assets and only
fetched when the user turns the camera on.

| File | Source | License |
|---|---|---|
| `vision_bundle.mjs`, `wasm/vision_wasm_internal.{js,wasm}`, `wasm/vision_wasm_nosimd_internal.{js,wasm}` | `@mediapipe/tasks-vision` 0.10.21 (MediaPipe, Google LLC) — https://mediapipe.dev | Apache-2.0 (see `LICENSE`) |
| `pose_landmarker_lite.task` | MediaPipe Pose Landmarker lite float16 v1 — `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task` | Apache-2.0 (MediaPipe Models) |

Model SHA-256:
`59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`
