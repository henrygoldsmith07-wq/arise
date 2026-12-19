import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = (...parts) => join(process.cwd(), ...parts);
const read = (...parts) => readFileSync(root(...parts), 'utf8');

describe('public design and honesty contracts', () => {
  it('landing has a skip link, main landmark and two synthetic-data captions', () => {
    const html = read('public', 'landing.html');
    assert.match(html, /<a class="skip-link" href="#main">/);
    assert.match(html, /<main id="main" tabindex="-1">/);
    assert.equal((html.match(/Synthetic app data/g) || []).length, 2);
  });

  it('landing removes unsupported absolute copy', () => {
    const html = read('public', 'landing.html');
    for (const claim of [
      'Your logs never leave your device',
      'Logging never gets in the way',
      'Install in under a minute',
      'no guilt anywhere',
      'a proven starter setup',
      'never leave the device',
    ]) assert.ok(!html.includes(claim), `stale landing claim: ${claim}`);
    assert.ok(html.includes('unless you export, sync or opt into an integration'));
    assert.ok(html.includes('bryllim.github.io'));
  });

  it('landing carries creator, upstream, licence and change attribution', () => {
    const html = read('public', 'landing.html');
    assert.ok(html.includes('Bryl Lim'));
    assert.ok(html.includes('Everkinetic'));
    assert.ok(html.includes('https://creativecommons.org/licenses/by-sa/4.0/'));
    assert.ok(html.includes('https://github.com/bryllim/workout-guide/blob/main/packages/workout-guide/ATTRIBUTION.md'));
    assert.ok(html.includes('light-theme'));
    assert.ok(html.includes('74'));
  });

  it('screenshot capture uses stable fields, cleans state, rejects duplicates and writes atomically', () => {
    const script = read('scripts', 'screenshots.mjs');
    assert.ok(script.includes('input[aria-label^="Reps set"]'));
    assert.ok(script.includes('input[aria-label^="Load set"]'));
    assert.ok(script.includes("path.resolve('public/screenshots')"));
    assert.ok(script.includes('Local measurement consent'));
    assert.ok(script.includes('No thanks'));
    assert.ok(script.includes('role="alert"'));
    assert.ok(script.includes('clearAutoStartedProgramme'));
    assert.ok(script.includes('Refusing duplicate gallery frame'));
    assert.ok(script.includes('unloaded visible images'));
    assert.ok(script.includes("dialog.querySelectorAll('*')"));
    assert.ok(script.includes('SHOT_BUFFERS.get(captured.name)'));
    assert.ok(!script.includes("getByPlaceholder('8')"));
    assert.ok(!script.includes("getByPlaceholder('kg')"));
  });

  it('brand assets have a reproducible generator wired into verify', () => {
    assert.ok(existsSync(root('scripts', 'generate-brand-assets.mjs')));
    const pkg = JSON.parse(read('package.json'));
    assert.ok(pkg.scripts['brand:generate']);
    assert.ok(pkg.scripts['brand:check']);
    assert.ok(pkg.scripts.verify.includes('brand:check'));
    const generator = read('scripts', 'generate-brand-assets.mjs');
    assert.ok(generator.includes('logo.svg'));
    assert.ok(generator.includes('--check'));
    assert.ok(generator.includes('splash-dark-1170x2532.png'));
    assert.ok(generator.includes('apple-touch-icon.png'));
  });

  it('screen-reader copy does not claim detection or a completed manual pass', () => {
    const more = read('src', 'components', 'MoreView.jsx');
    const accessibility = read('docs', 'ACCESSIBILITY.md');
    assert.ok(more.includes('cannot reliably detect'));
    assert.ok(accessibility.includes('cannot reliably detect'));
    assert.ok(!more.includes('never fight'));
    assert.ok(!more.includes('verified by manual testing only'));
    assert.ok(!accessibility.includes('suppressed while a screen'));
  });

  it('privacy documentation matches the actual coach boundary and payload', () => {
    const privacy = read('docs', 'PRIVACY.md');
    assert.ok(privacy.includes('on-device deterministic coach'));
    assert.ok(privacy.includes('requestCoachInsight'));
    assert.ok(privacy.includes('contextVersion 4'));
    assert.ok(privacy.includes('weekStart'));
    assert.ok(privacy.includes('averageReadiness'));
    assert.ok(privacy.includes('No raw logged set rows'));
    assert.ok(!privacy.includes('cannot phone home at all'));
    assert.ok(!privacy.includes('NVIDIA'));
  });

  it('threat, terms and policy documents do not present retired vendors or Zod as current', () => {
    const threat = read('docs', 'THREAT_MODEL.md');
    assert.ok(threat.includes('src/lib/schema.js'));
    assert.ok(!threat.includes('schema validation (Zod)'));
    assert.ok(!threat.includes('react, react-dom, zod'));
    for (const file of ['TERMS.md', 'PRIVACY_POLICY.md']) {
      const text = read('docs', file);
      assert.ok(!text.includes('NVIDIA'), `${file} still names a retired provider as current`);
    }
  });

  it('network documentation distinguishes local coaching, endpoint requests and CSP limits', () => {
    const network = read('docs', 'NETWORK_BOUNDARY.md');
    assert.ok(network.includes('on-device deterministic coach'));
    assert.ok(network.includes('requestCoachInsight'));
    assert.ok(network.includes('http://127.0.0.1:11434'));
    assert.ok(network.includes('http://localhost:11434'));
    assert.ok(!network.includes('one documented exception'));
    assert.ok(!network.includes('The AI coach defaults to a loopback endpoint'));
  });

  it('device guidance labels haptic and screen-reader verification as incomplete', () => {
    const faq = read('docs', 'FAQ.md');
    const matrix = read('docs', 'device-test-matrix.md');
    assert.ok(faq.includes('real-device feel is not verified'));
    assert.ok(!faq.includes('Haptics work on Android and desktop'));
    assert.ok(matrix.includes('No completed VoiceOver or TalkBack pass is recorded'));
  });

  it('build handover includes measurement, release limits and owner approvals', () => {
    assert.ok(existsSync(root('docs', 'HANDOVER.md')));
    const handover = read('docs', 'HANDOVER.md');
    assert.ok(handover.includes('session:complete'));
    assert.ok(handover.includes('No baseline possible'));
    assert.ok(handover.includes('Release and rollback'));
    assert.ok(handover.includes('Owner approval'));
    assert.ok(handover.includes('VoiceOver'));
    assert.ok(handover.includes('TalkBack'));
  });
});
