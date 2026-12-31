// Unit tests for Camera Coach's pure engine: landmark geometry, the
// rep-counting state machine (good reps, half reps, shallow reps, noisy
// frames, flicker, set detection, form cues) and the workout-log payload.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  LM, SKELETON_EDGES, POSE_LANDMARK_COUNT,
  angleAt, leanFromVertical, frameMetrics,
} from '../src/lib/poseMetrics.js';
import { CAMERA_MODES, CAMERA_MODE_IDS, createRepCounter } from '../src/lib/repCounter.js';
import {
  buildCameraSessionPayload, cameraVolumeKg, formatRom, formatTempo,
  lastLoadForExercise, muscleLabels, totalReps,
} from '../src/lib/cameraLog.js';
import { EXERCISE_BY_ID } from '../src/lib/data.js';
import { sessionSchema } from '../src/lib/domain.js';
import { completeWorkout } from '../src/services/workoutService.js';
import { STORE_SCHEMA_VERSION } from '../src/lib/store.js';

// ── Synthetic pose helpers ──────────────────────────────────────────────────

function emptyPose(){
  return Array.from({ length: POSE_LANDMARK_COUNT }, ()=> ({ x: 0.5, y: 0.5, visibility: 0.95 }));
}

// Knee bent to `deg` with the knee pushed outward (away from the body centre),
// hips and ankles stacked vertically — so the knee angle is exactly `deg` and
// knee-tracking reads neutral.
function setKnee(pose, side, deg){
  const left = side === 'left';
  const hip = pose[left ? LM.LEFT_HIP : LM.RIGHT_HIP];
  const knee = pose[left ? LM.LEFT_KNEE : LM.RIGHT_KNEE];
  const ankle = pose[left ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE];
  const dy = 0.15;
  const offset = deg >= 179.5 ? 0 : dy / Math.tan((deg * Math.PI) / 360);
  hip.x = left ? 0.44 : 0.56;
  hip.y = 0.55;
  ankle.x = hip.x;
  ankle.y = 0.85;
  knee.x = hip.x + (left ? -offset : offset);
  knee.y = 0.70;
}

// Elbow bent to `deg` with the wrist stacked above the elbow and the shoulder
// rotated to open the joint angle — wrist-over-elbow offset stays 0.
function setElbow(pose, side, deg){
  const left = side === 'left';
  const shoulder = pose[left ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER];
  const elbow = pose[left ? LM.LEFT_ELBOW : LM.RIGHT_ELBOW];
  const wrist = pose[left ? LM.LEFT_WRIST : LM.RIGHT_WRIST];
  const sign = left ? -1 : 1;
  const rad = (deg * Math.PI) / 180;
  elbow.x = left ? 0.44 : 0.56;
  elbow.y = 0.42;
  shoulder.x = elbow.x + sign * 0.17 * Math.sin(rad);
  shoulder.y = elbow.y - 0.17 * Math.cos(rad);
  wrist.x = elbow.x;
  wrist.y = elbow.y - 0.16;
}

function squatPose(kneeDeg = 100){
  const pose = emptyPose();
  setKnee(pose, 'left', kneeDeg);
  setKnee(pose, 'right', kneeDeg);
  pose[LM.LEFT_SHOULDER] = { x: 0.42, y: 0.25, visibility: 0.95 };
  pose[LM.RIGHT_SHOULDER] = { x: 0.58, y: 0.25, visibility: 0.95 };
  return pose;
}

function armPose(elbowDeg = 90){
  const pose = emptyPose();
  setElbow(pose, 'left', elbowDeg);
  setElbow(pose, 'right', elbowDeg);
  setKnee(pose, 'left', 170);
  setKnee(pose, 'right', 170);
  return pose;
}

// ── Angle-sequence helpers for the state machine ────────────────────────────

function goodRepSequence(modeId, { bottom, top, downSec = 2, upSec = 1.5, fps = 30 } = {}){
  const cfg = CAMERA_MODES[modeId];
  const low = bottom ?? Math.max(20, cfg.fullDepth - 6);
  const high = top ?? Math.min(178, cfg.upAngle + 16);
  const frames = [];
  const downN = Math.round(downSec * fps);
  const upN = Math.round(upSec * fps);
  for(let i = 0; i <= downN; i += 1){
    const k = i / downN;
    const eased = (1 - Math.cos(Math.PI * k)) / 2;
    frames.push(high + (low - high) * eased);
  }
  for(let i = 1; i <= upN; i += 1){
    const k = i / upN;
    const eased = (1 - Math.cos(Math.PI * k)) / 2;
    frames.push(low + (high - low) * eased);
  }
  return frames;
}

function feed(counter, angles, { fps = 30, t0 = 0, aux = null, auxAt = null } = {}){
  const step = 1000 / fps;
  let t = t0;
  let state = counter.getState();
  for(const angle of angles){
    state = counter.update({ t, angle, aux: typeof aux === 'function' ? aux(angle, t) : (auxAt ? auxAt(angle, t) : aux) });
    t += step;
  }
  return { state, t: t - step, nextT: t };
}

