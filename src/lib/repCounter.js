// repCounter.js — the rep-counting state machine behind Camera Coach.
//
// Pure and deterministic: it consumes joint angles over time (one sample per
// camera frame) and produces reps, sets, tempo, range of motion and form cues.
// No DOM, no ML, no storage — the pose model lives in poseDetector.js and the
// geometry that turns landmarks into angles lives in poseMetrics.js.
//
// Noise handling is layered so a shaky webcam feed cannot inflate a set:
//   1. a 3-frame median rejects single-frame landmark spikes;
//   2. an EMA smooths the remaining jitter;
//   3. hysteresis (downAngle < upAngle) means a rep only counts after the joint
//      crosses the deep threshold AND returns past the extended threshold;
//   4. a minimum rep duration rejects flicker at the threshold;
//   5. a short detection gap resets the open rep instead of bridging it.
//
// Form feedback compares the rep's extremes against per-exercise rules
// (depth, knee tracking, body line, elbow flare, wrist stacking, torso lean,
// side asymmetry, hips rising early). Cues are plain coaching sentences.

const DEFAULT_OPTIONS = Object.freeze({
  medianWindow: 3,
  emaAlpha: 0.55,
  minRepMs: 420,
  restEndMs: 25000,
  fastEccentricMs: 420,
  gapResetMs: 800,
  autoStartSet: true,
  autoEndSet: true,
});

