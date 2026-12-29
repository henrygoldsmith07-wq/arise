// poseDetector.js — on-device pose landmarks for Camera Coach.
//
// MediaPipe Pose Landmarker (BlazePose 33-point, Apache-2.0) runs locally in
// WebAssembly from assets shipped with the app under public/pose/:
//   pose/vision_bundle.mjs            MediaPipe Tasks Vision JS (lazy import)
//   pose/wasm/vision_wasm_*.{js,wasm} WASM runtime (SIMD + non-SIMD fallback)
//   pose/pose_landmarker_lite.task    Pose Landmarker lite model
//
// Nothing here records, uploads or transmits video: frames go straight from
// the <video> element into the local model, and only joint angles leave this
// module. The static assets are same-origin and cached by the service worker
// after the first use, so the coach also works offline.

const ASSET_DIR = 'pose/';

function assetUrl(relative){
  return new URL(`${ASSET_DIR}${relative}`, document.baseURI).href;
}

export function poseAssetUrls(){
  return {
    module: assetUrl('vision_bundle.mjs'),
    wasmBase: assetUrl('wasm'),
    model: assetUrl('pose_landmarker_lite.task'),
  };
}

let modulePromise = null;

function loadVisionModule(){
  if(!modulePromise){
    modulePromise = import(/* @vite-ignore */ poseAssetUrls().module);
  }
  return modulePromise;
}

/** Is camera capture possible in this browser/context? */
export function cameraSupport(){
  if(typeof navigator === 'undefined') return { supported: false, reason: 'unsupported' };
  if(typeof window !== 'undefined' && window.isSecureContext === false) return { supported: false, reason: 'insecure' };
  if(!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function'){
    return { supported: false, reason: 'unsupported' };
  }
  return { supported: true, reason: null };
}

/**
 * Load the self-hosted pose model. Tries the GPU delegate first and falls
 * back to CPU (headless browsers, older GPUs, locked-down drivers).
 */
export async function loadPoseLandmarker({ onStatus } = {}){
  onStatus?.('Loading pose model');
  const vision = await loadVisionModule();
  const { wasmBase, model } = poseAssetUrls();
  const fileset = await vision.FilesetResolver.forVisionTasks(wasmBase);
  const baseOptions = { modelAssetPath: model, delegate: 'GPU' };
  const options = {
    baseOptions,
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
  try{
    return await vision.PoseLandmarker.createFromOptions(fileset, options);
  }catch(err){
    return await vision.PoseLandmarker.createFromOptions(fileset, {
      ...options,
      baseOptions: { modelAssetPath: model, delegate: 'CPU' },
    });
  }
}

/** Run one video frame through the local model; returns 33 landmarks or null. */
export function detectPose(landmarker, video, timestampMs){
  const result = landmarker.detectForVideo(video, timestampMs);
  const landmarks = result?.landmarks?.[0];
  return Array.isArray(landmarks) && landmarks.length >= 33 ? landmarks : null;
}

export async function requestCameraStream({ width = 640, height = 480 } = {}){
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: 'user',
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: 30, max: 30 },
    },
  });
}

export function stopCameraStream(stream){
  try{
    for(const track of stream?.getTracks?.() || []) track.stop();
  }catch{}
}

export function cameraErrorMessage(err){
  const name = err?.name || '';
  if(name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError'){
    return 'Camera permission was denied. You can still count reps manually.';
  }
  if(name === 'NotFoundError' || name === 'DevicesNotFoundError'){
    return 'No camera was found on this device. Manual counting still works.';
  }
  if(name === 'NotReadableError' || name === 'TrackStartError'){
    return 'The camera is busy in another app. Close it, or count manually.';
  }
  if(name === 'OverconstrainedError'){
    return 'The camera could not match the requested video size. Try again, or count manually.';
  }
  return 'The camera could not start. You can still count reps manually.';
}