function repsSequence(modeId, count, opts = {}){
  const rep = goodRepSequence(modeId, opts);
  const out = [];
  for(let i = 0; i < count; i += 1) out.push(...rep);
  return out;
}

// Cosine descent from the top of the movement to `bottom`, stopping there.
function descentFrames(modeId, bottom, { top, sec = 2, fps = 30, hold = 5 } = {}){
  const cfg = CAMERA_MODES[modeId];
  const high = top ?? Math.min(178, cfg.upAngle + 16);
  const downN = Math.round(sec * fps);
  const frames = [];
  for(let i = 0; i <= downN; i += 1){
    const k = i / downN;
    const eased = (1 - Math.cos(Math.PI * k)) / 2;
    frames.push(high + (bottom - high) * eased);
  }
  for(let i = 0; i < hold; i += 1) frames.push(bottom);
  return frames;
}

// ── poseMetrics ─────────────────────────────────────────────────────────────

describe('poseMetrics — joint geometry', ()=>{
  it('angleAt returns the interior angle in degrees', ()=>{
    assert.ok(Math.abs(angleAt({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 0, y: 1 }) - 180) < 1e-6);
    assert.ok(Math.abs(angleAt({ x: 0, y: -1 }, { x: 0, y: 0 }, { x: 1, y: 0 }) - 90) < 1e-6);
    assert.ok(Math.abs(angleAt({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0.5, y: 0.8660254 }) - 60) < 1e-3);
    assert.ok(Number.isNaN(angleAt(null, { x: 0, y: 0 }, { x: 1, y: 0 })));
    assert.ok(Number.isNaN(angleAt({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })));
  });

  it('leanFromVertical is 0 upright and 45 at equal rise and run', ()=>{
    assert.ok(Math.abs(leanFromVertical({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.5 })) < 1e-6);
    assert.ok(Math.abs(leanFromVertical({ x: 0.8, y: 0.2 }, { x: 0.5, y: 0.5 }) - 45) < 1e-6);
  });

  it('frameMetrics extracts a squat knee angle and rejects low visibility', ()=>{
    const m = frameMetrics('squat', squatPose(100));
    assert.equal(m.valid, true);
    assert.ok(Math.abs(m.primary - 100) < 0.5, `expected ~100°, got ${m.primary}`);
    assert.ok(Math.abs(m.left - 100) < 0.5 && Math.abs(m.right - 100) < 0.5);
    assert.ok(m.aux.kneeValgus < 0.02, 'outward knees are not valgus');

    const hidden = squatPose(100);
    hidden[LM.LEFT_KNEE].visibility = 0.1;
    hidden[LM.RIGHT_KNEE].visibility = 0.1;
    const bad = frameMetrics('squat', hidden);
    assert.equal(bad.valid, false);
    assert.equal(bad.reason, 'low-visibility');
  });

  it('frameMetrics averages both knees and falls back to one visible side', ()=>{
    const pose = squatPose(100);
    setKnee(pose, 'right', 120);
    const both = frameMetrics('squat', pose);
    assert.ok(Math.abs(both.primary - 110) < 0.6);
    assert.ok(Math.abs(both.aux.asymmetry - 20) < 0.6);
    pose[LM.RIGHT_KNEE].visibility = 0.05;
    const one = frameMetrics('squat', pose);
    assert.equal(one.valid, true);
    assert.ok(Math.abs(one.primary - 100) < 0.5);
  });

  it('frameMetrics detects knee valgus when the knee collapses toward the midline', ()=>{
    const pose = squatPose(100);
    const leftHip = pose[LM.LEFT_HIP];
    const leftKnee = pose[LM.LEFT_KNEE];
    const leftAnkle = pose[LM.LEFT_ANKLE];
    leftAnkle.x = leftHip.x;
    leftKnee.x = leftHip.x + 0.035;
    const m = frameMetrics('squat', pose);
    assert.ok(m.aux.kneeValgus > 0.1, `expected valgus, got ${m.aux.kneeValgus}`);
  });

  it('frameMetrics ignores knee valgus in a side-on view (knees travel forward, not inward)', ()=>{
    const pose = squatPose(100);
    // Side view: left and right hips overlap in x and both knees sit forward of them.
    for(const side of ['left', 'right']){
      const hip = pose[side === 'left' ? LM.LEFT_HIP : LM.RIGHT_HIP];
      const knee = pose[side === 'left' ? LM.LEFT_KNEE : LM.RIGHT_KNEE];
      const ankle = pose[side === 'left' ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE];
      hip.x = 0.5;
      ankle.x = 0.5;
      knee.x = 0.5 + 0.09;
    }
    const m = frameMetrics('squat', pose);
    assert.equal(m.valid, true);
    assert.equal(m.aux.kneeValgus, 0, 'side view must not report valgus');
  });

  it('frameMetrics reads elbow angles for bench, overhead press and push-up', ()=>{
    for(const mode of ['bench', 'ohp', 'pushup']){
      const m = frameMetrics(mode, armPose(88));
      assert.equal(m.valid, true, `${mode} valid`);
      assert.ok(Math.abs(m.primary - 88) < 0.6, `${mode} elbow ~88°, got ${m.primary}`);
      if(mode === 'bench') assert.ok(m.aux.wristOffset < 0.01, `${mode} wrists stacked`);
      if(mode === 'pushup') assert.ok(Number.isFinite(m.aux.elbowFlare), 'push-up elbow flare is measured');
    }
    const ohp = armPose(90);
    ohp[LM.LEFT_WRIST].x = ohp[LM.LEFT_SHOULDER].x;
    ohp[LM.RIGHT_WRIST].x = ohp[LM.RIGHT_SHOULDER].x;
    const stacked = frameMetrics('ohp', ohp);
    assert.ok(stacked.aux.wristOffset < 0.01, `ohp wrists over shoulders, got ${stacked.aux.wristOffset}`);
    ohp[LM.LEFT_WRIST].x += 0.2;
    ohp[LM.RIGHT_WRIST].x += 0.2;
    const shifted = frameMetrics('ohp', ohp);
    assert.ok(shifted.aux.wristOffset > 0.1, 'wrist drift is detected');
  });

  it('frameMetrics reads the push-up body line and elbow flare', ()=>{
    const pose = armPose(90);
    pose[LM.LEFT_HIP] = { x: 0.44, y: 0.58, visibility: 0.95 };
    pose[LM.RIGHT_HIP] = { x: 0.56, y: 0.58, visibility: 0.95 };
    pose[LM.LEFT_ANKLE] = { x: 0.44, y: 0.88, visibility: 0.95 };
    pose[LM.RIGHT_ANKLE] = { x: 0.56, y: 0.88, visibility: 0.95 };
    const straight = frameMetrics('pushup', pose);
    assert.equal(straight.valid, true);
    assert.ok(straight.aux.bodyLine > 170, `straight line, got ${straight.aux.bodyLine}`);
    pose[LM.LEFT_ANKLE] = { x: 0.74, y: 0.58, visibility: 0.95 };
    pose[LM.RIGHT_ANKLE] = { x: 0.78, y: 0.58, visibility: 0.95 };
    const sagged = frameMetrics('pushup', pose);
    assert.ok(sagged.aux.bodyLine < 140, `sagging hips bend the line, got ${sagged.aux.bodyLine}`);
  });

  it('frameMetrics reads the deadlift hip hinge angle', ()=>{
    const pose = emptyPose();
    pose[LM.LEFT_SHOULDER] = { x: 0.46, y: 0.2, visibility: 0.95 };
    pose[LM.RIGHT_SHOULDER] = { x: 0.54, y: 0.2, visibility: 0.95 };
    pose[LM.LEFT_HIP] = { x: 0.46, y: 0.5, visibility: 0.95 };
    pose[LM.RIGHT_HIP] = { x: 0.54, y: 0.5, visibility: 0.95 };
    pose[LM.LEFT_KNEE] = { x: 0.61, y: 0.7, visibility: 0.95 };
    pose[LM.RIGHT_KNEE] = { x: 0.69, y: 0.7, visibility: 0.95 };
    pose[LM.LEFT_ANKLE] = { x: 0.46, y: 0.86, visibility: 0.95 };
    pose[LM.RIGHT_ANKLE] = { x: 0.54, y: 0.86, visibility: 0.95 };
    const m = frameMetrics('deadlift', pose);
    assert.equal(m.valid, true);
    // Left: shoulder-hip-knee with hip->shoulder (0,-0.3), hip->knee (0.15,0.2) → 143.13°.
    assert.ok(Math.abs(m.left - 143.13) < 0.5, `left hip angle ${m.left}`);
    assert.ok(Number.isFinite(m.aux.kneeAngle));
  });

  it('frameMetrics uses the most-flexed knee for a lunge', ()=>{
    const pose = squatPose(165);
    setKnee(pose, 'left', 92);
    const m = frameMetrics('lunge', pose);
    assert.equal(m.valid, true);
    assert.ok(Math.abs(m.primary - 92) < 0.6, `lunge primary should be the front knee, got ${m.primary}`);
  });

  it('frameMetrics rejects short arrays and unknown modes', ()=>{
    assert.equal(frameMetrics('squat', []).valid, false);
    assert.equal(frameMetrics('mystery', squatPose(100)).valid, false);
  });

  it('skeleton overlay edges are valid landmark pairs', ()=>{
    assert.equal(SKELETON_EDGES.length >= 12, true);
    for(const [a, b] of SKELETON_EDGES){
      assert.ok(a >= 0 && a < POSE_LANDMARK_COUNT && b >= 0 && b < POSE_LANDMARK_COUNT);
    }
  });
});

