import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recentNoteSnippets, appendSnippet, NOTE_PROMPTS } from '../src/lib/sessionNotes.js';

const h = (note) => ({ note });

describe('recentNoteSnippets', () => {
  it('returns the newest notes first, skipping empties', () => {
    const rows = [h('  '), h('keep knees out'), h(''), h('left shoulder fine today')];
    const out = recentNoteSnippets(rows);
    assert.deepEqual(out.map(s => s.text), ['left shoulder fine today', 'keep knees out']);
  });
  it('dedupes case-insensitively and caps at the limit', () => {
    const rows = [h('seat 4'), h('SEAT 4'), h('wrist wraps'), h('belt too loose')];
    const out = recentNoteSnippets(rows, 2);
    assert.deepEqual(out.map(s => s.text), ['belt too loose', 'wrist wraps']);
  });
  it('keeps the full long note visible in the wrapping label', () => {
    const long = 'Drop the pin one notch and slow the lower phase for two counts';
    const out = recentNoteSnippets([h(long)]);
    assert.equal(out[0].text, long);
    assert.equal(out[0].label, long);
  });
  it('is safe with non-array and missing fields', () => {
    assert.deepEqual(recentNoteSnippets(undefined), []);
    assert.deepEqual(recentNoteSnippets([{}, { note: 5 }]), []);
  });
  it('ignores structured note tags, they are not free text', () => {
    assert.ok(NOTE_PROMPTS.every(p => typeof p.id === 'string'));
    assert.deepEqual(recentNoteSnippets([{ noteTags: ['felt-strong'] }]), []);
  });
});

describe('appendSnippet', () => {
  it('fills an empty note and appends to a written one', () => {
    assert.equal(appendSnippet('', 'seat 4'), 'seat 4');
    assert.equal(appendSnippet('  ', 'seat 4'), 'seat 4');
    assert.equal(appendSnippet('felt heavy today', 'seat 4'), 'felt heavy today. seat 4');
  });
  it('does not duplicate terminal punctuation', () => {
    assert.equal(appendSnippet('Felt heavy.', 'Poor sleep'), 'Felt heavy. Poor sleep');
    assert.equal(appendSnippet('Felt heavy!', 'Poor sleep'), 'Felt heavy! Poor sleep');
    assert.equal(appendSnippet('Felt heavy?', 'Poor sleep'), 'Felt heavy? Poor sleep');
  });
  it('never appends an empty snippet and tolerates bad types', () => {
    assert.equal(appendSnippet('note', '   '), 'note');
    assert.equal(appendSnippet(null, 'seat 4'), 'seat 4');
    assert.equal(appendSnippet(undefined, '   '), '');
  });
});
