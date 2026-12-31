#!/usr/bin/env node
// factory-check.mjs — one scripted check for the miss classes that have
// shipped here before. Run it before opening a PR; read pass/fail, don't
// re-review by eye.
//
//  1. Dead lib export: a function exported from src/lib that nothing imports
//     is either dead code or a missing wiring. Round 33 collected an onboarding
//     answer and never read it back — this class.
//  2. Orphan test id: a data-testid rendered in src that no test or e2e spec
//     mentions is UI that shipped without coverage.
//
// Known cases are pinned in scripts/factory-check-baseline.json so the check
// only fails on NEW ones; delete a baseline entry when you fix or remove it.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const BASELINE_PATH = join(ROOT, 'scripts', 'factory-check-baseline.json');

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const SRC = walk(join(ROOT, 'src')).filter((f) => /\.(js|jsx|ts|tsx)$/.test(f));
const OTHERS = ['tests', 'e2e', 'benchmark', 'scripts']
  .flatMap((d) => walk(join(ROOT, d)))
  .filter((f) => /\.(js|jsx|ts|tsx|mjs)$/.test(f));

const srcText = new Map(SRC.map((f) => [f, readFileSync(f, 'utf8')]));
const otherText = new Map(OTHERS.map((f) => [f, readFileSync(f, 'utf8')]));

function findDeadExports() {
  const dead = [];
  for (const f of SRC) {
    if (!f.includes(`${join('src', 'lib')}`)) continue;
    const src = srcText.get(f);
    const names = [...src.matchAll(/^export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)/gm)].map((m) => m[1]);
    for (const name of names) {
      const re = new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`);
      let used = false;
      for (const [g, t] of srcText) if (g !== f && re.test(t)) { used = true; break; }
      if (!used) for (const [g, t] of otherText) if (re.test(t)) { used = true; break; }
      if (!used) dead.push(`${relative(ROOT, f).replace(/\\/g, '/')} :: ${name}`);
    }
  }
  return dead;
}

function findOrphanTestIds() {
  const referenced = [...otherText.values()].join('\n');
  const ids = new Set();
  for (const t of srcText.values()) {
    for (const m of t.matchAll(/data-testid="([^"{}]+)"/g)) ids.add(m[1]);
  }
  return [...ids].filter((id) => !referenced.includes(id));
}

const dead = findDeadExports();
const orphans = findOrphanTestIds();

if (process.argv.includes('--write-baseline')) {
  const baseline = { deadExports: dead.sort(), orphanTestIds: orphans.sort() };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(`factory-check: baseline written (${dead.length} dead exports, ${orphans.length} orphan test ids)`);
  process.exit(0);
}

const baseline = existsSync(BASELINE_PATH)
  ? JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
  : { deadExports: [], orphanTestIds: [] };

const newDead = dead.filter((d) => !baseline.deadExports?.includes(d));
const newOrphans = orphans.filter((o) => !baseline.orphanTestIds?.includes(o));

const failures = [];
if (newDead.length) failures.push(['dead lib export (exported, never imported)', newDead]);
if (newOrphans.length) failures.push(['orphan data-testid (rendered, never tested)', newOrphans]);

if (!failures.length) {
  console.log(`factory-check: PASS — ${dead.length} known dead exports, ${orphans.length} known orphan test ids, 0 new`);
  process.exit(0);
}
console.error('factory-check: FAIL');
for (const [label, items] of failures) {
  console.error(`\n${label} — ${items.length} new:`);
  for (const item of items) console.error(`  - ${item}`);
}
console.error('\nWire it up, test it, or pin it in scripts/factory-check-baseline.json with a reason.');
process.exit(1);
