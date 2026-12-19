import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GLOSSARY, glossaryEntry } from '../src/lib/glossary.js';
describe('glossary', () => {
  it('finds terms case-insensitively', () => {
    assert.equal(glossaryEntry('rir').title, GLOSSARY.RIR.title);
    assert.equal(glossaryEntry('E1RM').title, GLOSSARY.e1RM.title);
  });
  it('returns null for unknown terms', () => assert.equal(glossaryEntry('nope'), null));
  it('every entry explains itself in plain words', () => {
    for(const e of Object.values(GLOSSARY)){ assert.ok(e.title && e.body.length > 30); }
  });
  it('no entry gives nutrition advice', () => {
    for(const e of Object.values(GLOSSARY)) assert.doesNotMatch(e.body, /calorie|protein|diet/i);
  });
});
import { jargonIn } from '../src/lib/glossary.js';
describe('jargonIn', () => {
  it('finds whole-word terms only', () => {
    assert.deepEqual(jargonIn('Hold steady or deload if RPE was high'), ['RPE','deload']);
    assert.deepEqual(jargonIn('Your PRs and RIRs'), []);
  });
  it('has deload and PR entries', () => {
    assert.ok(glossaryEntry('deload')); assert.ok(glossaryEntry('pr'));
  });
});
import { PROGRESSION_LABEL, progressionLabel } from '../src/lib/glossary.js';
import { readFileSync } from 'node:fs';
describe('progressionLabel', () => {
  it('every progression slug shipped in programmes.js has a plain label', () => {
    const src = readFileSync(new URL('../src/lib/data/programs.js', import.meta.url), 'utf8');
    const slugs = [...new Set([...src.matchAll(/progression:\s*'([^']+)'/g)].map(m => m[1]))];
    assert.ok(slugs.length > 0, 'expected progression slugs in programmes data');
    for (const slug of slugs) assert.ok(PROGRESSION_LABEL[slug], `no plain label for ${slug}`);
  });
  it('maps known slugs and falls back to readable words', () => {
    assert.equal(progressionLabel('weekly-load'), PROGRESSION_LABEL['weekly-load']);
    assert.equal(progressionLabel('Weekly-Load'), PROGRESSION_LABEL['weekly-load']);
    assert.equal(progressionLabel('wave-loading'), 'wave loading');
    assert.equal(progressionLabel(''), '');
  });
});
