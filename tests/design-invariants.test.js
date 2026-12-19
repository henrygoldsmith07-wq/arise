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
const setRow = readFileSync(root('src', 'components', 'session', 'SetRow.jsx'), 'utf8');
const theme = readFileSync(root('src', 'le-studio.css'), 'utf8');
const screenshots = readFileSync(root('scripts', 'screenshots.mjs'), 'utf8');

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

  it('unilateral side select keeps a 44px target and desktop track', () => {
    assert.ok(setRow.includes('min-w-11 h-14 rounded-lg border border-line bg-surface2 px-1 py-3 text-xs font-bold'),
      'Side set select lost its min-w-11');
    assert.ok(setRow.includes('64px_44px_auto_26px'),
      'Desktop side-select track must be 44px');
  });

  it('interactive control borders use the accessible control token', () => {
    assert.ok(theme.includes('--control-line: #8a7c66'));
    assert.ok(theme.includes('--control-line: #8f8270'));
    assert.ok(theme.includes('input.border-line, select.border-line, textarea.border-line'));
    assert.ok(theme.includes('border: 2px solid var(--control-line)'));
  });

  it('screenshot capture returns to Today before the scheduled shot', () => {
    const schedule = screenshots.indexOf('await scheduleProgram(page);');
    const today = screenshots.indexOf("await page.getByRole('button', { name: 'Today', exact: true }).click();", schedule);
    const shot = screenshots.indexOf("await shot(page, 'today-scheduled'", schedule);
    assert.ok(schedule >= 0 && today > schedule && shot > today,
      'today-scheduled must be captured on the Today tab');
  });
});