// ── Rep counter state machine ───────────────────────────────────────────────

describe('rep counter — good reps', ()=>{
  it('counts five clean squat reps with tempo, range and depth', ()=>{
    const counter = createRepCounter('squat');
    const angles = repsSequence('squat', 5);
    const { state, nextT } = feed(counter, angles);
    assert.equal(state.reps, 5);
    assert.equal(state.setActive, true);
    assert.equal(state.sets.length, 0);
    assert.equal(state.lastRep.quality, 'full');
    assert.deepEqual(state.lastRep.cues, []);
    assert.ok(state.lastRep.durationMs > 2600 && state.lastRep.durationMs < 3400, `duration ${state.lastRep.durationMs}`);
    // The split is at the true turning point, so the eccentric phase covers the
    // whole 2 s descent; the old bounds assumed a split at the down threshold.
    assert.ok(state.lastRep.eccentricMs > 1700 && state.lastRep.eccentricMs < 2300, `eccentric ${state.lastRep.eccentricMs}`);
    // Concentric runs from the true turning point to the up-threshold crossing,
    // which is reached before the top of a 1.5 s ascent.
    assert.ok(state.lastRep.concentricMs > 900 && state.lastRep.concentricMs < 1300, `concentric ${state.lastRep.concentricMs}`);
    const cfg = CAMERA_MODES.squat;
    const high = Math.min(178, cfg.upAngle + 16);
    const low = Math.max(20, cfg.fullDepth - 6);
    assert.ok(Math.abs(state.lastRep.romDeg - (high - low)) < 4, `rom ${state.lastRep.romDeg}`);
    assert.ok(Math.abs(state.lastRep.minAngle - low) < 3, `min ${state.lastRep.minAngle}`);
    assert.equal(state.summary.totalReps, 5);
    assert.equal(state.repPulse, 5);
    assert.equal(state.lastEvent.type, 'rep');
    assert.ok(nextT > 0);
  });

  it('counts good reps in every supported exercise', ()=>{
    assert.deepEqual([...CAMERA_MODE_IDS].sort(), ['bench', 'deadlift', 'lunge', 'ohp', 'pullup', 'pushup', 'squat']);
    for(const mode of CAMERA_MODE_IDS){
      const counter = createRepCounter(mode);
      const { state } = feed(counter, repsSequence(mode, 3));
      assert.equal(state.reps, 3, `${mode} counted 3 reps`);
      assert.equal(state.lastRep.quality, 'full', `${mode} full depth`);
      assert.deepEqual(state.lastRep.cues, [], `${mode} no cues on a clean rep`);
    }
  });

  it('every variant exercise id exists in the Arise catalogue', ()=>{
    for(const mode of CAMERA_MODE_IDS){
      const cfg = CAMERA_MODES[mode];
      assert.ok(EXERCISE_BY_ID[cfg.defaultExerciseId], `${mode} default exercise exists`);
      assert.ok(cfg.variants.includes(cfg.defaultExerciseId), `${mode} default is a variant`);
      for(const id of cfg.variants) assert.ok(EXERCISE_BY_ID[id], `${mode} variant ${id} exists`);
      assert.ok(cfg.muscles.primary.length > 0 && cfg.muscles.secondary.length > 0);
    }
  });
});

