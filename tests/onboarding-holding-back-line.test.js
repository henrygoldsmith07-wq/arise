// Round 36 — the onboarding "what's holding you back?" answer was collected
// and saved but never read back on any screen. holdingBackLine() turns it
// into one quiet line for Today: the answer they gave, and the payoff it buys.
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { HOLDING_BACK, holdingBackLine } from '../src/lib/onboardingHoldingBack.js';

describe('holdingBackLine', () => {
  it('returns null for an unanswered or unknown answer', () => {
    assert.equal(holdingBackLine(null), null);
    assert.equal(holdingBackLine(undefined), null);
    assert.equal(holdingBackLine(''), null);
    assert.equal(holdingBackLine('not-a-real-id'), null);
  });

  it('quotes the answer and names its payoff for every known answer', () => {
    for (const o of HOLDING_BACK) {
      const line = holdingBackLine(o.id);
      assert.ok(line, `no line for ${o.id}`);
      assert.ok(line.includes(o.label), `line for ${o.id} omits the answer label`);
      assert.ok(line.toLowerCase().includes(o.title.slice(0, 12).toLowerCase()), `line for ${o.id} omits its payoff`);
      assert.ok(!line.includes('\n'), `line for ${o.id} must stay one line`);
    }
  });

  it('starts with "You said" and never double-punctuates', () => {
    const line = holdingBackLine('no-time');
    assert.match(line, /^You said /);
    assert.ok(line.endsWith('.'));
    assert.ok(!line.includes('..'));
  });
});

describe('Today renders the answer back', () => {
  const src = readFileSync(new URL('../src/components/TodayView.jsx', import.meta.url), 'utf8');

  it('imports the helper and derives the line from the stored onboarding answer', () => {
    assert.match(src, /import \{ holdingBackLine \} from '\.\.\/lib\/onboardingHoldingBack\.js'/);
    assert.match(src, /holdingBackLine\(ob\?\.holdingBack\)/);
  });

  it('shows the line only when there is one', () => {
    assert.match(src, /payoffLine && <p [^>]*data-testid="today-payoff"/);
  });
});
