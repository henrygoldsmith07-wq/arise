// Design invariants for states the demo data cannot reach in a browser
// (2026-12-13 deep pass, same source-assert pattern as more-surface.test.js):
//   * the assisted-load and ROM inputs in the session runner measured
//     ~26px tall by construction (text-xs + py-1) — no demo block is
//     assisted/unilateral, so no browser screen shows them;
//   * WhyExplainer's nested "Show the working" summary carried min-h-7,
//     which beat the global 44px details>summary rule by specificity
//     (utility classes win, per index.css) — its parent box only renders
//     for a programme built through full onboarding, not demo data.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = (...p) => join(process.cwd(), ...p);
const runner = readFileSync(root('src', 'components', 'SessionRunner.jsx'), 'utf8');
const why = readFileSync(root('src', 'components', 'WhyExplainer.jsx'), 'utf8');

describe('design invariants (2026-12-13)', () => {
  it('assisted and ROM runner inputs keep the 44px target height', () => {
    assert.ok(runner.includes('min-h-11 rounded-lg border border-line bg-surface2 px-2 py-1 text-xs w-20'),
      'assisted-load input lost its min-h-11');
    assert.ok(runner.includes('min-h-11 rounded-lg border border-line bg-surface2 px-2 py-1 text-xs w-24'),
      'ROM input lost its min-h-11');
  });

  it('why-explainer nested summary has no sub-44px height utility', () => {
    assert.ok(!why.includes('min-h-7'), 'Show the working summary must stay min-h-11');
  });
});
