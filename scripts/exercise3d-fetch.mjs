#!/usr/bin/env node
// scripts/exercise3d-fetch.mjs — download the 3D demo subset Arise maps to.
//
// The TalktoFit 3D data set is ~300 MB; the repo commits none of it. By
// default the app streams what an opened exercise needs from the pinned
// release on cdn.jsdelivr.net. Run this script to self-host instead: it
// downloads only the clips for mapped exercises plus the rigs, skins and
// equipment models those clips reference, into public/exercise3d/data/
// (gitignored). `vite build` then points the player at ./exercise3d/data.
//
//   node scripts/exercise3d-fetch.mjs                      # all 248 mapped exercises
//   node scripts/exercise3d-fetch.mjs --exercises push-up,bench-press-dumbbell
//   node scripts/exercise3d-fetch.mjs --force              # re-download everything
//   node scripts/exercise3d-fetch.mjs --base <url>         # mirror / local server
//
// Licence: the clips, rigs, skins and catalog are MIT (TalktoFit 3D Exercises,
// Copyright (c) 2026 Mustafa Cihat Aykaş); gym-* equipment models are MIT
// (gym3d, devteamdrew). Both licence files are downloaded next to the data and
// the notices live in THIRD_PARTY_NOTICES.md.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TALKTOFIT_REPO, TALKTOFIT_VERSION, REMOTE_DATA_BASE } from '../src/lib/exercise3d/config.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAP_FILE = path.join(ROOT, 'src', 'lib', 'exercise3d', 'map.json');
const REPO_BASE = `https://cdn.jsdelivr.net/gh/${TALKTOFIT_REPO}@${TALKTOFIT_VERSION}`;

function parseArgs(argv){
  const opts = { all: false, force: false, ifMissing: false, exercises: null, base: REMOTE_DATA_BASE, out: path.join(ROOT, 'public', 'exercise3d', 'data'), concurrency: 4 };
  for(let i = 0; i < argv.length; i++){
    const arg = argv[i];
    if(arg === '--all') opts.all = true;
    else if(arg === '--force') opts.force = true;
    else if(arg === '--if-missing') opts.ifMissing = true;
    else if(arg === '--exercises'){ opts.exercises = String(argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean); }
    else if(arg === '--base'){ opts.base = String(argv[++i] || '').replace(/\/$/, ''); }
    else if(arg === '--out'){ opts.out = path.resolve(String(argv[++i] || '')); }
    else if(arg === '--concurrency'){ opts.concurrency = Math.max(1, Number(argv[++i]) || 4); }
    else if(arg === '--help' || arg === '-h'){ opts.help = true; }
    else { console.error(`Unknown option: ${arg}`); opts.help = true; }
  }
  return opts;
}

/** TTF1 clip header: magic, u32 payload offset, JSON header, payload. */
export function readClipHeader(bytes){
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if(bytes.byteLength < 16 || view.getUint32(0) !== 0x54544631) throw new Error('Not a TTF1 clip');
  const start = view.getUint32(4, true);
  if(start < 16 || start % 16 || start >= bytes.byteLength) throw new Error('Damaged TTF1 clip');
  return JSON.parse(new TextDecoder().decode(bytes.subarray(8, start)));
}

export function refsFromClipHeader(header){
  const rigs = new Set();
  const equipment = new Set();
  if(header.rig) rigs.add(header.rig);
  if(header.prop) equipment.add(header.prop);
  if(header.stationary) equipment.add(header.stationary);
  for(const piece of header.pieces || []) if(piece && piece[0]) equipment.add(piece[0]);
  for(const name of header.rigid || []) equipment.add(name);
  return { rigs: [...rigs], equipment: [...equipment] };
}

function sizeOf(file){
  try{ return fs.statSync(file).size; }catch{ return 0; }
}

