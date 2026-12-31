#!/usr/bin/env node
// ui-guard.cjs — one scripted check for the UI miss classes that have slipped
// through review before. Run it before opening a UI PR.
//
// Rules (each names the miss class it catches):
//  1. A component file under src/components that nothing in src/ imports.
//     Miss: "renders but is never mounted" — the component exists and passes
//     review, but no screen ever shows it.
//  2. An e2e spec that selects by a Tailwind utility class (querySelector('.bg-…')
//     or [class*=…]). Miss: "selector keyed on a class" — a palette change breaks
//     the test; use a data-testid instead.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const problems = [];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(jsx|js|tsx|ts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const srcFiles = walk(path.join(root, 'src'));
const srcText = new Map(srcFiles.map((f) => [f, fs.readFileSync(f, 'utf8')]));

// 1. Dead component files.
const componentDir = path.join(root, 'src', 'components');
if (fs.existsSync(componentDir)) {
  for (const file of walk(componentDir)) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    const base = path.basename(file, path.extname(file));
    const imported = [...srcText.entries()].some(([other, text]) => {
      if (other === file) return false;
      return text.includes(base) && /import\s|from\s/.test(text);
    });
    if (!imported) problems.push(`unmounted component: ${rel} is never imported by another src file`);
  }
}

// 2. e2e selectors keyed on utility classes.
const e2eDir = path.join(root, 'e2e');
if (fs.existsSync(e2eDir)) {
  for (const file of walk(e2eDir)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/getComputedStyle|\.filter\(/.test(line)) return; // measurement, not a selector
      if (/querySelector(?:All)?\(\s*['"`][^'"`]*['"`]\s*\.?/i.test(line) && /['"`][^'"`]*\.(bg-|text-|border-|rounded-|flex)/i.test(line)) {
        problems.push(`class-keyed e2e selector: ${path.relative(root, file)}:${i + 1}`);
      }
      if (/\[class[*^$]?=/.test(line)) problems.push(`class-keyed e2e selector: ${path.relative(root, file)}:${i + 1}`);
    });
  }
}

if (problems.length) {
  console.error('ui-guard FAILED:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('ui-guard passed (' + srcFiles.length + ' src files scanned)');