describe('rep counter — half, shallow and noisy reps', ()=>{
  it('does not count a half rep and flags it', ()=>{
    const counter = createRepCounter('squat');
    const half = goodRepSequence('squat', { bottom: 126, top: 172 });
    const { state } = feed(counter, half);
    assert.equal(state.reps, 0);
    assert.equal(state.halfRepsTotal, 1);
    assert.equal(state.lastEvent.type, 'half-rep');
    assert.match(state.cue, /Half rep/);
  });

  it('a half rep between good reps is skipped, the good reps still count', ()=>{
    const counter = createRepCounter('squat');
    const good = goodRepSequence('squat');
    const half = goodRepSequence('squat', { bottom: 124, top: 172 });
    const { state } = feed(counter, [...good, ...good, ...half, ...good]);
    assert.equal(state.reps, 3);
    assert.equal(state.halfRepsTotal, 1);
  });

  it('counts a shallow rep but records the depth cue and shallow quality', ()=>{
    const counter = createRepCounter('squat');
    const shallow = goodRepSequence('squat', { bottom: 104, top: 172 });
    const { state, nextT } = feed(counter, shallow);
    assert.equal(state.reps, 1);
    assert.equal(state.lastRep.quality, 'shallow');
    assert.ok(state.lastRep.cues.some(c=> /Go deeper/.test(c)));
    assert.match(state.cue, /Go deeper/);
    const set = counter.logSet(nextT + 100);
    assert.equal(set.reps, 1);
    assert.equal(set.shallowReps, 1);
    assert.equal(set.fullReps, 0);
    assert.equal(set.halfReps, 0);
  });

  it('rejects single-frame spikes and survives jitter without over-counting', ()=>{
    const counter = createRepCounter('squat');
    const clean = repsSequence('squat', 4);
    // ±4° deterministic jitter, plus a wild single-frame spike every 23 frames.
    const noisy = [];
    clean.forEach((angle, i)=>{
      const jitter = [3.5, -3, 2, -4, 1, -2][i % 6];
      let value = angle + jitter;
      if(i % 23 === 11) value = 35;
      if(i % 31 === 17) value = 178;
      noisy.push(value);
    });
    const { state } = feed(counter, noisy);
    assert.equal(state.reps, 4, `expected 4 reps from noisy frames, got ${state.reps}`);
    assert.equal(state.halfRepsTotal, 0, 'jitter at the top is not a half rep');
  });

  it('hysteresis: hovering between the thresholds never counts extra reps', ()=>{
    const counter = createRepCounter('squat');
    // Dip past the down threshold, then hover between the thresholds for 3 s.
    const first = feed(counter, descentFrames('squat', 90));
    assert.equal(first.state.reps, 0, 'no rep until the joint returns to the top');
    assert.equal(first.state.phase, 'down');
    const hold = [];
    for(let i = 0; i < 90; i += 1) hold.push(i % 2 ? 96 : 122);
    const hovered = feed(counter, hold, { t0: first.nextT + 34 });
    assert.equal(hovered.state.reps, 0, 'hovering below the top threshold is not a rep');
    const back = feed(counter, [130, 150, 165, 172, 172, 172, 172], { t0: hovered.nextT + 34 });
    assert.equal(back.state.reps, 1);
    // Jitter around the top threshold does not create half reps or extra reps.
    const wobble = [];
    for(let i = 0; i < 120; i += 1) wobble.push(160 + (i % 2 ? 6 : -6));
    const after = feed(counter, wobble, { t0: back.nextT + 34 });
    assert.equal(after.state.reps, 1);
    assert.equal(after.state.halfRepsTotal, 0);
  });

  it('rejects a sub-minimum flicker below the threshold', ()=>{
    const counter = createRepCounter('squat');
    // Two frames at 90° then straight back to 172° — far under 420 ms.
    const flicker = [172, 172, 90, 92, 172, 172];
    const a = feed(counter, flicker);
    assert.equal(a.state.reps, 0);
    assert.equal(a.state.phase, 'up');
    const b = feed(counter, goodRepSequence('squat'), { t0: a.nextT + 1000 });
    assert.equal(b.state.reps, 1);
  });

  it('resets the open rep across a detection gap instead of bridging it', ()=>{
    const counter = createRepCounter('squat');
    // Descend to the bottom, lose tracking for 1.2 s, then return to the top.
    const a = feed(counter, descentFrames('squat', 90));
    assert.equal(a.state.phase, 'down');
    const b = feed(counter, [100, 120, 140, 155, 168, 172], { t0: a.nextT + 1200 });
    assert.equal(b.state.reps, 0, 'the gap broke the rep');
    const c = feed(counter, goodRepSequence('squat'), { t0: b.nextT + 500 });
    assert.equal(c.state.reps, 1);
  });

  it('ignores invalid samples (low visibility / NaN)', ()=>{
    const counter = createRepCounter('squat');
    const a = counter.update({ t: 0, angle: 172 });
    const b = counter.update({ t: 33, angle: NaN });
    const c = counter.update({ t: 66, valid: false, angle: 90 });
    assert.equal(b.reps, 0);
    assert.equal(c.reps, 0);
    assert.equal(a.revision, b.revision);
  });
});

