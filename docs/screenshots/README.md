# Screenshot gallery

Captured from the real production app by `npm run screenshots` (Playwright drives
onboarding, clears the auto-started plan, restarts it and logs a session; the data
is the synthetic fixture the script creates). Identical PNG buffers are written to
`docs/screenshots/` and `public/screenshots/` only after every frame passes.
Visible alerts and duplicate frames fail the capture before either gallery is written.
Re-run after meaningful UI changes.

## Today — no program scheduled

![Today — no program scheduled](./today.png)

## Train — programs and templates

![Train — programs and templates](./train.png)

## Exercises — library and filters

![Exercises — library and filters](./exercises.png)

## Today with the scheduled session

![Today with the scheduled session](./today-scheduled.png)

## Session runner — logging a set

![Session runner — logging a set](./session-runner.png)

## Progress — volume, streaks, PRs

![Progress — volume, streaks, PRs](./progress.png)

## Theme — dark mode

![Theme — dark mode](./theme-dark.png)
