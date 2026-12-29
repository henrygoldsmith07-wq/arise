# Third-party notices

Arise's own code is MIT (see [`LICENSE`](LICENSE)). The app also uses or ships
the following third-party work, with thanks.

## TalktoFit 3D Exercises — 3D exercise demos

- **Project:** [TalktoFit 3D Exercises](https://github.com/cihataykas/talktofit-3d-exercises), release `v2.2.4` (commit `61230a8e997d0199d31db7978fc77ba22f13c1dd`)
- **What Arise uses:** the web player is vendored into [`src/lib/exercise3d/player/`](src/lib/exercise3d/player/) (with a provenance header and the one local change noted there: softened good/bad highlight colours). The exercise clips, rigs, skins, equipment models and catalog are **not committed** — they are streamed from the pinned release on `cdn.jsdelivr.net` when an exercise is opened, or fetched into the gitignored `public/exercise3d/data/` by `npm run exercise3d:fetch` (see [`docs/EXERCISE_3D.md`](docs/EXERCISE_3D.md)).
- **Licence:** MIT

```
MIT License

Copyright (c) 2026 Mustafa Cihat Aykaş

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The TalktoFit name and logo are not licensed for reuse; Arise only credits the
project and does not use its name or logo as Arise branding.

## gym3d — gym equipment models inside the 3D data set

The `gym-*` equipment models referenced by TalktoFit clips come from
[gym3d](https://github.com/devteamdrew/gym3d). Their licence file ships next to
them (`data/equipment/gym3d-LICENSE.txt`, fetched into `public/exercise3d/data/`
by `npm run exercise3d:fetch`).

```
MIT License

Copyright (c) 2026 devteamdrew

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## three.js — 3D rendering

- **Project:** [three.js](https://threejs.org) `0.188.0`, a production dependency (`package.json`), loaded lazily only when a 3D exercise demo opens.
- **Licence:** MIT — Copyright © 2010-2026 three.js authors. Full text: [`node_modules/three/LICENSE`](https://github.com/mrdoob/three.js/blob/dev/LICENSE).

## Exercise illustrations — workout-guide

Exercise illustrations are loaded from `bryllim.github.io/workout-guide/frames`
(CC BY-SA 4.0, attributed per illustration in the app's illustration registry)
and the `@bryllim/workout-guide` package is a declared dev dependency used by
`scripts/generate-exercise-images.mjs`.

## Reference only — not shipped

Some product ideas (click-a-muscle navigation, warm-up / exercises / stretch
tabs, dumbbell starter weights, a weekly plan view) were inspired by
[free-trainer](https://github.com/genneel/free-trainer). That project declares
no licence, so **no code, data, images or text from it is copied or shipped**;
the Arise implementation in `src/lib/exerciseDiscovery.js` and
`src/components/MuscleExplorer.jsx` is written from scratch on Arise's own
exercise library, schedule, programme generator and design tokens.