describe('rep counter — form cues', ()=>{
  const cueFor = (mode, aux, opts = {})=>{
    const counter = createRepCounter(mode);
    const { state } = feed(counter, repsSequence(mode, 1, opts), { aux });
    assert.equal(state.reps, 1, `${mode} rep still counts`);
    return state.lastRep.cues;
  };

  it('squat: knee valgus, asymmetry and torso lean cues', ()=>{
    assert.ok(cueFor('squat', { kneeValgus: 0.2 }).some(c=> /Knees caving/.test(c)));
    assert.ok(cueFor('squat', { asymmetry: 32 }).some(c=> /evenly/.test(c)));
    assert.ok(cueFor('squat', { torsoLean: 42 }).some(c=> /Chest up/.test(c)));
    assert.deepEqual(cueFor('squat', { kneeValgus: 0.02, asymmetry: 3, torsoLean: 10 }), []);
  });

  it('push-up: body line and elbow flare cues', ()=>{
    assert.ok(cueFor('pushup', { bodyLine: 130 }).some(c=> /straight line/.test(c)));
    assert.ok(cueFor('pushup', { elbowFlare: 86 }).some(c=> /Elbows flaring/.test(c)));
  });

  it('bench and overhead press: wrist stacking and lean', ()=>{
    assert.ok(cueFor('bench', { wristOffset: 0.18 }).some(c=> /wrists over your elbows/.test(c)));
    assert.ok(cueFor('ohp', { wristOffset: 0.18 }).some(c=> /wrists over shoulders/.test(c)));
    assert.ok(cueFor('ohp', { torsoLean: 22 }).some(c=> /lean back/.test(c)));
  });

  it('deadlift: hips rising before the knees extend', ()=>{
    const counter = createRepCounter('deadlift');
    const angles = goodRepSequence('deadlift');
    const cfg = CAMERA_MODES.deadlift;
    const { state } = feed(counter, angles, {
      aux: (angle)=> angle > 150 && angle < cfg.upAngle ? { kneeAngle: 95 } : { kneeAngle: 165 },
    });
    assert.equal(state.reps, 1);
    assert.ok(state.lastRep.cues.some(c=> /Hips rising first/.test(c)), JSON.stringify(state.lastRep.cues));
  });

  it('pull-up: swinging and lopsided pull', ()=>{
    assert.ok(cueFor('pullup', { torsoLean: 30 }).some(c=> /Stop swinging/.test(c)));
    assert.ok(cueFor('pullup', { asymmetry: 32 }).some(c=> /evenly/.test(c)));
  });

  it('lunge: knee tracking and torso lean', ()=>{
    assert.ok(cueFor('lunge', { kneeValgus: 0.2 }).some(c=> /Front knee caving/.test(c)));
    assert.ok(cueFor('lunge', { torsoLean: 30 }).some(c=> /Stay tall/.test(c)));
  });

  it('fast lowering triggers the tempo cue, controlled lowering does not', ()=>{
    // Tempo now splits at the true turning point, so 0.3 s of descent plus EMA
    // lag measures past the 420 ms fast threshold; 0.15 s stays clearly fast.
    const fast = goodRepSequence('squat', { downSec: 0.15, upSec: 1.6 });
    const counter = createRepCounter('squat');
    const { state } = feed(counter, fast);
    assert.equal(state.reps, 1);
    assert.ok(state.lastRep.cues.some(c=> /Slow the lowering/.test(c)), JSON.stringify(state.lastRep.cues));
    const slow = createRepCounter('squat');
    const slowState = feed(slow, goodRepSequence('squat', { downSec: 2, upSec: 1.5 })).state;
    assert.ok(!slowState.lastRep.cues.some(c=> /Slow the lowering/.test(c)));
  });

  it('live cue appears while the squat is above full depth at the bottom', ()=>{
    const counter = createRepCounter('squat');
    const a = feed(counter, descentFrames('squat', 104));
    assert.equal(a.state.phase, 'down');
    assert.match(a.state.cue, /Go deeper/);
    const b = feed(counter, [100, 98, 96, 94, 92], { t0: a.nextT + 34 });
    assert.equal(b.state.cue, null);
  });
});

