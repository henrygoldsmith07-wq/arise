// poseMetrics.js — MediaPipe Pose (BlazePose 33-point) → exercise angles and
// form signals. Pure geometry: no DOM, no ML, no storage — unit-tested with
// synthetic landmarks.
//
// MediaPipe's landmark indices (x/y normalised to the frame, z relative depth,
// visibility 0–1). Only the joints the rep counter actually reads are named.
export const LM = Object.freeze({
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
});

// Body-only skeleton for the live overlay (face points are omitted on purpose:
// nothing in the rep counter needs them and a cleaner overlay reads better).
export const SKELETON_EDGES = Object.freeze([
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32],
]);

export const POSE_LANDMARK_COUNT = 33;

export function isVisible(point, minVisibility = 0.5){
  if(!point || typeof point !== 'object') return false;
  if(!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  if(point.visibility == null) return true;
  return point.visibility >= minVisibility;
}

export function midpoint(a, b){
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Angle ABC at vertex b in degrees (0–180). Returns NaN for degenerate input. */
/** MediaPipe landmarks are normalized per axis (0-1 of the frame width and
 * height). Angles and ratios need equal-scale units, so scale into pixel space. */
export function scaleLandmarks(landmarks, width, height){
  if(!Array.isArray(landmarks)) return [];
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  return landmarks.map((point)=> (point ? { ...point, x: point.x * w, y: point.y * h } : point));
}

export function angleAt(a, b, c){
  if(!a || !b || !c) return NaN;
  if(![a.x, a.y, b.x, b.y, c.x, c.y].every(Number.isFinite)) return NaN;
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const lu = Math.hypot(ux, uy);
  const lv = Math.hypot(vx, vy);
  if(lu < 1e-9 || lv < 1e-9) return NaN;
  const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Lean of the torso line from vertical, in degrees (0 = upright). */
export function leanFromVertical(top, bottom){
  if(!top || !bottom) return NaN;
  if(![top.x, top.y, bottom.x, bottom.y].every(Number.isFinite)) return NaN;
  const dx = Math.abs(top.x - bottom.x);
  const dy = Math.abs(bottom.y - top.y);
  if(dx < 1e-9 && dy < 1e-9) return NaN;
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

function mean(values){
  const finite = values.filter(Number.isFinite);
  if(!finite.length) return NaN;
  return finite.reduce((a, b)=> a + b, 0) / finite.length;
}

function pickMidpoint(landmarks, leftIndex, rightIndex, minVisibility){
  const left = landmarks[leftIndex];
  const right = landmarks[rightIndex];
  const leftOk = isVisible(left, minVisibility);
  const rightOk = isVisible(right, minVisibility);
  if(leftOk && rightOk) return midpoint(left, right);
  if(leftOk) return left;
  if(rightOk) return right;
  return null;
}

// Inward collapse of the knee toward the body's midline, as a fraction of hip
// width. Positive means the knee has drifted inside the hip–ankle line.
function valgusRatio(hip, knee, ankle, centerX, bodyWidth){
  if(!hip || !knee || !ankle) return NaN;
  if(![hip.x, knee.x, ankle.x, centerX, bodyWidth].every(Number.isFinite)) return NaN;
  const dir = Math.sign(centerX - hip.x);
  if(dir === 0) return NaN;
  const midX = (hip.x + ankle.x) / 2;
  return ((knee.x - midX) * dir) / Math.max(bodyWidth, 0.05);
}

function elbowFlareAngle(shoulder, elbow, hip){
  if(!shoulder || !elbow || !hip) return NaN;
  return angleAt(elbow, shoulder, hip);
}

/**
 * Extract the primary joint angle and the form signals the rep counter uses
 * for one camera exercise from a single pose frame.
 *
 * Returns { valid, primary, left, right, aux } — `valid` is false when the
 * joints needed for the primary angle are not visible enough to trust.
 */
export function frameMetrics(modeId, landmarks, { minVisibility = 0.5 } = {}){
  if(!Array.isArray(landmarks) || landmarks.length < POSE_LANDMARK_COUNT){
    return { valid: false, reason: 'no-pose', primary: NaN, left: NaN, right: NaN, aux: {} };
  }
  const p = (i)=> landmarks[i];
  const vis = (i)=> isVisible(landmarks[i], minVisibility);

  const kneeL = vis(LM.LEFT_HIP) && vis(LM.LEFT_KNEE) && vis(LM.LEFT_ANKLE)
    ? angleAt(p(LM.LEFT_HIP), p(LM.LEFT_KNEE), p(LM.LEFT_ANKLE)) : NaN;
  const kneeR = vis(LM.RIGHT_HIP) && vis(LM.RIGHT_KNEE) && vis(LM.RIGHT_ANKLE)
    ? angleAt(p(LM.RIGHT_HIP), p(LM.RIGHT_KNEE), p(LM.RIGHT_ANKLE)) : NaN;
  const elbowL = vis(LM.LEFT_SHOULDER) && vis(LM.LEFT_ELBOW) && vis(LM.LEFT_WRIST)
    ? angleAt(p(LM.LEFT_SHOULDER), p(LM.LEFT_ELBOW), p(LM.LEFT_WRIST)) : NaN;
  const elbowR = vis(LM.RIGHT_SHOULDER) && vis(LM.RIGHT_ELBOW) && vis(LM.RIGHT_WRIST)
    ? angleAt(p(LM.RIGHT_SHOULDER), p(LM.RIGHT_ELBOW), p(LM.RIGHT_WRIST)) : NaN;
  const hipL = vis(LM.LEFT_SHOULDER) && vis(LM.LEFT_HIP) && vis(LM.LEFT_KNEE)
    ? angleAt(p(LM.LEFT_SHOULDER), p(LM.LEFT_HIP), p(LM.LEFT_KNEE)) : NaN;
  const hipR = vis(LM.RIGHT_SHOULDER) && vis(LM.RIGHT_HIP) && vis(LM.RIGHT_KNEE)
    ? angleAt(p(LM.RIGHT_SHOULDER), p(LM.RIGHT_HIP), p(LM.RIGHT_KNEE)) : NaN;

  const shoulderMid = pickMidpoint(landmarks, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, minVisibility);
  const hipMid = pickMidpoint(landmarks, LM.LEFT_HIP, LM.RIGHT_HIP, minVisibility);
  const ankleMid = pickMidpoint(landmarks, LM.LEFT_ANKLE, LM.RIGHT_ANKLE, minVisibility);
  const torsoLean = shoulderMid && hipMid ? leanFromVertical(shoulderMid, hipMid) : NaN;
  const bodyLine = shoulderMid && hipMid && ankleMid ? angleAt(shoulderMid, hipMid, ankleMid) : NaN;
  const hipWidth = vis(LM.LEFT_HIP) && vis(LM.RIGHT_HIP)
    ? Math.abs(p(LM.LEFT_HIP).x - p(LM.RIGHT_HIP).x) : NaN;
  const shoulderWidth = vis(LM.LEFT_SHOULDER) && vis(LM.RIGHT_SHOULDER)
    ? Math.abs(p(LM.LEFT_SHOULDER).x - p(LM.RIGHT_SHOULDER).x) : NaN;
  const bodyWidth = Number.isFinite(hipWidth) && hipWidth > 0.02 ? hipWidth : shoulderWidth;
  const centerX = hipMid?.x ?? shoulderMid?.x ?? NaN;
  // Knee tracking only reads from a roughly front-on view: from the side the
  // knees travel forward in x, which would look like inward collapse. Hip width
  // relative to torso length separates the two views (front ≈ 0.45–0.6, side
  // ≈ 0.05–0.2).
  const torsoLength = shoulderMid && hipMid
    ? Math.hypot(shoulderMid.x - hipMid.x, shoulderMid.y - hipMid.y) : NaN;
  const frontFacing = Number.isFinite(hipWidth) && Number.isFinite(torsoLength)
    && torsoLength > 0.01 && hipWidth >= torsoLength * 0.35;

  const valgusL = frontFacing && vis(LM.LEFT_HIP) && vis(LM.LEFT_KNEE) && vis(LM.LEFT_ANKLE)
    ? valgusRatio(p(LM.LEFT_HIP), p(LM.LEFT_KNEE), p(LM.LEFT_ANKLE), centerX, bodyWidth) : NaN;
  const valgusR = frontFacing && vis(LM.RIGHT_HIP) && vis(LM.RIGHT_KNEE) && vis(LM.RIGHT_ANKLE)
    ? valgusRatio(p(LM.RIGHT_HIP), p(LM.RIGHT_KNEE), p(LM.RIGHT_ANKLE), centerX, bodyWidth) : NaN;

  const elbowFlareL = vis(LM.LEFT_SHOULDER) && vis(LM.LEFT_ELBOW) && vis(LM.LEFT_HIP)
    ? elbowFlareAngle(p(LM.LEFT_SHOULDER), p(LM.LEFT_ELBOW), p(LM.LEFT_HIP)) : NaN;
  const elbowFlareR = vis(LM.RIGHT_SHOULDER) && vis(LM.RIGHT_ELBOW) && vis(LM.RIGHT_HIP)
    ? elbowFlareAngle(p(LM.RIGHT_SHOULDER), p(LM.RIGHT_ELBOW), p(LM.RIGHT_HIP)) : NaN;

  const wristElbowL = vis(LM.LEFT_WRIST) && vis(LM.LEFT_ELBOW)
    ? Math.abs(p(LM.LEFT_WRIST).x - p(LM.LEFT_ELBOW).x) : NaN;
  const wristElbowR = vis(LM.RIGHT_WRIST) && vis(LM.RIGHT_ELBOW)
    ? Math.abs(p(LM.RIGHT_WRIST).x - p(LM.RIGHT_ELBOW).x) : NaN;
  const wristShoulderL = vis(LM.LEFT_WRIST) && vis(LM.LEFT_SHOULDER)
    ? Math.abs(p(LM.LEFT_WRIST).x - p(LM.LEFT_SHOULDER).x) : NaN;
  const wristShoulderR = vis(LM.RIGHT_WRIST) && vis(LM.RIGHT_SHOULDER)
    ? Math.abs(p(LM.RIGHT_WRIST).x - p(LM.RIGHT_SHOULDER).x) : NaN;

  const asym = (a, b)=> (Number.isFinite(a) && Number.isFinite(b)) ? Math.abs(a - b) : NaN;

  let primary = NaN;
  let left = NaN;
  let right = NaN;
  let aux = {};

  switch(modeId){
    case 'squat':
      left = kneeL; right = kneeR; primary = mean([kneeL, kneeR]);
      aux = {
        kneeValgus: Math.max(0, valgusL || 0, valgusR || 0),
        torsoLean,
        hipAngle: mean([hipL, hipR]),
        asymmetry: asym(kneeL, kneeR),
      };
      break;
    case 'bench':
      left = elbowL; right = elbowR; primary = mean([elbowL, elbowR]);
      aux = {
        wristOffset: mean([wristElbowL, wristElbowR]),
        torsoLean,
        asymmetry: asym(elbowL, elbowR),
      };
      break;
    case 'pushup':
      left = elbowL; right = elbowR; primary = mean([elbowL, elbowR]);
      aux = {
        bodyLine,
        elbowFlare: mean([elbowFlareL, elbowFlareR]),
        torsoLean,
        asymmetry: asym(elbowL, elbowR),
      };
      break;
    case 'deadlift':
      left = hipL; right = hipR; primary = mean([hipL, hipR]);
      aux = {
        kneeAngle: mean([kneeL, kneeR]),
        torsoLean,
        asymmetry: asym(hipL, hipR),
      };
      break;
    case 'ohp':
      left = elbowL; right = elbowR; primary = mean([elbowL, elbowR]);
      aux = {
        wristOffset: mean([wristShoulderL, wristShoulderR]),
        torsoLean,
        asymmetry: asym(elbowL, elbowR),
      };
      break;
    case 'pullup':
      left = elbowL; right = elbowR; primary = mean([elbowL, elbowR]);
      aux = {
        torsoLean,
        asymmetry: asym(elbowL, elbowR),
      };
      break;
    case 'lunge': {
      const knees = [kneeL, kneeR].filter(Number.isFinite);
      primary = knees.length ? Math.min(...knees) : NaN;
      left = kneeL; right = kneeR;
      const workingLeft = Number.isFinite(kneeL) && (!Number.isFinite(kneeR) || kneeL <= kneeR);
      aux = {
        kneeValgus: Math.max(0, (workingLeft ? valgusL : valgusR) || 0),
        torsoLean,
      };
      break;
    }
    default:
      return { valid: false, reason: 'unknown-mode', primary: NaN, left: NaN, right: NaN, aux: {} };
  }

  if(!Number.isFinite(primary)) return { valid: false, reason: 'low-visibility', primary: NaN, left, right, aux };
  return { valid: true, primary, left, right, aux };
}
