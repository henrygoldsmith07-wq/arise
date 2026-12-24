// Regression cover for UI unslop rule 3 (never nest modals) in the session
// runners. Both runners are already full-screen dialogs (role="dialog",
// aria-modal="true"); the discard and save-unfinished confirmations used to
// open a second modal (WorkoutDiscardDialog / ConfirmDialog, role="alertdialog")
// on top of them. They now render one inline confirmation bar (role="group")
// in the runner footer, with the safe action focused and Escape cancelling.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = (...p) => join(process.cwd(), ...p);
const read = (...p) => readFileSync(root(...p), 'utf8');

const sessionRunner = read('src', 'components', 'SessionRunner.jsx');
const guidedRunner = read('src', 'components', 'GuidedRunner.jsx');
const barPath = root('src', 'components', 'RunnerConfirmBar.jsx');
const bar = existsSync(barPath) ? readFileSync(barPath, 'utf8') : '';

describe('runner confirmations stay inline (unslop rule 3)', () => {
  it('neither runner opens a second modal inside its own dialog', () => {
    for (const [name, source] of [['SessionRunner.jsx', sessionRunner], ['GuidedRunner.jsx', guidedRunner]]) {
      assert.ok(!source.includes('WorkoutDiscardDialog'), `${name} still imports WorkoutDiscardDialog`);
      assert.ok(!source.includes('ConfirmDialog'), `${name} still renders ConfirmDialog`);
      assert.ok(!source.includes('alertdialog'), `${name} must not render an alertdialog inside the runner`);
      const modals = source.match(/aria-modal="true"/g) || [];
      assert.equal(modals.length, 1, `${name} should have exactly one modal layer (the runner itself)`);
    }
    assert.ok(!existsSync(root('src', 'components', 'WorkoutDiscardDialog.jsx')), 'WorkoutDiscardDialog.jsx should be replaced by the inline bar');
  });

  it('both runners render the shared inline confirmation bar', () => {
    assert.ok(existsSync(barPath), 'RunnerConfirmBar.jsx exists');
    for (const [name, source] of [['SessionRunner.jsx', sessionRunner], ['GuidedRunner.jsx', guidedRunner]]) {
      assert.match(source, /import RunnerConfirmBar from '\.\/RunnerConfirmBar\.jsx';/, `${name} imports RunnerConfirmBar`);
      assert.ok(source.includes('<RunnerConfirmBar'), `${name} renders RunnerConfirmBar`);
    }
    assert.ok(sessionRunner.includes('title="Discard this workout?"'), 'standard runner keeps the discard confirmation');
    assert.ok(guidedRunner.includes('title="Discard this workout?"'), 'guided runner keeps the discard confirmation');
    assert.ok(guidedRunner.includes('title="Save with unfinished sets?"'), 'guided runner keeps the save-unfinished confirmation');
  });

  it('the inline bar is a non-modal group with the safe action focused', () => {
    assert.match(bar, /role="group"/, 'bar is a group, not a dialog');
    assert.ok(!bar.includes('aria-modal'), 'bar is not modal');
    assert.ok(!bar.includes('alertdialog'), 'bar is not a dialog');
    assert.ok(bar.includes('cancelRef.current'), 'bar focuses the safe action on open');
    assert.ok(bar.includes('fallbackFocusRef'), 'focus returns to the footer control when the opener unmounts');
    assert.ok(bar.includes('confirmedRef'), 'confirming skips the focus restore (the runner lifecycle owns it)');
  });
});