describe('rep counter — set detection and controls', ()=>{
  it('starts a set on the first rep and auto-ends it after inactivity', ()=>{
    const counter = createRepCounter('squat');
    const { state, t, nextT } = feed(counter, repsSequence('squat', 4));
    assert.equal(state.setActive, true);
    assert.equal(state.setNumber, 1);
    assert.equal(state.reps, 4);
    assert.ok(Number.isFinite(state.setStartedAt));
    assert.equal(counter.tick(t + 24000).setActive, true, 'still active before 25 s');
    const ended = counter.tick(t + 25001);
    assert.equal(ended.setActive, false);
    assert.equal(ended.sets.length, 1);
    assert.equal(ended.reps, 0);
    assert.equal(ended.sets[0].reps, 4);
    assert.equal(ended.sets[0].autoEnded, true);
    assert.equal(ended.lastEvent.type, 'set-end');
    assert.equal(ended.summary.completedReps, 4);
    assert.equal(ended.summary.setCount, 1);

    // The next rep starts set 2.
    const second = feed(counter, repsSequence('squat', 2), { t0: nextT + 30000 });
    assert.equal(second.state.setActive, true);
    assert.equal(second.state.setNumber, 2);
    assert.equal(second.state.reps, 2);
    assert.equal(second.state.sets.length, 1);
  });

  it('logSet ends the set immediately and returns its summary', ()=>{
    const counter = createRepCounter('squat');
    const { state, nextT } = feed(counter, repsSequence('squat', 3));
    const set = counter.logSet(nextT + 50);
    assert.ok(set);
    assert.equal(set.reps, 3);
    assert.equal(set.autoEnded, false);
    assert.equal(set.fullReps, 3);
    assert.ok(set.avgTempoMs > 2400 && set.avgTempoMs < 3500, `avg tempo ${set.avgTempoMs}`);
    assert.ok(set.avgRomDeg > 70);
    const after = counter.getState();
    assert.equal(after.reps, 0);
    assert.equal(after.setActive, false);
    assert.equal(after.sets.length, 1);
    assert.equal(counter.logSet(nextT + 100), null, 'empty set is not logged');
  });

  it('logSet while at the bottom does not count a phantom rep on the way up', ()=>{
    const counter = createRepCounter('squat');
    const a = feed(counter, repsSequence('squat', 1));
    const b = feed(counter, descentFrames('squat', 92), { t0: a.nextT + 2000 });
    assert.equal(b.state.phase, 'down');
    assert.equal(b.state.reps, 1);
    counter.logSet(b.nextT + 50);
    // Stand up from the bottom after logging — must not start a new rep.
    const c = feed(counter, [100, 120, 145, 165, 172, 172], { t0: b.nextT + 100 });
    assert.equal(c.state.reps, 0);
    assert.equal(c.state.setActive, false);
    // Once back at the top, the next real rep counts.
    const d = feed(counter, goodRepSequence('squat'), { t0: c.nextT + 500 });
    assert.equal(d.state.reps, 1);
  });

  it('resetReps clears the live count but keeps logged sets', ()=>{
    const counter = createRepCounter('squat');
    const a = feed(counter, repsSequence('squat', 2));
    counter.logSet(a.nextT + 10);
    const b = feed(counter, repsSequence('squat', 2), { t0: a.nextT + 1000 });
    assert.equal(b.state.reps, 2);
    assert.equal(b.state.sets.length, 1);
    const reset = counter.resetReps();
    assert.equal(reset.reps, 0);
    assert.equal(reset.setActive, false);
    assert.equal(reset.sets.length, 1);
    assert.equal(reset.phase, 'up');
  });

  it('manual reps add and undo cleanly and respect set boundaries', ()=>{
    const counter = createRepCounter('pushup');
    counter.manualAdd(1000);
    counter.manualAdd(4000);
    counter.manualAdd(7000);
    let state = counter.getState();
    assert.equal(state.reps, 3);
    assert.equal(state.setActive, true);
    assert.equal(state.lastRep.manual, true);
    assert.equal(counter.undoRep(8000), true);
    state = counter.getState();
    assert.equal(state.reps, 2);
    assert.equal(counter.undoRep(8000), true);
    assert.equal(counter.undoRep(8000), true);
    state = counter.getState();
    assert.equal(state.reps, 0);
    assert.equal(state.setActive, false);
    assert.equal(counter.undoRep(8000), false);
  });

  it('a manual rep extends an auto-counted set', ()=>{
    const counter = createRepCounter('squat');
    const a = feed(counter, repsSequence('squat', 2));
    counter.manualAdd(a.nextT + 100);
    const state = counter.getState();
    assert.equal(state.reps, 3);
    assert.equal(state.setActive, true);
    const set = counter.logSet(a.nextT + 200);
    assert.equal(set.reps, 3);
    assert.equal(set.repsDetail.filter(r=> r.manual).length, 1);
  });

  it('removeSet drops one logged set and renumbers the rest', ()=>{
    const counter = createRepCounter('squat');
    const a = feed(counter, repsSequence('squat', 2));
    counter.logSet(a.nextT + 10);
    const b = feed(counter, repsSequence('squat', 4), { t0: a.nextT + 1000 });
    counter.logSet(b.nextT + 10);
    const c = feed(counter, repsSequence('squat', 3), { t0: b.nextT + 1000 });
    counter.logSet(c.nextT + 10);
    assert.equal(counter.getState().sets.length, 3);
    assert.equal(counter.removeSet(0), true);
    const state = counter.getState();
    assert.equal(state.sets.length, 2);
    assert.deepEqual(state.sets.map(s=> s.reps), [4, 3]);
    assert.deepEqual(state.sets.map(s=> s.index), [1, 2]);
    assert.equal(counter.removeSet(5), false);
    assert.equal(counter.removeSet(-1), false);
  });

  it('reset clears sets, reps and history', ()=>{
    const counter = createRepCounter('squat');
    const a = feed(counter, repsSequence('squat', 2));
    counter.logSet(a.nextT + 10);
    counter.reset();
    const state = counter.getState();
    assert.equal(state.reps, 0);
    assert.equal(state.sets.length, 0);
    assert.equal(state.repPulse, 0);
    assert.equal(state.summary.totalReps, 0);
  });

  it('revision only changes on meaningful events', ()=>{
    const counter = createRepCounter('squat');
    const a = counter.update({ t: 0, angle: 172 });
    const b = counter.update({ t: 33, angle: 170 });
    assert.equal(a.revision, b.revision);
    const c = feed(counter, goodRepSequence('squat', 1), { t0: 100 });
    assert.ok(c.state.revision > a.revision);
  });

  it('throws on an unknown exercise', ()=>{
    assert.throws(()=> createRepCounter('burpee'), /Unknown camera exercise/);
  });
});

