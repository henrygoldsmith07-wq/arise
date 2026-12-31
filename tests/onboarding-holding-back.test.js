// Round 33 — the "what's holding you back?" onboarding question (Bevel
// playbook, Henry 29 Dec): every answer maps to a real feature and shows a
// payoff card (big numeral + one sentence). The question is inline on the goal
// step so the wizard keeps its step count and every e2e flow still walks it.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOLDING_BACK, holdingBackOption, holdingBackPayoff, sanitiseHoldingBack } from '../src/lib/onboardingHoldingBack.js';
import { sanitizeDraft, draftDiffers } from '../src/lib/onboardingDraft.js';

const onboarding = readFileSync(join(process.cwd(), 'src', 'components', 'Onboarding.jsx'), 'utf8');

describe('what’s holding you back? — the question and its payoffs', () => {
  it('offers five distinct answers, each pointing at a feature', () => {
    assert.ok(HOLDING_BACK.length >= 5, 'at least five answers');
    const ids = HOLDING_BACK.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
    for (const o of HOLDING_BACK) {
      assert.ok(o.label && o.label.length > 10, o.id + ' has a real label');
      assert.ok(o.stat && o.stat.length >= 1, o.id + ' has a big numeral');
      assert.ok(o.unit && o.unit.length >= 3, o.id + ' has a unit');
      assert.ok(['Today', 'Progress', 'Exercises', 'Session'].includes(o.where), o.id + ' names a real screen: ' + o.where);
      assert.ok(o.title && o.title.length > 10, o.id + ' has a payoff title');
      assert.ok(o.body && o.body.length > 20, o.id + ' has a payoff sentence');
      assert.ok(!/\bnext\b/i.test(o.label), o.id + ' label must not contain "next" — Playwright getByRole matches substrings');
    }
  });

  it('returns the payoff card for a chosen answer and null for anything else', () => {
    for (const o of HOLDING_BACK) {
      const p = holdingBackPayoff(o.id);
      assert.ok(p, o.id + ' has a payoff');
      assert.equal(p.stat, o.stat);
      assert.equal(p.where, o.where);
      assert.equal(p.title, o.title);
    }
    assert.equal(holdingBackPayoff('not-a-real-answer'), null);
    assert.equal(holdingBackPayoff(null), null);
  });

  it('never echoes an unknown answer id back into the stored onboarding', () => {
    assert.equal(sanitiseHoldingBack('no-plan'), 'no-plan');
    assert.equal(sanitiseHoldingBack('<script>'), null);
    assert.equal(sanitiseHoldingBack(undefined), null);
    assert.equal(holdingBackOption('stall').where, 'Progress');
  });
});

describe('the onboarding draft keeps the answer', () => {
  it('sanitizeDraft keeps a known answer string and draftDiffers notices a changed one', () => {
    const draft = sanitizeDraft({ goal: 'muscle', holdingBack: 'no-time' });
    assert.equal(draft.holdingBack, 'no-time');
    assert.equal(draftDiffers(draft, { goal: 'muscle', holdingBack: null }), true);
    assert.equal(draftDiffers({ goal: 'muscle', holdingBack: 'no-time' }, { goal: 'muscle', holdingBack: 'no-time' }), false);
  });
});

describe('the question lives on the goal step and the payload carries the answer', () => {
  it('renders the question inline with the shared payoff card', () => {
    assert.match(onboarding, /aria-label="What’s holding you back\?"/);
    assert.match(onboarding, /data-testid="holding-back-payoff"/);
    assert.match(onboarding, /\{HOLDING_BACK\.map\(/);
    assert.match(onboarding, /holdingBackPayoff\(holdingBack\)/);
  });

  it('stores the chosen answer in the onboarding payload', () => {
    assert.match(onboarding, /holdingBack: sanitiseHoldingBack\(holdingBack\) \|\| null,/);
  });

  it('does not add a wizard step (the step count stays the same)', () => {
    const steps = onboarding.match(/^      title: |^      title: '/gm) || [];
    assert.equal(steps.length, 5, `expected the original 5 steps, found ${steps.length}`);
    assert.ok(!/step===3 && !equipment\.length/.test(onboarding), 'kit-step guard still points at step 2');
  });
});