export const CAMERA_MODES = Object.freeze({
  squat: {
    id: 'squat',
    label: 'Squat',
    metricLabel: 'Knee angle',
    defaultExerciseId: 'bodyweight-squat',
    variants: ['bodyweight-squat', 'squat', 'goblet-squat'],
    muscles: {
      view: 'front',
      primary: ['quads', 'glutes'],
      secondary: ['hamstrings', 'core', 'lowerBack'],
    },
    downAngle: 106,
    upAngle: 154,
    fullDepth: 100,
    halfAngle: 134,
    cues: {
      depth: 'Go deeper — aim for thighs parallel to the floor',
      half: 'Half rep — not counted. Sit down to at least parallel',
      fast: 'Slow the lowering — about 2 seconds down',
      even: 'Push evenly through both legs',
      knee: 'Knees caving in — push them out over your toes',
      lean: 'Chest up — keep your torso tall',
    },
    form: [
      { key: 'kneeValgus', agg: 'max', limit: 0.10, cue: 'knee' },
      { key: 'asymmetry', agg: 'max', limit: 24, cue: 'even' },
      { key: 'torsoLean', agg: 'max', limit: 38, cue: 'lean' },
    ],
    prompts: {
      ready: 'Stand tall, feet shoulder-width apart, whole body in frame.',
      active: 'Sit down between your hips, then drive through your feet.',
      rest: 'Set logged. Rest, then go again when you are ready.',
    },
  },
  bench: {
    id: 'bench',
    label: 'Bench press',
    metricLabel: 'Elbow angle',
    defaultExerciseId: 'bench-press',
    variants: ['bench-press', 'bench-press-dumbbell'],
    muscles: {
      view: 'front',
      primary: ['chest'],
      secondary: ['triceps', 'shoulders'],
    },
    downAngle: 102,
    upAngle: 152,
    fullDepth: 96,
    halfAngle: 131,
    cues: {
      depth: 'Lower to your chest — touch and press',
      half: 'Half rep — not counted. Lower to your chest',
      fast: 'Control the lowering — about 2 seconds down',
      even: 'Press evenly with both arms',
      wrist: 'Stack your wrists over your elbows',
    },
    form: [
      { key: 'wristOffset', agg: 'max', limit: 0.10, cue: 'wrist' },
      { key: 'asymmetry', agg: 'max', limit: 24, cue: 'even' },
    ],
    prompts: {
      ready: 'Set the camera to your side — shoulders, elbows and wrists in frame.',
      active: 'Touch your chest, then press back to lockout.',
      rest: 'Set logged. Rest, then go again when you are ready.',
    },
  },
  pushup: {
    id: 'pushup',
    label: 'Push-up',
    metricLabel: 'Elbow angle',
    defaultExerciseId: 'push-up',
    variants: ['push-up'],
    muscles: {
      view: 'front',
      primary: ['chest', 'triceps'],
      secondary: ['shoulders', 'core'],
    },
    downAngle: 104,
    upAngle: 152,
    fullDepth: 96,
    halfAngle: 132,
    cues: {
      depth: 'Lower your chest to the floor',
      half: 'Half rep — not counted. Lower your chest to the floor',
      fast: 'Control the lowering',
      even: 'Press evenly with both arms',
      body: 'Keep a straight line — squeeze your glutes and core',
      elbow: 'Elbows flaring — tuck them to about 45°',
    },
    form: [
      { key: 'bodyLine', agg: 'min', limit: 152, cue: 'body' },
      { key: 'elbowFlare', agg: 'max', limit: 74, cue: 'elbow' },
      { key: 'asymmetry', agg: 'max', limit: 26, cue: 'even' },
    ],
    prompts: {
      ready: 'Side-on view works best — head, hips and feet in frame.',
      active: 'Lower as one line, then press the floor away.',
      rest: 'Set logged. Rest, then go again when you are ready.',
    },
  },
  deadlift: {
    id: 'deadlift',
    label: 'Deadlift',
    metricLabel: 'Hip angle',
    defaultExerciseId: 'deadlift',
    variants: ['deadlift', 'romanian-deadlift'],
    muscles: {
      view: 'back',
      primary: ['glutes', 'hamstrings'],
      secondary: ['lowerBack', 'quads', 'traps', 'core'],
    },
    downAngle: 112,
    upAngle: 160,
    fullDepth: 100,
    halfAngle: 140,
    cues: {
      depth: 'Hinge deeper — feel your hamstrings load',
      half: 'Half rep — not counted. Hinge deeper',
      fast: 'Control the lowering',
      even: 'Drive evenly through both legs',
      hips: 'Hips rising first — push the floor away',
    },
    form: [
      { key: 'asymmetry', agg: 'max', limit: 24, cue: 'even' },
    ],
    hipEarly: { hipAbove: 146, kneeBelow: 122, cue: 'hips' },
    prompts: {
      ready: 'Side-on view — shoulders, hips and knees in frame.',
      active: 'Push the floor away, finish tall with your hips.',
      rest: 'Set logged. Rest, then go again when you are ready.',
    },
  },
  ohp: {
    id: 'ohp',
    label: 'Overhead press',
    metricLabel: 'Elbow angle',
    defaultExerciseId: 'overhead-press',
    variants: ['overhead-press', 'overhead-press-dumbbell'],
    muscles: {
      view: 'front',
      primary: ['shoulders'],
      secondary: ['triceps', 'core', 'traps'],
    },
    downAngle: 104,
    upAngle: 150,
    fullDepth: 98,
    halfAngle: 131,
    cues: {
      depth: 'Lower to shoulder height',
      half: 'Half rep — not counted. Lower to shoulder height',
      fast: 'Control the lowering',
      even: 'Press evenly with both arms',
      wrist: 'Keep wrists over shoulders',
      lean: 'Ribs down — don\'t lean back to press',
    },
    form: [
      { key: 'wristOffset', agg: 'max', limit: 0.10, cue: 'wrist' },
      { key: 'torsoLean', agg: 'max', limit: 16, cue: 'lean' },
      { key: 'asymmetry', agg: 'max', limit: 24, cue: 'even' },
    ],
    prompts: {
      ready: 'Face the camera — shoulders to wrists in frame.',
      active: 'Brace, press overhead, lock out with ribs down.',
      rest: 'Set logged. Rest, then go again when you are ready.',
    },
  },
  pullup: {
    id: 'pullup',
    label: 'Pull-up',
    metricLabel: 'Elbow angle',
    defaultExerciseId: 'pull-up',
    variants: ['pull-up'],
    muscles: {
      view: 'back',
      primary: ['lats'],
      secondary: ['biceps', 'forearms', 'core'],
    },
    downAngle: 96,
    upAngle: 150,
    fullDepth: 82,
    halfAngle: 127,
    cues: {
      depth: 'Pull higher — chin over the bar',
      half: 'Half rep — not counted. Pull until your chin clears the bar',
      fast: 'Lower under control',
      even: 'Pull evenly — one side is working harder',
      swing: 'Stop swinging — pull with your lats',
    },
    form: [
      { key: 'torsoLean', agg: 'max', limit: 24, cue: 'swing' },
      { key: 'asymmetry', agg: 'max', limit: 26, cue: 'even' },
    ],
    prompts: {
      ready: 'Side-on view — hands, elbows and shoulders in frame.',
      active: 'Pull your elbows down to your ribs, then lower slowly.',
      rest: 'Set logged. Rest, then go again when you are ready.',
    },
  },
  lunge: {
    id: 'lunge',
    label: 'Lunge',
    metricLabel: 'Front knee angle',
    defaultExerciseId: 'lunge',
    variants: ['lunge', 'walking-lunge', 'reverse-lunge'],
    muscles: {
      view: 'front',
      primary: ['quads', 'glutes'],
      secondary: ['hamstrings', 'core'],
    },
    downAngle: 106,
    upAngle: 154,
    fullDepth: 100,
    halfAngle: 134,
    cues: {
      depth: 'Drop the back knee lower',
      half: 'Half rep — not counted. Lower until both knees are near 90°',
      fast: 'Control the lowering',
      knee: 'Front knee caving — track it over your toes',
      lean: 'Stay tall — chest up',
    },
    form: [
      { key: 'kneeValgus', agg: 'max', limit: 0.10, cue: 'knee' },
      { key: 'torsoLean', agg: 'max', limit: 24, cue: 'lean' },
    ],
    prompts: {
      ready: 'Side-on view — front knee and hip in frame.',
      active: 'Step out, drop both knees, push through the front foot.',
      rest: 'Set logged. Rest, then go again when you are ready.',
    },
  },
});

