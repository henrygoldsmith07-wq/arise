// Camera Coach assets and privacy boundary: the self-hosted MediaPipe runtime
// and model are present, the CSP permits same-origin WebAssembly without
// eval(), and the coach modules contain no remote URL, network channel or
// recording API.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const read = (rel)=> fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel)=> fs.existsSync(path.join(ROOT, rel));
const size = (rel)=> fs.statSync(path.join(ROOT, rel)).size;

describe('Camera Coach assets and privacy boundary', ()=>{
  it('ships the self-hosted MediaPipe runtime, model and license', ()=>{
    const assets = [
      'public/pose/vision_bundle.mjs',
      'public/pose/wasm/vision_wasm_internal.js',
      'public/pose/wasm/vision_wasm_internal.wasm',
      'public/pose/wasm/vision_wasm_nosimd_internal.js',
      'public/pose/wasm/vision_wasm_nosimd_internal.wasm',
      'public/pose/pose_landmarker_lite.task',
      'public/pose/LICENSE',
      'public/pose/ATTRIBUTION.md',
    ];
    for(const rel of assets) assert.ok(exists(rel), `${rel} is missing`);
    assert.ok(size('public/pose/pose_landmarker_lite.task') > 1_000_000, 'pose model is a real model file');
    assert.ok(size('public/pose/vision_bundle.mjs') > 50_000, 'MediaPipe bundle is present');
    assert.match(read('public/pose/LICENSE'), /Apache License/);
    assert.match(read('public/pose/ATTRIBUTION.md'), /MediaPipe/);
  });

  it('CSP permits same-origin WebAssembly without eval or remote scripts', ()=>{
    const index = read('index.html');
    assert.match(index, /script-src 'self' 'wasm-unsafe-eval'/);
    assert.doesNotMatch(index, /script-src[^;]*'unsafe-eval'/);
    assert.match(index, /default-src 'self'/);
    assert.match(index, /connect-src [^;]*'self'/);
  });

  it('pose adapter and coach never call the network or load a CDN', ()=>{
    const modules = [
      'src/lib/poseDetector.js',
      'src/lib/poseMetrics.js',
      'src/lib/repCounter.js',
      'src/lib/cameraLog.js',
      'src/components/CameraCoach.jsx',
      'src/components/MuscleBody.jsx',
    ];
    for(const rel of modules){
      const source = read(rel);
      assert.doesNotMatch(source, /https?:\/\//, `${rel} must not reference a remote URL`);
      assert.doesNotMatch(source, /XMLHttpRequest|sendBeacon|WebSocket|EventSource/, `${rel} must not open a network channel`);
      assert.doesNotMatch(source, /localStorage|sessionStorage/, `${rel} must not use web storage directly`);
    }
    const detector = read('src/lib/poseDetector.js');
    assert.doesNotMatch(detector, /MediaRecorder|\.record\s*\(/, 'video is never recorded');
    const coach = read('src/components/CameraCoach.jsx');
    assert.doesNotMatch(coach, /\bfetch\s*\(/, 'the coach never fetches video or uploads frames');
    assert.match(coach, /never recorded or uploaded/);
  });

  it('documents the on-device camera guarantee', ()=>{
    assert.match(read('docs/PRIVACY.md'), /Camera Coach stays on the device/);
    assert.match(read('docs/NETWORK_BOUNDARY.md'), /Camera Coach pose assets/);
    assert.match(read('README.md'), /Camera Coach \(auto rep counting\)/);
    assert.match(read('docs/adr/0014-camera-coach-on-device-pose.md'), /on-device pose model/i);
  });
});