async function main(){
  const opts = parseArgs(process.argv.slice(2));
  if(opts.help){
    console.log('Usage: node scripts/exercise3d-fetch.mjs [--all] [--exercises id,id] [--force] [--base url] [--out dir] [--concurrency n]');
    return;
  }
  const map = JSON.parse(fs.readFileSync(MAP_FILE, 'utf8'));
  let exerciseIds = Object.keys(map);
  if(opts.exercises){
    const unknown = opts.exercises.filter(id => !map[id]);
    if(unknown.length){
      console.error(`Not mapped to a 3D clip: ${unknown.join(', ')}`);
      process.exit(1);
    }
    exerciseIds = opts.exercises;
  }
  const clipIds = [...new Set(exerciseIds.map(id => map[id]))].sort();
  const out = opts.out;
  for(const dir of ['clips', 'rigs', 'equipment', 'skins']) fs.mkdirSync(path.join(out, dir), { recursive: true });

  let downloaded = 0;
  let skipped = 0;
  let failed = 0;
  let bytes = 0;
  const failures = [];

  async function fetchBuffer(rel){
    const res = await fetch(`${opts.base}/${rel}`);
    if(!res.ok) throw new Error(`${res.status} for ${rel}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async function ensure(rel, { parse = false } = {}){
    const target = path.join(out, ...rel.split('/'));
    if(!opts.force && fs.existsSync(target) && sizeOf(target) > 0){
      skipped += 1;
      bytes += sizeOf(target);
      return parse ? fs.readFileSync(target) : null;
    }
    try{
      const buffer = await fetchBuffer(rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buffer);
      downloaded += 1;
      bytes += buffer.length;
      return parse ? buffer : null;
    }catch(error){
      failed += 1;
      failures.push(`${rel}: ${error.message}`);
      return null;
    }
  }

  async function pool(items, worker){
    let index = 0;
    const runners = Array.from({ length: Math.min(opts.concurrency, items.length || 1) }, async () => {
      while(index < items.length){
        const item = items[index++];
        await worker(item);
      }
    });
    await Promise.all(runners);
  }

  console.log(`exercise3d:fetch — ${clipIds.length} clips for ${exerciseIds.length} exercises from ${opts.base}`);
  await ensure('catalog.json');

  const rigs = new Set();
  const equipment = new Set();
  await pool(clipIds, async (id) => {
    for(const sex of ['male', 'female']){
      const rel = `clips/${id}-${sex}.bin`;
      const bytesRead = await ensure(rel, { parse: true });
      if(!bytesRead) continue;
      try{
        const refs = refsFromClipHeader(readClipHeader(bytesRead));
        for(const rig of refs.rigs) rigs.add(rig);
        for(const name of refs.equipment) equipment.add(name);
      }catch(error){
        failures.push(`${rel}: ${error.message}`);
      }
    }
  });

  const rigNames = [...rigs].sort();
  const equipmentNames = [...equipment].sort();
  console.log(`  referenced: ${rigNames.length} rigs, ${equipmentNames.length} equipment models`);

  await pool(rigNames.flatMap(name => [`rigs/${name}.json`, `rigs/${name}.bin`]), (rel) => ensure(rel));
  await pool(equipmentNames.flatMap(name => [`equipment/${name}.json`, `equipment/${name}.bin`]), (rel) => ensure(rel));
  await pool(['skins/male.jpg', 'skins/female.jpg'], (rel) => ensure(rel));
  await pool(['equipment/gym3d-LICENSE.txt'], (rel) => ensure(rel));

  // Upstream licence text next to the data (jsDelivr serves repo-root files).
  const talktofitLicence = path.join(out, 'LICENSE-TalktoFit.txt');
  if(opts.force || !fs.existsSync(talktofitLicence)){
    try{
      const res = await fetch(`${REPO_BASE}/LICENSE`);
      if(res.ok){ fs.writeFileSync(talktofitLicence, Buffer.from(await res.arrayBuffer())); downloaded += 1; }
      else failures.push(`LICENSE: ${res.status}`);
    }catch(error){ failures.push(`LICENSE: ${error.message}`); }
  }

  const manifest = {
    source: opts.base,
    repo: TALKTOFIT_REPO,
    tag: TALKTOFIT_VERSION,
    generatedAt: new Date().toISOString(),
    exercises: exerciseIds.sort(),
    clips: clipIds.flatMap(id => [`${id}-male`, `${id}-female`]),
    rigs: rigNames,
    equipment: equipmentNames,
    skins: ['male.jpg', 'female.jpg'],
    licences: ['LICENSE-TalktoFit.txt', 'equipment/gym3d-LICENSE.txt'],
  };
  fs.writeFileSync(path.join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(`  downloaded ${downloaded}, skipped ${skipped} (already present), failed ${failed}`);
  console.log(`  ${(bytes / (1024 * 1024)).toFixed(1)} MB in ${path.relative(ROOT, out)} (gitignored)`);
  if(failures.length){
    console.error(`  failures:\n    ${failures.slice(0, 20).join('\n    ')}`);
    process.exitCode = 1;
  } else {
    console.log('  done — `npm run build` will now use ./exercise3d/data instead of the CDN.');
  }
}

if(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  main().catch((error) => {
    console.error(`exercise3d:fetch failed: ${error.stack || error.message}`);
    process.exit(1);
  });
}