// ── cameraLog — workout-log payload ─────────────────────────────────────────

describe('cameraLog — logging into the Arise workout log', ()=>{
  const startedAt = '2026-12-29T09:00:00.000Z';
  const finishedAt = '2026-12-29T09:12:30.000Z';

  function loggedSets(){
    const counter = createRepCounter('squat');
    const a = feed(counter, repsSequence('squat', 5), { t0: 0 });
    const first = counter.logSet(a.nextT + 100);
    const b = feed(counter, repsSequence('squat', 5), { t0: a.nextT + 60000 });
    const second = counter.logSet(b.nextT + 100);
    return [first, second];
  }

  it('computes estimated volume as reps × load', ()=>{
    assert.equal(cameraVolumeKg([{ reps: 10 }, { reps: 8 }], 40), 720);
    assert.equal(cameraVolumeKg([{ reps: 10 }], 0), 0);
    assert.equal(cameraVolumeKg([{ reps: 10 }], 'bodyweight'), 0);
    assert.equal(cameraVolumeKg([], 40), 0);
    assert.equal(totalReps([{ reps: 10 }, { reps: 8 }]), 18);
    assert.equal(formatTempo(3200), '3.2 s');
    assert.equal(formatTempo(null), '—');
    assert.equal(formatRom(82.4), '82°');
    assert.equal(formatRom(null), '—');
  });

  it('builds a valid Arise session payload with sets, tempo, ROM and volume', ()=>{
    const sets = loggedSets();
    const payload = buildCameraSessionPayload({
      modeId: 'squat',
      exerciseId: 'bodyweight-squat',
      sets,
      weightKg: 20,
      startedAt,
      finishedAt,
      availableEquipment: ['bodyweight', 'dumbbells'],
      id: 'camera-test-1',
    });
    assert.ok(payload);
    assert.equal(payload.id, 'camera-test-1');
    assert.equal(payload.title, 'Camera Coach · Bodyweight Squat');
    assert.equal(payload.mode, 'camera');
    assert.equal(payload.durationMinutes, 13);
    assert.equal(payload.blocks.length, 1);
    assert.equal(payload.blocks[0].exerciseId, 'bodyweight-squat');
    assert.equal(payload.blocks[0].sets.length, 2);
    assert.equal(payload.blocks[0].sets[0].reps, '5');
    assert.equal(payload.blocks[0].sets[0].weightKg, '20');
    assert.equal(payload.blocks[0].sets[0].completed, true);
    assert.match(payload.blocks[0].sets[0].tempo, /^\d+\.\ds$/);
    assert.match(payload.blocks[0].sets[0].rom, /^\d+°$/);
    assert.match(payload.note, /auto-counted 10 reps across 2 sets/);

    const parsed = sessionSchema.safeParse(payload);
    assert.equal(parsed.success, true, JSON.stringify(parsed.error || ''));

    // It flows through the same completion workflow as a runner save.
    const store = { version: STORE_SCHEMA_VERSION, history: [], eventHistory: [] };
    const result = completeWorkout({ store, payload });
    assert.equal(result.history.length, 1);
    assert.equal(result.history[0].blocks[0].sets.length, 2);
    assert.equal(result.summary.savedSets, 2);
  });

  it('leaves bodyweight load blank and returns null for empty or unknown input', ()=>{
    const sets = loggedSets();
    const bodyweight = buildCameraSessionPayload({ modeId: 'squat', exerciseId: 'bodyweight-squat', sets, weightKg: 0, startedAt, finishedAt });
    assert.equal(bodyweight.blocks[0].sets[0].weightKg, '');
    assert.equal(buildCameraSessionPayload({ modeId: 'squat', exerciseId: 'bodyweight-squat', sets: [], startedAt, finishedAt }), null);
    assert.equal(buildCameraSessionPayload({ modeId: 'squat', exerciseId: 'not-a-lift', sets, startedAt, finishedAt }), null);
    assert.equal(buildCameraSessionPayload({ modeId: 'squat', exerciseId: 'bodyweight-squat', sets: [{ reps: 0 }], startedAt, finishedAt }), null);
  });

  it('handles sets with no tempo data (manual reps)', ()=>{
    const payload = buildCameraSessionPayload({
      modeId: 'pushup',
      exerciseId: 'push-up',
      sets: [{ reps: 12, avgTempoMs: null, avgRomDeg: null, avgEccentricMs: null, avgConcentricMs: null, fullReps: 0, shallowReps: 0, halfReps: 0, cues: {}, repsDetail: [] }],
      weightKg: 0,
      startedAt,
      finishedAt,
    });
    assert.equal(payload.blocks[0].sets[0].tempo, null);
    assert.equal(payload.blocks[0].sets[0].rom, null);
    assert.equal(payload.blocks[0].sets[0].reps, '12');
  });

  it('lastLoadForExercise returns the most recent non-zero load and skips failed sets', ()=>{
    const history = [
      { blocks: [{ exerciseId: 'barbell-squat', sets: [{ reps: '5', weightKg: '60' }] }] },
      { blocks: [{ exerciseId: 'barbell-squat', sets: [{ reps: '5', weightKg: '70' }, { reps: '3', weightKg: '90', failed: true }] }] },
      { blocks: [{ exerciseId: 'bench-press', sets: [{ reps: '5', weightKg: '50' }] }] },
    ];
    assert.equal(lastLoadForExercise(history, 'barbell-squat'), 70);
    assert.equal(lastLoadForExercise(history, 'bench-press'), 50);
    assert.equal(lastLoadForExercise(history, 'deadlift'), null);
    assert.equal(lastLoadForExercise([], 'squat'), null);
  });

  it('maps muscle keys to readable labels', ()=>{
    assert.deepEqual(muscleLabels(['quads', 'glutes', 'lowerBack']), ['Quads', 'Glutes', 'Lower back']);
    assert.deepEqual(muscleLabels(['unknown']), ['unknown']);
  });
});
