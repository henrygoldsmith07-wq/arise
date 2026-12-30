import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EXERCISES, PROGRAMS } from '../src/lib/data.js';
import { TALKTOFIT_REPO, TALKTOFIT_VERSION, TALKTOFIT_COMMIT, REMOTE_DATA_BASE, LOCAL_DATA_BASE, DATA_BASE } from '../src/lib/exercise3d/config.js';
import { readClipHeader, refsFromClipHeader } from '../scripts/exercise3d-fetch.mjs';

const ROOT = path.join(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const map = JSON.parse(read('src/lib/exercise3d/map.json'));
const exerciseIds = new Set(EXERCISES.map((ex) => ex.id));

describe('exercise 3D mapping', () => {
  it('maps real Arise exercise ids to non-empty clip ids', () => {
    const entries = Object.entries(map);
    assert.ok(entries.length >= 200, `expected a broad mapping, got ${entries.length}`);
    const unknown = entries.filter(([id]) => !exerciseIds.has(id)).map(([id]) => id);
    assert.deepEqual(unknown, [], 'every key is an Arise exercise id');
    const badValues = entries.filter(([, clip]) => typeof clip !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(clip)).map(([id]) => id);
    assert.deepEqual(badValues, [], 'every value is a TalktoFit clip slug');
  });

  it('covers almost every exercise a built-in programme schedules', () => {
    const used = new Set();
    for (const program of PROGRAMS) {
      for (const week of program.weeks || []) {
        for (const workout of week.workouts || []) {
          for (const block of workout.blocks || []) used.add(block.exerciseId);
        }
      }
    }
    const mapped = [...used].filter((id) => map[id]);
    assert.ok(used.size >= 50);
    assert.ok(mapped.length / used.size >= 0.9, `programme coverage ${mapped.length}/${used.size}`);
  });

  it('pins the data source to a release tag, not a moving branch', () => {
    assert.equal(TALKTOFIT_VERSION, 'v2.2.4');
    assert.match(TALKTOFIT_COMMIT, /^[0-9a-f]{40}$/);
    assert.equal(REMOTE_DATA_BASE, `https://cdn.jsdelivr.net/gh/${TALKTOFIT_REPO}@${TALKTOFIT_VERSION}/data`);
    assert.equal(DATA_BASE, LOCAL_DATA_BASE, 'without the build define, tests resolve the local folder');
  });

  it('keeps the vendored player and its licence notices in the repo', () => {
    for (const file of ['asset.ts', 'player.ts', 'paint.ts', 'skin.ts']) {
      const source = read(`src/lib/exercise3d/player/${file}`);
      assert.match(source, /Vendored from TalktoFit 3D Exercises v2\.2\.4/, `${file} carries the provenance header`);
      assert.match(source, /MIT License — Copyright \(c\) 2026 Mustafa Cihat Aykaş/);
    }
    const notices = read('THIRD_PARTY_NOTICES.md');
    assert.match(notices, /TalktoFit 3D Exercises/);
    assert.match(notices, /Permission is hereby granted, free of charge/);
    assert.match(notices, /gym3d/);
    assert.match(notices, /three\.js/);
  });

  it('keeps the 3D data out of git and the fetched folder documented', () => {
    const ignore = read('.gitignore');
    assert.match(ignore, /public\/exercise3d\/data\//);
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.scripts['exercise3d:fetch'], 'node scripts/exercise3d-fetch.mjs');
    assert.equal(pkg.dependencies.three !== undefined, true);
    assert.match(read('docs/EXERCISE_3D.md'), /exercise3d:fetch/);
  });
});

describe('exercise 3D clip headers', () => {
  function clip(header){
    const json = Buffer.from(JSON.stringify(header), 'utf8');
    const padded = json.length + ((16 - ((json.length + 8) % 16)) % 16);
    const start = 8 + padded;
    const out = Buffer.alloc(start + 16);
    out.writeUInt32BE(0x54544631, 0);
    out.writeUInt32LE(start, 4);
    json.copy(out, 8);
    out.fill(0x20, 8 + json.length, start);
    return out;
  }

  it('reads the JSON header and collects rig and equipment references', () => {
    const header = { rig: 'rig-male', prop: 'dumbbell', stationary: 'bench', pieces: [['machine-x', 0, 0, 0, 0, 0, 0, 0]], rigid: ['bar-y'], frames: 10 };
    const bytes = clip(header);
    const parsed = readClipHeader(bytes);
    assert.equal(parsed.rig, 'rig-male');
    const refs = refsFromClipHeader(parsed);
    assert.deepEqual(refs.rigs, ['rig-male']);
    assert.deepEqual(refs.equipment.sort(), ['bar-y', 'bench', 'dumbbell', 'machine-x']);
  });

  it('rejects files that are not TTF1 clips', () => {
    assert.throws(() => readClipHeader(Buffer.alloc(32)), /Not a TTF1 clip/);
    const broken = clip({ rig: 'x' });
    broken.writeUInt32LE(3, 4);
    assert.throws(() => readClipHeader(broken), /Damaged TTF1 clip/);
  });
});
