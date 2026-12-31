import { useCallback, useEffect, useRef, useState } from 'react';
import { EXERCISE_BY_ID } from '../lib/data.js';
import { CAMERA_MODES, CAMERA_MODE_IDS, createRepCounter } from '../lib/repCounter.js';
import { frameMetrics, SKELETON_EDGES, scaleLandmarks } from '../lib/poseMetrics.js';
import {
  cameraErrorMessage, cameraSupport, detectPose, loadPoseLandmarker,
  requestCameraStream, stopCameraStream,
} from '../lib/poseDetector.js';
import {
  buildCameraSessionPayload, cameraVolumeKg, formatRom, formatTempo,
  lastLoadForExercise, totalReps,
} from '../lib/cameraLog.js';
import { announce, useDialogA11y } from '../lib/a11y.js';
import MuscleBody from './MuscleBody.jsx';

function prefillWeight(store, exerciseId){
  const kg = lastLoadForExercise(store?.history || [], exerciseId);
  return kg ? String(kg) : '';
}

function cleanLoadInput(value){
  const cleaned = String(value).replace(/[^\d.]/g, '');
  const parts = cleaned.split('.');
  return parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}` : parts[0];
}

function drawOverlay(canvas, ctx, landmarks, width, height, active){
  if(!ctx) return;
  if(canvas.width !== width) canvas.width = width;
  if(canvas.height !== height) canvas.height = height;
  ctx.clearRect(0, 0, width, height);
  if(!landmarks) return;
  ctx.lineWidth = Math.max(2, width / 220);
  ctx.lineCap = 'round';
  ctx.strokeStyle = active ? 'rgba(230, 180, 92, 0.92)' : 'rgba(233, 226, 214, 0.5)';
  for(const [a, b] of SKELETON_EDGES){
    const pa = landmarks[a];
    const pb = landmarks[b];
    if(!pa || !pb) continue;
    if((pa.visibility ?? 1) < 0.35 || (pb.visibility ?? 1) < 0.35) continue;
    ctx.beginPath();
    ctx.moveTo(pa.x * width, pa.y * height);
    ctx.lineTo(pb.x * width, pb.y * height);
    ctx.stroke();
  }
  ctx.fillStyle = active ? '#e6b45c' : 'rgba(233, 226, 214, 0.55)';
  const joints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  const radius = Math.max(3, width / 160);
  for(const index of joints){
    const point = landmarks[index];
    if(!point || (point.visibility ?? 1) < 0.35) continue;
    ctx.beginPath();
    ctx.arc(point.x * width, point.y * height, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

export default function CameraCoach({ store, onClose, onSaveSession }){
  const [mode, setMode] = useState('squat');
  const [exerciseId, setExerciseId] = useState(CAMERA_MODES.squat.defaultExerciseId);
  const [weightInput, setWeightInput] = useState(()=> prefillWeight(store, CAMERA_MODES.squat.defaultExerciseId));
  const [cameraState, setCameraState] = useState('idle');
  const [cameraError, setCameraError] = useState(null);
  const [manual, setManual] = useState(false);
  const [modelStatus, setModelStatus] = useState('Loading pose model');
  const [poseSeen, setPoseSeen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [notice, setNotice] = useState(null);

  const counterRef = useRef(null);
  if(!counterRef.current) counterRef.current = createRepCounter('squat');
  const [snapshot, setSnapshot] = useState(()=> counterRef.current.getState());
  const snapshotRef = useRef(snapshot);
  const handledEventRef = useRef(null);
  const [summarySet, setSummarySet] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const angleRef = useRef(null);
  const streamRef = useRef(null);
  const landmarkerRef = useRef(null);
  const flowRef = useRef(0);
  const mountedRef = useRef(true);
  const poseSeenRef = useRef(false);
  const lastPoseAtRef = useRef(0);
  const sessionStartRef = useRef(Date.now());
  const savedRef = useRef(false);

  const cfg = CAMERA_MODES[mode];

  const applyCounterState = useCallback((next)=>{
    if(!next) return;
    const prev = snapshotRef.current;
    if(next.revision === prev.revision) return;
    snapshotRef.current = next;
    setSnapshot(next);
    const event = next.lastEvent;
    if(event && event !== handledEventRef.current){
      handledEventRef.current = event;
      if(event.type === 'rep'){
        setSummarySet(null);
        announce(`Rep ${next.reps}`, { key: 'rep' });
      } else if(event.type === 'half-rep') announce('Half rep, not counted', { key: 'cue' });
      else if(event.type === 'set-end'){
        setSummarySet(event.set);
        announce(`Set ${event.set.index} logged, ${event.set.reps} reps`, { key: 'set' });
      }
    }
  }, []);

  const requestClose = useCallback(()=>{
    const live = snapshotRef.current;
    if((live.sets.length > 0 || live.reps > 0) && !savedRef.current){
      setConfirmClose(true);
      return;
    }
    onClose();
  }, [onClose]);

  const { rootRef, closeRef, trapTab } = useDialogA11y({ active: true, onClose: requestClose });

  // Stop camera, release the model and abort any in-flight permission flow on
  // unmount. The model close frees the WASM/GPU memory for the next visit.
  useEffect(()=>{
    mountedRef.current = true;
    return ()=>{
      mountedRef.current = false;
      flowRef.current = -1;
      stopCameraStream(streamRef.current);
      streamRef.current = null;
      try{ landmarkerRef.current?.close?.(); }catch{}
      landmarkerRef.current = null;
    };
  }, []);

  // Permission → stream → model. Runs only after the stage has mounted (the
  // <video> element exists by the time this effect fires).
  useEffect(()=>{
    if(cameraState !== 'requesting') return;
    const token = flowRef.current + 1;
    flowRef.current = token;
    (async ()=>{
      let stream;
      try{
        stream = await requestCameraStream();
      }catch(err){
        if(flowRef.current !== token || !mountedRef.current) return;
        setCameraState('error');
        setManual(true);
        setCameraError(cameraErrorMessage(err));
        return;
      }
      if(flowRef.current !== token || !mountedRef.current){
        stopCameraStream(stream);
        return;
      }
      streamRef.current = stream;
      setManual(false);
      setCameraState('loading');
      try{
        const video = videoRef.current;
        if(!video) throw new Error('No video element');
        video.srcObject = stream;
        try{ await video.play(); }catch{}
        let landmarker = landmarkerRef.current;
        if(!landmarker){
          setModelStatus('Loading pose model');
          landmarker = await loadPoseLandmarker({ onStatus: setModelStatus });
          if(flowRef.current !== token || !mountedRef.current){
            try{ landmarker?.close?.(); }catch{}
            return;
          }
          landmarkerRef.current = landmarker;
        }
        if(flowRef.current !== token || !mountedRef.current) return;
        setCameraState('ready');
      }catch(err){
        stopCameraStream(stream);
        streamRef.current = null;
        if(flowRef.current !== token || !mountedRef.current) return;
        setCameraState('error');
        setManual(true);
        setCameraError('The pose model could not load. It downloads once (about 15 MB) from this site — check your connection, or count manually.');
      }
    })();
  }, [cameraState]);

  // Frame loop: detect at most ~20 fps on new video frames, draw the skeleton
  // overlay, feed joint angles to the rep counter. Everything stays in memory.
  useEffect(()=>{
    if(cameraState !== 'ready' || manual) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const landmarker = landmarkerRef.current;
    if(!video || !canvas || !landmarker) return;
    const ctx = canvas.getContext('2d');
    let raf = 0;
    let stopped = false;
    let lastDetect = 0;
    let lastVideoTime = -1;
    const loop = ()=>{
      if(stopped) return;
      const now = performance.now();
      if(now - lastDetect >= 45 && video.readyState >= 2 && video.currentTime !== lastVideoTime){
        lastVideoTime = video.currentTime;
        lastDetect = now;
        let landmarks = null;
        try{ landmarks = detectPose(landmarker, video, now); }catch{ landmarks = null; }
        const counter = counterRef.current;
        const width = video.videoWidth || 640;
        const height = video.videoHeight || 480;
        if(landmarks){
          lastPoseAtRef.current = now;
          if(!poseSeenRef.current){
            poseSeenRef.current = true;
            setPoseSeen(true);
          }
          const metrics = frameMetrics(mode, scaleLandmarks(landmarks, width, height));
          drawOverlay(canvas, ctx, landmarks, width, height, metrics.valid);
          if(angleRef.current) angleRef.current.textContent = metrics.valid ? `${Math.round(metrics.primary)}°` : '—';
          applyCounterState(counter.update({ t: now, angle: metrics.primary, aux: metrics.aux, valid: metrics.valid }));
        } else {
          if(poseSeenRef.current && now - lastPoseAtRef.current > 1500){
            poseSeenRef.current = false;
            setPoseSeen(false);
            if(angleRef.current) angleRef.current.textContent = '—';
          }
          drawOverlay(canvas, ctx, null, width, height, false);
          applyCounterState(counter.tick(now));
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return ()=>{
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, [cameraState, manual, mode, applyCounterState]);

  // Without the camera loop (manual mode, explainer), a one-second tick still
  // lets set detection end an idle set.
  useEffect(()=>{
    if(cameraState === 'ready' && !manual) return;
    const id = setInterval(()=>{ applyCounterState(counterRef.current.tick(performance.now())); }, 1000);
    return ()=> clearInterval(id);
  }, [cameraState, manual, applyCounterState]);

  const stopCamera = useCallback(()=>{
    flowRef.current += 1;
    stopCameraStream(streamRef.current);
    streamRef.current = null;
    if(videoRef.current) videoRef.current.srcObject = null;
    poseSeenRef.current = false;
    setPoseSeen(false);
  }, []);

  const chooseManual = useCallback(()=>{
    stopCamera();
    setManual(true);
    setCameraState('idle');
    setCameraError(null);
  }, [stopCamera]);

  const startCamera = useCallback(()=>{
    setCameraError(null);
    setSaveError(null);
    setManual(false);
    setCameraState('requesting');
  }, []);

  const selectMode = useCallback((nextMode)=>{
    if(nextMode === mode) return;
    const live = snapshotRef.current;
    if(live.sets.length > 0 || live.reps > 0){
      setNotice('Finish this workout to switch exercise.');
      return;
    }
    const nextCfg = CAMERA_MODES[nextMode];
    setMode(nextMode);
    setExerciseId(nextCfg.defaultExerciseId);
    setWeightInput(prefillWeight(store, nextCfg.defaultExerciseId));
    counterRef.current = createRepCounter(nextMode);
    snapshotRef.current = counterRef.current.getState();
    handledEventRef.current = null;
    setSnapshot(snapshotRef.current);
    setSummarySet(null);
    setNotice(null);
    announce(`${nextCfg.label} selected`, { key: 'mode' });
  }, [mode, store]);

  const selectExercise = useCallback((id)=>{
    const live = snapshotRef.current;
    if(live.sets.length > 0 || live.reps > 0) return;
    setExerciseId(id);
    setWeightInput(prefillWeight(store, id));
  }, [store]);

  const manualAdd = useCallback(()=>{
    counterRef.current.manualAdd(performance.now());
    setSummarySet(null);
    applyCounterState(counterRef.current.getState());
  }, [applyCounterState]);

  const undoRep = useCallback(()=>{
    counterRef.current.undoRep(performance.now());
    applyCounterState(counterRef.current.getState());
  }, [applyCounterState]);

  const resetReps = useCallback(()=>{
    counterRef.current.resetReps();
    applyCounterState(counterRef.current.getState());
  }, [applyCounterState]);

  const logReps = useCallback(()=>{
    counterRef.current.logSet(performance.now());
    applyCounterState(counterRef.current.getState());
    setSummarySet(null);
  }, [applyCounterState]);

  const logSet = useCallback(()=>{
    counterRef.current.logSet(performance.now());
    applyCounterState(counterRef.current.getState());
  }, [applyCounterState]);

  const removeSet = useCallback((index)=>{
    counterRef.current.removeSet(index);
    setSummarySet(null);
    applyCounterState(counterRef.current.getState());
  }, [applyCounterState]);

  const handleFinish = useCallback(async ()=>{
    if(saving) return;
    const live = snapshotRef.current;
    if(live.sets.length === 0 && live.reps === 0) return;
    if(live.reps > 0){
      counterRef.current.logSet(performance.now());
      applyCounterState(counterRef.current.getState());
    }
    const sets = counterRef.current.getState().sets;
    setSaving(true);
    setSaveError(null);
    const nowISO = new Date().toISOString();
    const payload = buildCameraSessionPayload({
      modeId: mode,
      exerciseId,
      sets,
      weightKg: weightInput,
      startedAt: new Date(sessionStartRef.current).toISOString(),
      finishedAt: nowISO,
      availableEquipment: store?.onboarding?.equipment || [],
    });
    if(!payload){
      setSaving(false);
      return;
    }
    const ok = await onSaveSession(payload);
    setSaving(false);
    if(ok){
      savedRef.current = true;
      onClose();
    } else {
      setSaveError('Workout not saved — your sets are still here. Try again.');
    }
  }, [saving, mode, exerciseId, weightInput, store, onSaveSession, onClose, applyCounterState]);

  const showExplainer = cameraState === 'idle' && !manual;
  const showCameraStage = !manual && (cameraState === 'requesting' || cameraState === 'loading' || cameraState === 'ready');
  const showManualStage = manual;
  const showStats = showCameraStage || showManualStage;
  const support = cameraSupport();

  let prompt;
  if(summarySet) prompt = cfg.prompts.rest;
  else if(cameraState === 'requesting') prompt = 'Allow camera access in your browser prompt to start.';
  else if(cameraState === 'loading') prompt = `${modelStatus}…`;
  else if(cameraState === 'ready' && !poseSeen) prompt = 'Step into frame — whole body visible, 2–3 m back.';
  else if(snapshot.cue) prompt = snapshot.cue;
  else if(snapshot.setActive) prompt = cfg.prompts.active;
  else if(snapshot.sets.length > 0) prompt = cfg.prompts.rest;
  else prompt = cfg.prompts.ready;

  const lastRep = snapshot.lastRep;
  const volumeKg = cameraVolumeKg(snapshot.sets, weightInput);
  const repsLogged = totalReps(snapshot.sets);
  const summaryDepthKnown = summarySet ? (summarySet.fullReps + summarySet.shallowReps) > 0 : false;

  return (
    <div
      ref={rootRef}
      onKeyDown={trapTab}
      role="dialog"
      aria-modal="true"
      aria-label="Camera Coach"
      data-testid="camera-coach"
      className="fixed inset-0 z-40 flex flex-col bg-bg pt-[env(safe-area-inset-top)]"
    >
      <header className="app-header shrink-0 border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <button ref={closeRef} type="button" onClick={requestClose} className="btn btn-secondary min-h-11 shrink-0 rounded-lg px-3 text-xs">Close</button>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold leading-tight tracking-tight">Camera Coach</h2>
            <p className="text-[11px] leading-snug text-ink3">Pose tracking runs on this device. Video is never recorded or uploaded.</p>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-24">
          {confirmClose && (
            <div role="alert" className="space-y-2 rounded-xl border border-line bg-surface p-3">
              <p className="text-sm font-bold">Discard {snapshot.sets.length} logged set{snapshot.sets.length === 1 ? '' : 's'}?</p>
              <p className="text-xs text-ink3">They are not in your workout log yet.</p>
              <div className="flex gap-2">
                <button type="button" onClick={()=> setConfirmClose(false)} className="btn btn-secondary min-h-11 flex-1 rounded-lg text-xs">Keep training</button>
                <button type="button" onClick={onClose} className="btn btn-primary min-h-11 flex-1 rounded-lg text-xs">Discard & close</button>
              </div>
            </div>
          )}

          <section aria-label="Exercise" className="space-y-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Exercise type">
              {CAMERA_MODE_IDS.map((id)=>{
                const item = CAMERA_MODES[id];
                const locked = snapshot.sets.length > 0 && id !== mode;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={()=> selectMode(id)}
                    aria-pressed={mode === id}
                    disabled={locked}
                    className={`min-h-11 rounded-lg border px-3 text-xs font-bold ${mode === id ? 'border-ink bg-ink text-bg' : 'border-line bg-surface text-ink2 hover:border-ink3'} disabled:opacity-40`}
                  >{item.label}</button>
                );
              })}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
              <label className="flex min-w-0 items-center gap-2 whitespace-nowrap text-xs text-ink3 sm:flex-1">
                <span className="shrink-0 font-semibold">Logs as</span>
                <select
                  value={exerciseId}
                  onChange={(e)=> selectExercise(e.target.value)}
                  disabled={snapshot.sets.length > 0}
                  className="field min-h-11 min-w-0 flex-1 text-xs font-semibold"
                >
                  {cfg.variants.map((id)=> <option key={id} value={id}>{EXERCISE_BY_ID[id]?.name || id}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 whitespace-nowrap text-xs text-ink3 sm:shrink-0">
                <span className="shrink-0 font-semibold">Load</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={weightInput}
                  onChange={(e)=> setWeightInput(cleanLoadInput(e.target.value))}
                  placeholder="0"
                  aria-label="Load in kilograms"
                  className="field min-h-11 w-20 text-center tabular-nums"
                />
                <span className="shrink-0">kg</span>
              </label>
            </div>
            {snapshot.sets.length > 0 && <p className="text-[11px] text-ink3">Finish this workout to switch exercise.</p>}
            {notice && <p role="status" className="text-[11px] text-ink3">{notice}</p>}
          </section>

          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem] md:items-start">
            <div className="min-w-0 space-y-3 md:col-start-1 md:row-start-1">
              {showExplainer && (
                <section className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-label="Camera setup">
                  <div className="space-y-1">
                    <h3 className="font-display text-xl font-bold tracking-tight">Count reps with the camera</h3>
                    <p className="text-sm leading-snug text-ink2">Prop your phone 2–3 m away with your whole body in frame. Arise tracks your joints on this device and counts each rep for you.</p>
                  </div>
                  <ul className="space-y-1 text-xs leading-snug text-ink3">
                    <li>· Video frames stay in memory — never recorded, never uploaded.</li>
                    <li>· Pose detection runs on this device. The model (about 15 MB) downloads once from this site and is cached for offline use.</li>
                    <li>· No camera or permission denied? Manual counting works the same way.</li>
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={startCamera} className="btn btn-primary min-h-12 rounded-lg px-4">Turn on camera</button>
                    <button type="button" onClick={chooseManual} className="btn btn-secondary min-h-12 rounded-lg px-4">Count manually instead</button>
                  </div>
                </section>
              )}

              {cameraState === 'error' && cameraError && (
                <div role="alert" className="space-y-2 rounded-xl border border-line bg-surface p-3">
                  <p className="text-sm font-bold">Camera unavailable</p>
                  <p className="text-xs leading-snug text-ink2">{cameraError}</p>
                  {support.supported && (
                    <button type="button" onClick={startCamera} className="btn btn-secondary min-h-11 rounded-lg px-3 text-xs">Try camera again</button>
                  )}
                </div>
              )}

              {showCameraStage && (
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-line bg-[#0b0a09]">
                  <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" style={{ transform: 'scaleX(-1)' }} aria-hidden="true" />
                  <canvas ref={canvasRef} className="absolute inset-0 h-full w-full object-cover" style={{ transform: 'scaleX(-1)' }} aria-hidden="true" />
                  <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
                    <p className="max-w-[68%] rounded-lg bg-black/60 px-2.5 py-1.5 text-xs font-semibold leading-snug text-white">{prompt}</p>
                    <div className="shrink-0 text-right">
                      <p key={snapshot.repPulse} data-testid="rep-count" className="rep-pop font-display text-5xl font-bold leading-none tabular-nums text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.6)]">{snapshot.reps}</p>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-white/80">reps</p>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 text-[11px] font-bold text-white/90">
                    <span className="rounded-full bg-black/60 px-2.5 py-1">Set {snapshot.setNumber} · {snapshot.phase === 'down' ? 'Bottom' : 'Top'}</span>
                    <span ref={angleRef} data-testid="pose-angle" className="rounded-full bg-black/60 px-2.5 py-1 tabular-nums">—</span>
                  </div>
                  {(cameraState === 'requesting' || cameraState === 'loading') && (
                    <div className="absolute inset-0 grid place-items-center bg-black/65 p-4 text-center">
                      <div className="max-w-xs space-y-1">
                        <p className="text-sm font-bold text-white">{cameraState === 'requesting' ? 'Waiting for camera permission' : 'Loading pose model'}</p>
                        <p className="text-xs leading-snug text-white/75">{cameraState === 'requesting' ? 'Allow camera access in your browser prompt.' : 'First load downloads about 15 MB once, then runs offline on this device.'}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {showManualStage && (
                <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Manual counting</p>
                      <p className="text-sm font-semibold leading-snug text-ink2">{prompt}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p key={snapshot.repPulse} data-testid="rep-count" className="rep-pop font-display text-6xl font-bold leading-none tabular-nums">{snapshot.reps}</p>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">reps</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={manualAdd} className="btn btn-primary min-h-14 flex-1 rounded-xl text-base">+1 rep</button>
                    <button type="button" onClick={undoRep} disabled={snapshot.reps <= 0} className="btn btn-secondary min-h-14 rounded-xl px-4">Undo</button>
                  </div>
                  {cameraState === 'idle' && support.supported && (
                    <button type="button" onClick={startCamera} className="btn btn-ghost min-h-11 w-full rounded-lg text-xs font-bold">Switch to camera</button>
                  )}
                </div>
              )}

              {showStats && (
                <dl className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-line bg-surface px-3 py-2">
                    <dt className="text-[11px] text-ink3">Tempo</dt>
                    <dd className="text-sm font-bold tabular-nums">{lastRep?.durationMs ? formatTempo(lastRep.durationMs) : '—'}</dd>
                    {lastRep?.eccentricMs != null && <dd className="text-[11px] text-ink3 tabular-nums">{formatTempo(lastRep.eccentricMs)} down</dd>}
                  </div>
                  <div className="rounded-xl border border-line bg-surface px-3 py-2">
                    <dt className="text-[11px] text-ink3">Range</dt>
                    <dd className="text-sm font-bold tabular-nums">{formatRom(lastRep?.romDeg)}</dd>
                    {lastRep?.minAngle != null && <dd className="text-[11px] text-ink3 tabular-nums">low {Math.round(lastRep.minAngle)}°</dd>}
                  </div>
                  <div className="rounded-xl border border-line bg-surface px-3 py-2">
                    <dt className="text-[11px] text-ink3">Depth</dt>
                    <dd className="text-sm font-bold">{lastRep?.quality === 'full' ? 'Full' : lastRep?.quality === 'shallow' ? 'Shallow' : '—'}</dd>
                    {lastRep?.manual && <dd className="text-[11px] text-ink3">manual rep</dd>}
                  </div>
                </dl>
              )}

              {showStats && (
                <div className="md:hidden">
                  <MuscleBody mode={mode} repPulse={snapshot.repPulse} />
                </div>
              )}

              {showStats && (
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" onClick={resetReps} className="btn btn-secondary min-h-12 rounded-lg px-2 text-xs sm:text-sm">Reset</button>
                  <button type="button" onClick={logReps} disabled={snapshot.reps === 0} title="Save these reps as a set and keep going" className="btn btn-secondary min-h-12 rounded-lg px-2 text-xs sm:text-sm">Log reps</button>
                  <button type="button" onClick={logSet} disabled={snapshot.reps === 0} title="Save this set and see the summary" className="btn btn-primary min-h-12 rounded-lg px-2 text-xs sm:text-sm">Log set</button>
                </div>
              )}
              {showCameraStage && (
                <button type="button" onClick={chooseManual} className="btn btn-ghost min-h-11 w-full rounded-lg text-xs font-bold">Switch to manual counting</button>
              )}

              {summarySet && (
                <section data-testid="set-summary" aria-label="Set summary" className="space-y-3 rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">
                        {summarySet.autoEnded ? `Set ${summarySet.index} detected` : `Set ${summarySet.index} logged`}
                      </p>
                      <p className="font-display text-2xl font-bold tracking-tight tabular-nums">{summarySet.reps} reps</p>
                    </div>
                    <button type="button" onClick={()=> setSummarySet(null)} className="btn btn-secondary min-h-11 shrink-0 rounded-lg px-3 text-xs">Next set</button>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div>
                      <dt className="text-ink3">Avg tempo</dt>
                      <dd className="font-semibold tabular-nums">{formatTempo(summarySet.avgTempoMs)}{summarySet.avgTempoMs ? '/rep' : ''}</dd>
                    </div>
                    <div>
                      <dt className="text-ink3">Range</dt>
                      <dd className="font-semibold tabular-nums">{formatRom(summarySet.avgRomDeg)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink3">Full depth</dt>
                      <dd className="font-semibold tabular-nums">{summaryDepthKnown ? `${summarySet.fullReps}/${summarySet.fullReps + summarySet.shallowReps}` : '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-ink3">Half reps</dt>
                      <dd className="font-semibold tabular-nums">{summarySet.halfReps}</dd>
                    </div>
                  </dl>
                  {Object.keys(summarySet.cues || {}).length > 0 && (
                    <ul className="space-y-1 text-xs leading-snug text-ink2">
                      {Object.entries(summarySet.cues).map(([cue, count])=> (
                        <li key={cue}>· {cue}{count > 1 ? ` (${count}×)` : ''}</li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {snapshot.sets.length > 0 && (
                <section data-testid="logged-sets" aria-label="Logged sets" className="overflow-hidden rounded-xl border border-line bg-surface">
                  <ul className="divide-y divide-line">
                    {snapshot.sets.map((set, index)=> (
                      <li key={`${set.index}-${index}`} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <span className="w-12 shrink-0 text-xs tabular-nums text-ink3">Set {index + 1}</span>
                        <span className="font-semibold tabular-nums">{set.reps} reps</span>
                        {set.avgTempoMs ? <span className="text-xs tabular-nums text-ink3">{formatTempo(set.avgTempoMs)}/rep</span> : null}
                        {set.avgRomDeg != null ? <span className="text-xs tabular-nums text-ink3">{formatRom(set.avgRomDeg)}</span> : null}
                        <button
                          type="button"
                          onClick={()=> removeSet(index)}
                          aria-label={`Remove set ${index + 1}`}
                          className="ml-auto min-h-11 min-w-11 rounded-lg px-2 text-xs font-semibold text-ink3 hover:text-ink"
                        >Remove</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {snapshot.sets.length > 0 && (
                <section aria-label="Log workout" className="space-y-2 rounded-xl border border-line bg-surface p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink2">
                    <span className="font-semibold tabular-nums">{snapshot.sets.length} set{snapshot.sets.length === 1 ? '' : 's'} · {repsLogged} reps</span>
                    <span className="tabular-nums">{volumeKg > 0 ? `${volumeKg} kg estimated volume` : 'Bodyweight — add load for kg volume'}</span>
                  </div>
                  {saveError && <p role="alert" className="text-xs font-semibold text-danger">{saveError}</p>}
                  <button type="button" data-testid="log-workout" onClick={handleFinish} disabled={saving} className="btn btn-primary min-h-12 w-full rounded-lg">
                    {saving ? 'Saving…' : 'Log workout'}
                  </button>
                </section>
              )}
            </div>

            <div className="hidden min-w-0 md:col-start-2 md:row-start-1 md:block">
              <MuscleBody mode={mode} repPulse={snapshot.repPulse} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
