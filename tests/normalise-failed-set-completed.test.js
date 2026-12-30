// Round 34 — normaliseHistoryEntry() gave a failed set `completed: true`.
//
// The default fill ran `if(s.completed == null && s.skipped === false) s.completed = true;`
// after defaulting skipped to false, so a failed set saved without an explicit
// `completed` flag (an edited backup, a hand-written export, an older row)
// came back as a performed set. That is the one flag every performed-set
// reader trusts.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseHistoryEntry, normaliseHistory } from '../src/lib/store.js';
import { guidedProgress } from '../src/lib/guidedMode.js';

const entry = (sets) => ({ id: 'h1', dateISO: '2026-01-05', blocks: [{ exerciseId: 'bench-press-dumbbell', sets }] });

describe('normalising a failed set does not mark it completed', () => {
  it('a set with failed:true and no completed flag stays not-completed', () => {
    const out = normaliseHistoryEntry(entry([{ reps: '8', weightKg: '60', failed: true }]));
    const set = out.blocks[0].sets[0];
    assert.equal(set.failed, true);
    assert.equal(set.completed, false);
  });

  it('a set with neither flag still defaults to completed (legacy rows)', () => {
    const out = normaliseHistoryEntry(entry([{ reps: '8', weightKg: '20' }]));
    assert.equal(out.blocks[0].sets[0].completed, true);
  });

  it('a skipped set stays skipped and not-completed', () => {
    const out = normaliseHistoryEntry(entry([{ reps: '8', weightKg: '20', skipped: true }]));
    assert.equal(out.blocks[0].sets[0].skipped, true);
    assert.equal(out.blocks[0].sets[0].completed, false);
  });

  it('an explicit completed:true on a failed set is kept as given', () => {
    const out = normaliseHistoryEntry(entry([{ reps: '8', weightKg: '60', failed: true, completed: true }]));
    assert.equal(out.blocks[0].sets[0].completed, true);
  });

  it('guidedProgress counts a normalised failed set as failed, not completed', () => {
    const history = normaliseHistory([entry([{ reps: '8', weightKg: '60', failed: true }])]);
    const p = guidedProgress(history[0].blocks);
    assert.equal(p.completed, 0);
    assert.equal(p.failed, 1);
  });
});