export const CAMERA_MODE_IDS = Object.freeze(Object.keys(CAMERA_MODES));

export function round1(value){
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

function median(values){
  const sorted = [...values].sort((a, b)=> a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function average(values){
  const finite = values.filter(Number.isFinite);
  if(!finite.length) return null;
  return finite.reduce((a, b)=> a + b, 0) / finite.length;
}

function newCycle(startT, angle, now){
  return {
    startT,
    minAngle: angle,
    maxAngle: angle,
    bottomT: null,
    reachedBottom: false,
    lastProgressT: now,
    auxAgg: {},
    hipEarly: false,
  };
}

function trackAux(cycle, cfg, aux){
  if(!cycle || !aux) return;
  for(const rule of cfg.form || []){
    const value = aux[rule.key];
    if(!Number.isFinite(value)) continue;
    const current = cycle.auxAgg[rule.key];
    if(current == null) cycle.auxAgg[rule.key] = value;
    else cycle.auxAgg[rule.key] = rule.agg === 'min' ? Math.min(current, value) : Math.max(current, value);
  }
}

function auxCueFor(cfg, aux){
  if(!aux) return null;
  for(const rule of cfg.form || []){
    const value = aux[rule.key];
    if(!Number.isFinite(value)) continue;
    if(rule.agg === 'max' && value > rule.limit) return cfg.cues[rule.cue];
    if(rule.agg === 'min' && value < rule.limit) return cfg.cues[rule.cue];
  }
  return null;
}

function cycleCues(cycle, cfg, opts, extra){
  const cues = [];
  const push = (cue)=> { if(cue && !cues.includes(cue)) cues.push(cue); };
  if(extra.shallow) push(cfg.cues.depth);
  if(extra.eccentricMs != null && extra.eccentricMs < opts.fastEccentricMs) push(cfg.cues.fast);
  for(const rule of cfg.form || []){
    const value = cycle.auxAgg[rule.key];
    if(!Number.isFinite(value)) continue;
    if(rule.agg === 'max' && value > rule.limit) push(cfg.cues[rule.cue]);
    if(rule.agg === 'min' && value < rule.limit) push(cfg.cues[rule.cue]);
  }
  if(cycle.hipEarly && cfg.hipEarly) push(cfg.cues[cfg.hipEarly.cue]);
  return cues;
}

/**
 * Create a rep counter for one camera exercise.
 *
 * Feed `update({ t, angle, aux })` per pose frame (t in ms, angle in degrees),
 * call `tick(t)` when no pose is available so inactivity can end a set, and
 * use `manualAdd(t)`, `undoRep(t)`, `resetReps()`, `logSet(t)` for the
 * buttons. Every meaningful change bumps `state.revision`.
 */
export function createRepCounter(modeId, options = {}){
  const cfg = CAMERA_MODES[modeId];
  if(!cfg) throw new Error(`Unknown camera exercise: ${modeId}`);
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const leaveAngle = cfg.upAngle - 12;

  let revision = 0;
  let rawBuf = [];
  let smoothed = null;
  let lastRawT = null;
  let phase = 'up';
  let awaitingTop = false;
  let cycle = null;
  let topRefAngle = null;
  let topRefT = null;
  let reps = 0;
  let setActive = false;
  let setStartedAt = null;
  let lastRepAt = null;
  let currentSetDetail = [];
  let currentSetHalfReps = 0;
  let currentSetCues = {};
  let sets = [];
  let lastRep = null;
  let lastEvent = null;
  let repPulse = 0;
  let liveCue = null;
  let repCue = null;
  let halfRepsTotal = 0;

  function startSet(t){
    setActive = true;
    setStartedAt = t;
    reps = 0;
    currentSetDetail = [];
    currentSetHalfReps = 0;
    currentSetCues = {};
    lastEvent = { type: 'set-start', t };
    revision += 1;
  }

  function endSet(t, { autoEnded = false } = {}){
    if(!setActive) return null;
    if(reps <= 0){
      setActive = false;
      setStartedAt = null;
      currentSetDetail = [];
      currentSetHalfReps = 0;
      currentSetCues = {};
      return null;
    }
    const detail = currentSetDetail.slice();
    const timed = detail.filter(r=> r.durationMs != null);
    const set = {
      index: sets.length + 1,
      reps,
      startedAt: setStartedAt,
      endedAt: t,
      autoEnded: Boolean(autoEnded),
      repsDetail: detail,
      avgTempoMs: average(timed.map(r=> r.durationMs)),
      avgEccentricMs: average(timed.map(r=> r.eccentricMs)),
      avgConcentricMs: average(timed.map(r=> r.concentricMs)),
      avgRomDeg: average(detail.map(r=> r.romDeg)),
      fullReps: detail.filter(r=> r.quality === 'full').length,
      shallowReps: detail.filter(r=> r.quality === 'shallow').length,
      halfReps: currentSetHalfReps,
      cues: { ...currentSetCues },
    };
    sets = [...sets, set];
    lastEvent = { type: 'set-end', t, set };
    setActive = false;
    setStartedAt = null;
    reps = 0;
    currentSetDetail = [];
    currentSetHalfReps = 0;
    currentSetCues = {};
    cycle = null;
    phase = 'up';
    topRefAngle = null;
    topRefT = null;
    repCue = null;
    liveCue = null;
    revision += 1;
    return set;
  }

  function completeRep(t, angle){
    const c = cycle;
    const minAngle = Math.min(c.minAngle, angle);
    const maxAngle = Math.max(c.maxAngle, angle);
    const totalMs = Math.max(0, t - c.startT);
    if(totalMs < opts.minRepMs){
      cycle = null;
      phase = 'up';
      return null;
    }
    if(!setActive){
      if(opts.autoStartSet) startSet(c.startT);
      else {
        cycle = null;
        phase = 'up';
        return null;
      }
    }
    const eccentricMs = c.bottomT != null ? Math.max(0, c.bottomT - c.startT) : null;
    const concentricMs = c.bottomT != null ? Math.max(0, t - c.bottomT) : totalMs;
    const shallow = minAngle > cfg.fullDepth;
    const cues = cycleCues(c, cfg, opts, { shallow, eccentricMs });
    const rep = {
      index: reps + 1,
      manual: false,
      durationMs: Math.round(totalMs),
      eccentricMs: eccentricMs == null ? null : Math.round(eccentricMs),
      concentricMs: Math.round(concentricMs),
      minAngle: round1(minAngle),
      maxAngle: round1(maxAngle),
      romDeg: round1(maxAngle - minAngle),
      quality: shallow ? 'shallow' : 'full',
      cues,
      startedAt: c.startT,
      completedAt: t,
    };
    reps += 1;
    lastRepAt = t;
    lastRep = rep;
    currentSetDetail.push(rep);
    for(const cue of cues) currentSetCues[cue] = (currentSetCues[cue] || 0) + 1;
    repPulse += 1;
    lastEvent = { type: 'rep', t, rep };
    repCue = cues[0] || null;
    liveCue = null;
    cycle = null;
    phase = 'up';
    topRefAngle = null;
    topRefT = null;
    revision += 1;
    return rep;
  }

  function detectHalfRep(t){
    if(setActive) currentSetHalfReps += 1;
    halfRepsTotal += 1;
    repCue = cfg.cues.half;
    liveCue = null;
    lastEvent = { type: 'half-rep', t };
    revision += 1;
  }

  function tick(t){
    const now = Number(t);
    if(!Number.isFinite(now)) return getState();
    if(setActive && opts.autoEndSet && lastRepAt != null && now - lastRepAt >= opts.restEndMs){
      endSet(lastRepAt + opts.restEndMs, { autoEnded: true });
    }
    return getState();
  }

  function update(sample){
    const t = Number(sample?.t);
    if(!Number.isFinite(t)) return getState();
    tick(t);
    const raw = Number(sample?.angle);
    if(sample?.valid === false || !Number.isFinite(raw) || raw < 0 || raw > 180) return getState();

    const prevT = lastRawT;
    const gap = prevT != null && t - prevT > opts.gapResetMs;
    if(gap){
      rawBuf = [];
      smoothed = null;
      cycle = null;
      phase = 'up';
      topRefAngle = null;
      topRefT = null;
      awaitingTop = false;
      liveCue = null;
    }
    lastRawT = t;
    rawBuf.push(raw);
    if(rawBuf.length > opts.medianWindow) rawBuf.shift();
    const filtered = median(rawBuf);
    smoothed = smoothed == null ? filtered : smoothed + opts.emaAlpha * (filtered - smoothed);
    const s = smoothed;
    const aux = sample?.aux || {};

    if(awaitingTop){
      if(s >= cfg.upAngle) awaitingTop = false;
      return getState();
    }

    if(phase === 'up'){
      if(s <= cfg.downAngle){
        if(!cycle) cycle = newCycle(gap || prevT == null ? t : prevT, s, t);
        cycle.minAngle = Math.min(cycle.minAngle, s);
        cycle.maxAngle = Math.max(cycle.maxAngle, s);
        cycle.bottomT = t;
        cycle.reachedBottom = true;
        phase = 'down';
        trackAux(cycle, cfg, aux);
        topRefAngle = null;
        topRefT = null;
        revision += 1;
      } else if(!cycle){
        if(topRefAngle == null || s > topRefAngle){
          topRefAngle = s;
          topRefT = t;
        } else if(s <= topRefAngle - 4){
          cycle = newCycle(topRefT ?? prevT ?? t, s, t);
          cycle.maxAngle = Math.max(s, topRefAngle ?? s);
          trackAux(cycle, cfg, aux);
        }
      } else {
        const prevMin = cycle.minAngle;
        cycle.minAngle = Math.min(prevMin, s);
        cycle.maxAngle = Math.max(cycle.maxAngle, s);
        if(cycle.minAngle < prevMin - 0.5) cycle.lastProgressT = t;
        if(s >= cfg.upAngle){
          if(cycle.minAngle < cfg.upAngle){
            const dur = t - cycle.startT;
            if(cycle.minAngle <= cfg.halfAngle && dur >= opts.minRepMs) detectHalfRep(t);
            cycle = null;
            topRefAngle = s;
            topRefT = t;
          } else if(topRefAngle == null || s >= topRefAngle){
            cycle = null;
            topRefAngle = s;
            topRefT = t;
          } else {
            trackAux(cycle, cfg, aux);
          }
        } else {
          trackAux(cycle, cfg, aux);
          // A posture shift that never turns into a rep must not stretch the
          // next rep's tempo: re-anchor the cycle once it stalls.
          if(!cycle.reachedBottom && s <= cycle.minAngle + 1.5 && t - cycle.lastProgressT > 800){
            cycle.startT = t;
            cycle.lastProgressT = t;
            cycle.minAngle = s;
            cycle.maxAngle = s;
          }
        }
      }
    } else {
      const prevMin = cycle.minAngle;
      cycle.minAngle = Math.min(prevMin, s);
      cycle.maxAngle = Math.max(cycle.maxAngle, s);
      // The turning point is the last frame at the lowest angle, not the first
      // frame that crossed downAngle, so the bottom pause stays out of tempo.
      if(s < prevMin) cycle.bottomT = t;
      trackAux(cycle, cfg, aux);
      if(cfg.hipEarly && !cycle.hipEarly && Number.isFinite(aux.kneeAngle)
        && s > cfg.hipEarly.hipAbove && aux.kneeAngle < cfg.hipEarly.kneeBelow){
        cycle.hipEarly = true;
      }
      if(s >= cfg.upAngle){
        completeRep(t, s);
      }
    }

    let nextLive = null;
    if(phase === 'down' || (phase === 'up' && cycle)){
      nextLive = auxCueFor(cfg, aux);
      if(!nextLive && phase === 'down' && cycle?.reachedBottom && s > cfg.fullDepth) nextLive = cfg.cues.depth;
      if(!nextLive && cfg.hipEarly && Number.isFinite(aux.kneeAngle)
        && s > cfg.hipEarly.hipAbove && aux.kneeAngle < cfg.hipEarly.kneeBelow) nextLive = cfg.cues[cfg.hipEarly.cue];
    }
    if(nextLive !== liveCue){
      liveCue = nextLive;
      revision += 1;
    }
    return getState();
  }

  function manualAdd(t){
    const now = Number.isFinite(Number(t)) ? Number(t) : Date.now();
    tick(now);
    if(!setActive) startSet(now);
    const rep = {
      index: reps + 1,
      manual: true,
      durationMs: null,
      eccentricMs: null,
      concentricMs: null,
      minAngle: null,
      maxAngle: null,
      romDeg: null,
      quality: null,
      cues: [],
      startedAt: now,
      completedAt: now,
    };
    reps += 1;
    lastRepAt = now;
    lastRep = rep;
    currentSetDetail.push(rep);
    repPulse += 1;
    lastEvent = { type: 'rep', t: now, rep, manual: true };
    revision += 1;
    return rep;
  }

  function undoRep(t){
    const now = Number.isFinite(Number(t)) ? Number(t) : Date.now();
    if(reps <= 0) return false;
    currentSetDetail.pop();
    reps -= 1;
    lastRep = currentSetDetail[currentSetDetail.length - 1] || null;
    lastRepAt = now;
    repPulse += 1;
    if(reps === 0){
      setActive = false;
      setStartedAt = null;
      currentSetDetail = [];
      currentSetHalfReps = 0;
      currentSetCues = {};
    }
    lastEvent = { type: 'undo', t: now };
    revision += 1;
    return true;
  }

  function resetReps(){
    reps = 0;
    currentSetDetail = [];
    currentSetHalfReps = 0;
    currentSetCues = {};
    setActive = false;
    setStartedAt = null;
    cycle = null;
    phase = 'up';
    topRefAngle = null;
    topRefT = null;
    rawBuf = [];
    smoothed = null;
    lastRawT = null;
    awaitingTop = false;
    repCue = null;
    liveCue = null;
    lastRep = null;
    lastEvent = { type: 'reset' };
    revision += 1;
    return getState();
  }

  function logSet(t){
    const now = Number.isFinite(Number(t)) ? Number(t) : Date.now();
    const set = endSet(now, { autoEnded: false });
    awaitingTop = true;
    liveCue = null;
    repCue = null;
    revision += 1;
    return set;
  }

  function removeSet(index){
    if(!Number.isInteger(index) || index < 0 || index >= sets.length) return false;
    sets = sets.filter((_, i)=> i !== index).map((set, i)=> ({ ...set, index: i + 1 }));
    lastEvent = { type: 'remove-set', index };
    revision += 1;
    return true;
  }

  function reset(){
    revision = 0;
    rawBuf = [];
    smoothed = null;
    lastRawT = null;
    phase = 'up';
    awaitingTop = false;
    cycle = null;
    topRefAngle = null;
    topRefT = null;
    reps = 0;
    setActive = false;
    setStartedAt = null;
    lastRepAt = null;
    currentSetDetail = [];
    currentSetHalfReps = 0;
    currentSetCues = {};
    sets = [];
    lastRep = null;
    lastEvent = null;
    repPulse = 0;
    liveCue = null;
    repCue = null;
    halfRepsTotal = 0;
    return getState();
  }

  function getState(){
    const completedReps = sets.reduce((n, s)=> n + s.reps, 0);
    return {
      mode: modeId,
      phase,
      awaitingTop,
      smoothedAngle: round1(smoothed),
      reps,
      setActive,
      setStartedAt,
      setNumber: sets.length + 1,
      sets: sets.slice(),
      currentSet: {
        startedAt: setStartedAt,
        reps,
        repsDetail: currentSetDetail.slice(),
        halfReps: currentSetHalfReps,
        cues: { ...currentSetCues },
      },
      lastRep,
      lastEvent,
      repPulse,
      cue: liveCue || repCue || null,
      halfRepsTotal,
      revision,
      summary: {
        setCount: sets.length,
        completedReps,
        totalReps: completedReps + (setActive ? reps : 0),
        halfReps: halfRepsTotal,
      },
    };
  }

  return {
    config: cfg,
    options: opts,
    update,
    tick,
    manualAdd,
    undoRep,
    resetReps,
    logSet,
    removeSet,
    reset,
    getState,
  };
}
