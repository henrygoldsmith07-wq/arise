// Round 35 — guidedProgress() checked `skipped` before `failed`, so a set
// carrying both flags (an older row, a failed set also marked skipped) was
// counted as skipped instead of failed. Failed is the stronger signal.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { guidedProgress } from '../src/lib/guidedMode.js';

describe('guidedProgress: failed takes precedence over skipped', () => {
  it('a set flagged both failed and skipped counts as failed', () => {
    const blocks = [{ sets: [{ completed: false, failed: true, skipped: true }, { completed: true }] }];
    const p = guidedProgress(blocks);
    assert.equal(p.total, 2);
    assert.equal(p.completed, 1);
    assert.equal(p.failed, 1);
    assert.equal(p.skipped, 0);
    assert.equal(p.pending, 0);
  });

  it('a skipped-only set still counts as skipped', () => {
    const p = guidedProgress([{ sets: [{ completed: false, failed: false, skipped: true }] }]);
    assert.equal(p.skipped, 1);
    assert.equal(p.failed, 0);
  });

  it('a completed set still wins over the other flags', () => {
    const p = guidedProgress([{ sets: [{ completed: true, failed: true, skipped: false }] }]);
    assert.equal(p.completed, 1);
    assert.equal(p.failed, 0);
  });
});
