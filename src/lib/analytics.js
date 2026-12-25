// analytics.js — volume/frequency + actionable trend helpers.
// Pure helpers used by ProgressView visualizations.

import { recommendNext, activePrescriptionOutcomes } from "./progression.js";
import { EXERCISE_BY_ID } from "./data.js";
import { parseReps, e1rm } from "./trainingMath.js";

// A performed set: legacy rows without a completed flag still count.
const performed = (s) => s && !s.skipped && !s.failed && s.completed !== false;

export function weeklyVolume(history){
  const byWeek = {};
  for(const h of history||[]){
    const key = weekKey(h.dateISO);
    // Assistance subtracts from effective load (matching exerciseHistory and
    // backtesting) so assisted work cannot inflate deload/spike signals.
    let vol=0; for(const b of h.blocks||[]) for(const s of b.sets||[]){
      if(!performed(s)) continue;
      vol += (Number(s.reps)||0)*Math.max(0, (Number(s.weightKg)||0) - (Number(s.assistedKg)||0));
    }
    byWeek[key] = (byWeek[key]||0) + vol;
  }
  return Object.entries(byWeek).sort(([a],[b])=> a.localeCompare(b)).map(([week, vol])=> ({ week, vol: Math.round(vol) }));
}
// Monday-start week keys (week 1 = the week containing Jan 1). All math is UTC
// so a 23h/25h DST day can never shift the day index and mis-bucket a session
// into the adjacent week. Local-time midnights made that depend on the device's
// timezone; date-only values are calendar dates, so UTC is canonical here (the
// same basis dateOnly.js uses). offset = days since Monday.
function weekKey(dateISO){
  const ms = Date.parse(`${dateISO}T00:00:00Z`);
  if(!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const days = Math.floor((ms - Date.UTC(year, 0, 1)) / 86400000);
  const offset = (d.getUTCDay() + 6) % 7;
  const wk = Math.floor((days - offset + 7) / 7);
  return `${year}-W${String(wk).padStart(2, '0')}`;
}

export function frequencyByMuscleSync(history, byId){
  const counts={};
  for(const h of history||[]) for(const b of h.blocks||[]){
    const m = byId?.[b.exerciseId]?.muscle; if(m) counts[m]=(counts[m]||0)+1;
  }
  return counts;
}

export function strengthSeries(history, exerciseId){
  const pts=[];
  for(const h of history||[]) for(const b of h.blocks||[]) if(b.exerciseId===exerciseId) for(const s of b.sets||[]){
    if(!performed(s)) continue;
    const w=Number(s.weightKg)||0, r=parseReps(s.reps); if(w&&r){ const est=e1rm(w,r); pts.push({ dateISO:h.dateISO, e1rm: Math.round(est), w, r }); }
  }
  return pts;
}

// Muscle-volume landmarks — cautious presentation (weekly sets per muscle vs rough ranges)
export function volumeLandmarks(history, byId, { weeks: windowWeeks = 4 } = {}){
  // Count weekly sets per muscle over the most recent N weeks of logged data.
  const byMuscleWeek = {};
  const weekSet = new Set();
  for(const h of history||[]){
    const key = weekKey(h.dateISO);
    weekSet.add(key);
    for(const b of h.blocks||[]){
      const m = byId?.[b.exerciseId]?.muscle || 'Other';
      if(m==='Cardio') continue;
      const k = `${m}|${key}`;
      byMuscleWeek[k] = (byMuscleWeek[k]||0) + (b.sets||[]).filter(performed).length;
    }
  }
  // Honour the documented window: average over the last N weeks that contain
  // any training, not the whole history (a heavy first month would otherwise
  // dominate the average forever).
  const window = [...weekSet].sort().slice(-windowWeeks);
  // Average weekly sets per muscle within the window
  const byMuscle = {};
  for(const [k, sets] of Object.entries(byMuscleWeek)){
    const idx = k.lastIndexOf('|');
    const muscle = k.slice(0, idx), week = k.slice(idx+1);
    if(!window.includes(week)) continue;
    if(!byMuscle[muscle]) byMuscle[muscle] = [];
    byMuscle[muscle].push(sets);
  }
  const out = {};
  for(const [muscle, weekly] of Object.entries(byMuscle)){
    // Missing weeks in the window count as zero-volume weeks so a muscle
    // trained once in four weeks does not look "moderate".
    const avg = weekly.reduce((a,b)=>a+b,0)/window.length;
    // Cautious landmarks: these are rough, not prescriptions
    let band = 'low';
    if(avg >= 10) band = 'high';
    else if(avg >= 6) band = 'moderate';
    else if(avg >= 3) band = 'maintenance';
    out[muscle] = { avgWeeklySets: Math.round(avg*10)/10, band, weeks: window.length, note: 'Rough landmark — individual needs vary. Use as context, not a target.' };
  }
  return out;
}

export function volumeDistribution(history, byId){
  const byMuscle = {};
  let totalSets=0;
  for(const h of history||[]) for(const b of h.blocks||[]){
    const m = byId?.[b.exerciseId]?.muscle || 'Other';
    const n = (b.sets||[]).filter(performed).length;
    if(!n) continue;
    byMuscle[m] = (byMuscle[m]||0)+n;
    totalSets+=n;
  }
  const dist = Object.entries(byMuscle).map(([muscle, sets])=> ({ muscle, sets, pct: totalSets? Math.round(sets/totalSets*100):0 }));
  dist.sort((a,b)=> b.sets - a.sets);
  return { totalSets, byMuscle: dist };
}

// Goal-priority muscles for balance judgement — a relative ordering, not a
// prescription of absolute set counts. Used to spot lopsided volume.
const GOAL_PRIORITY = {
  strength: ['Legs','Back','Chest','Shoulders','Glutes'],
  muscle: ['Chest','Back','Legs','Glutes','Shoulders','Arms'],
  endurance: ['Cardio','Full body','Legs','Core'],
  'fat-loss': ['Full body','Cardio','Legs','Core'],
  general: ['Chest','Back','Legs','Glutes','Shoulders','Arms','Core'],
};

// Volume balance: per-muscle weekly sets vs an even share across the goal's
// priority muscles. Under/over verdicts are *relative* — a priority muscle at
// half its expected share is under-trained regardless of absolute numbers — so
// the advice stays honest even when landmarks differ between people.
export function volumeBalanceAdvice(history, byId, { goal = 'general', weeks = 4 } = {}){
  const priority = GOAL_PRIORITY[goal] || GOAL_PRIORITY.general;
  // weekly sets per muscle over the last N Monday-weeks
  const byMuscleWeek = {};
  const weekSet = new Set();
  for(const h of history||[]){
    const key = weekKey(h.dateISO);
    weekSet.add(key);
    for(const b of h.blocks||[]){
      const m = byId?.[b.exerciseId]?.muscle;
      if(!m) continue;
      const k = m + '|' + key;
      byMuscleWeek[k] = (byMuscleWeek[k]||0) + (b.sets||[]).filter(performed).length;
    }
  }
  const window = [...weekSet].sort().slice(-weeks);
  if(window.length < 2) return { goal, weeks: window.length, entries: [], advice: 'Log a couple of weeks — volume balance needs a baseline.', n: 0 };
  const perMuscle = {};
  for(const [k, sets] of Object.entries(byMuscleWeek)){
    const idx = k.lastIndexOf('|');
    const m = k.slice(0, idx), w = k.slice(idx+1);
    if(!window.includes(w)) continue;
    (perMuscle[m] = perMuscle[m] || []).push(sets);
  }
  const entries = priority.map((muscle, rank)=> {
    const weekly = perMuscle[muscle] || [];
    const avg = weekly.length ? weekly.reduce((a,b)=>a+b,0)/weekly.length : 0;
    return { muscle, rank, avgWeeklySets: Math.round(avg*10)/10, weeks: weekly.length };
  });
  const total = entries.reduce((a,e)=> a + e.avgWeeklySets, 0);
  if(!total) return { goal, weeks: window.length, entries, advice: 'No resistance volume logged yet — log some sets to judge balance.', n: 0 };
  const expected = 1/priority.length;
  const verdicts = entries.map(e=> {
    const share = total ? e.avgWeeklySets/total : 0;
    let verdict = 'balanced';
    if(e.avgWeeklySets === 0) verdict = 'under';
    else if(share < expected*0.5) verdict = 'under';
    else if(share > expected*1.6) verdict = 'over';
    return { ...e, share: Math.round(share*100), expectedPct: Math.round(expected*100), verdict };
  });
  const under = verdicts.filter(v=> v.verdict==='under');
  const over = verdicts.filter(v=> v.verdict==='over');
  let advice;
  if(!under.length && !over.length) advice = `Volume looks balanced across your ${goal} priorities — keep progressing load or reps where RIR ≥2.`;
  else {
    const worstUnder = under.sort((a,b)=> a.share - b.share)[0];
    const worstOver = over.sort((a,b)=> b.share - a.share)[0];
    if(worstUnder && worstOver) advice = `${worstUnder.muscle} is getting only ${worstUnder.avgWeeklySets} sets/week (${worstUnder.share}% of volume) while ${worstOver.muscle} dominates — swap a ${worstOver.muscle} block for ${worstUnder.muscle} work.`;
    else if(worstUnder) advice = `${worstUnder.muscle} is getting only ${worstUnder.avgWeeklySets} sets/week — add one ${worstUnder.muscle} session for balance.`;
    else advice = `${worstOver.muscle} is ${worstOver.share}% of your volume — trim a ${worstOver.muscle} block and reinvest the time elsewhere.`;
  }
  return { goal, weeks: window.length, entries: verdicts, advice, n: window.length };
}

// Extract future recommendations from workout notes (e.g. "next time try 22kg", "add a set")
export function extractNoteRecommendations(history){
  const out=[];
  for(const h of history||[]){
    const note = String(h.note || '').trim();
    const lower = note.toLowerCase();
    const tags = new Set(h.noteTags || []);
    const hints=[];
    const loadM = note.match(/(\d+(?:\.\d+)?)\s*(kg|lb)\b/i);
    if(loadM) hints.push(`suggested load ${loadM[1]} ${loadM[2].toLowerCase()}`);
    if(/add.*set|extra set/.test(lower)) hints.push('add a set');
    if(/deload|easier|lighter/.test(lower)) hints.push('consider deload');
    if(/form|technique|rom|depth/.test(lower) || tags.has('form-focus')) hints.push('form focus noted');
    if(hints.length) out.push({ dateISO: h.dateISO, note: note || 'Structured session note', hints });
  }
  return out;
}

// Planned vs completed helper is in data.js; re-export a thin wrapper for analytics consumers
export function plannedVsCompletedStats(schedule, history){
  // kept here for convenience; implementation lives in data.js to avoid cycle — inline simple version
  const doneIds = new Set((history||[]).map(h=> h.id));
  const total = schedule?.sessions?.length||0;
  const done = (schedule?.sessions||[]).filter(s=> doneIds.has(s.id) || s.status==='done').length;
  return { total, done, adherence: total? Math.round(done/total*100)/100 : null };
}

// ── Validation analytics ──────────────────────────────────────────────
// These turn logged history + readiness into evidence about whether the engine's
// rules (readiness, deloads, recommendations) actually track real performance.

function pearson(xs, ys){
  const n = xs.length;
  if(n < 2) return null;
  const mx = xs.reduce((a,b)=>a+b,0)/n, my = ys.reduce((a,b)=>a+b,0)/n;
  let num=0, dx=0, dy=0;
  for(let i=0;i<n;i++){ num += (xs[i]-mx)*(ys[i]-my); dx += (xs[i]-mx)**2; dy += (ys[i]-my)**2; }
  if(dx===0 || dy===0) return null;
  return num/Math.sqrt(dx*dy);
}

// Readiness ↔ performance: correlate each session's readiness score (same day, or
// nearest prior log within 3 days) with how that session actually went — average set
// RPE (lower = better) and total volume. Validates the readiness model against
// real logged effort instead of trusting the score on faith.
export function readinessPerformanceCorrelation(history, readinessLog){
  const byDate = new Map((readinessLog||[]).map(r=> [r.dateISO, Number(r.score)]));
  const scoreFor = (dateISO)=>{
    if(byDate.has(dateISO)) return byDate.get(dateISO);
    const t = Date.parse(dateISO+'T00:00:00');
    let best=null, bestD=3*86400000;
    for(const [d, s] of byDate){ const diff = t - Date.parse(d+'T00:00:00'); if(diff>=0 && diff<=bestD){ bestD=diff; best=s; } }
    return best;
  };
  const rpePairs=[], volPairs=[];
  for(const h of history||[]){
    const s = scoreFor(h.dateISO);
    if(s==null) continue;
    let vol=0; const rpes=[];
    for(const b of h.blocks||[]) for(const st of b.sets||[]){
      if(!performed(st)) continue;
      vol += (Number(st.reps)||0)*(Number(st.weightKg)||0);
      if(st.rpe != null && String(st.rpe).trim()!==''){ const r=Number(st.rpe); if(Number.isFinite(r)) rpes.push(r); }
    }
    if(rpes.length) rpePairs.push([s, rpes.reduce((a,b)=>a+b,0)/rpes.length]);
    if(vol>0) volPairs.push([s, vol]);
  }
  const rRPE = pearson(rpePairs.map(p=>p[0]), rpePairs.map(p=>p[1]));
  const rVolume = pearson(volPairs.map(p=>p[0]), volPairs.map(p=>p[1]));
  const round = v=> v==null? null : Math.round(v*1000)/1000;
  let interpretation;
  if(rpePairs.length < 5) interpretation = 'Not enough matched sessions to judge readiness yet.';
  else if(rRPE != null && rRPE < -0.2) interpretation = 'Readiness tracks session difficulty — higher readiness precedes easier sessions.';
  else if(rRPE != null && rRPE > 0.2) interpretation = 'Readiness is inverted — sessions feel harder on high-readiness days.';
  else interpretation = 'Weak link between readiness and session RPE — treat the score as a light signal.';
  return { n: rpePairs.length, nVolume: volPairs.length, rRPE: round(rRPE), rVolume: round(rVolume), interpretation };
}

// Deload outcomes: find volume-cut weeks (≤75% of the prior week) and measure whether
// strength (mean e1RM) improved in the following fortnight. Validates deload triggers
// against real post-deload performance.
export function deloadOutcomes(history){
  const wv = weeklyVolume(history||[]);
  if(wv.length < 4) return { n: 0, events: [], improvedRate: null, note: 'Need 4+ weeks of data to judge deloads.' };
  const events=[];
  const meanE1rmForWeeks = (weeks)=>{
    const wk = new Set(weeks.filter(Boolean));
    const vals=[];
    for(const h of history||[]){
      if(!wk.has(weekKey(h.dateISO))) continue;
      for(const b of h.blocks||[]) for(const s of b.sets||[]){
        if(!performed(s)) continue;
        const w=Number(s.weightKg)||0, r=Number(String(s.reps).match(/\d+/)?.[0]||s.reps)||0;
        if(w>0 && r>0) vals.push(w*(1+r/30));
      }
    }
    return vals.length? vals.reduce((a,b)=>a+b,0)/vals.length : null;
  };
  for(let i=1;i<wv.length;i++){
    const prev=wv[i-1].vol, cur=wv[i].vol;
    if(prev>0 && cur <= prev*0.75){
      const before = meanE1rmForWeeks([wv[i-2]?.week, wv[i-1]?.week]);
      const after = meanE1rmForWeeks([wv[i+1]?.week, wv[i+2]?.week]);
      if(before && after){
        const change = (after-before)/Math.max(1,before);
        events.push({ deloadWeek: wv[i].week, volumeCutPct: Math.round((1-cur/prev)*100), next2wE1rmChangePct: Math.round(change*1000)/10, improved: change > 0.005 });
      }
    }
  }
  const improvedRate = events.length ? Math.round(events.filter(e=>e.improved).length/events.length*100) : null;
  return { n: events.length, events, improvedRate, note: improvedRate==null ? 'No deload weeks detected.' : `Deloads preceded strength gains in the next fortnight ${improvedRate}% of the time.` };
}

// Mesocycle comparison: chunk history into ~4-week blocks and compare the last cycle
// to the previous one (avg e1RM, volume, session count).
export function mesocycleComparison(history){
  const sessions = (history||[]).filter(h=> h.dateISO).sort((a,b)=> a.dateISO.localeCompare(b.dateISO));
  if(sessions.length < 8) return { cycles: [], note: 'Need 8+ sessions (roughly two cycles) to compare.' };
  const blocks=[];
  let cur=null, curStart=0;
  for(const h of sessions){
    const t = Date.parse(h.dateISO+'T00:00:00');
    if(!cur){ cur={sessions:1, e1rms:[], volume:0}; curStart=t; blocks.push(cur); }
    else if(t - curStart >= 28*86400000){ cur={sessions:1, e1rms:[], volume:0}; curStart=t; blocks.push(cur); }
    else cur.sessions++;
    for(const b of h.blocks||[]) for(const s of b.sets||[]){
      if(!performed(s)) continue;
      const w=Number(s.weightKg)||0, r=Number(String(s.reps).match(/\d+/)?.[0]||s.reps)||0;
      cur.volume += (Number(s.reps)||0)*w;
      if(w>0 && r>0) cur.e1rms.push(w*(1+r/30));
    }
  }
  const cycles = blocks.map((bl,i)=> ({
    index: i+1, sessions: bl.sessions,
    volume: Math.round(bl.volume),
    avgE1rm: bl.e1rms.length? Math.round(bl.e1rms.reduce((a,b)=>a+b,0)/bl.e1rms.length*10)/10 : null,
  }));
  const last = cycles[cycles.length-1], prev = cycles[cycles.length-2];
  if(!prev) return { cycles, note: 'One cycle so far — log another to compare.' };
  const comparison = {
    e1rmChangePct: last.avgE1rm && prev.avgE1rm ? Math.round((last.avgE1rm/prev.avgE1rm - 1)*1000)/10 : null,
    volumeChangePct: prev.volume ? Math.round((last.volume/prev.volume - 1)*1000)/10 : null,
    sessionChange: last.sessions - prev.sessions,
  };
  return { cycles, last, previous: prev, comparison, note: `Cycle ${last.index} vs cycle ${prev.index}.` };
}

// Completion by exercise: which planned exercises get skipped most. Deepens the
// planned-vs-completed view from a single adherence number to per-exercise detail.
export function completionByExercise(schedule, history){
  const planned = new Map();
  for(const s of (schedule?.sessions||[])) for(const b of s.blocks||[]) planned.set(b.exerciseId, (planned.get(b.exerciseId)||0)+1);
  if(!planned.size) return { total: 0, byExercise: [] };
  const done = new Map();
  const doneIds = new Set((history||[]).map(h=> h.id));
  for(const s of (schedule?.sessions||[])){
    if(!doneIds.has(s.id) && s.status!=='done') continue;
    for(const b of s.blocks||[]) done.set(b.exerciseId, (done.get(b.exerciseId)||0)+1);
  }
  const byExercise = [...planned.entries()].map(([id, n])=> {
    const d = done.get(id)||0;
    return { exerciseId: id, planned: n, done: d, skipped: n-d, completionPct: Math.round(d/n*100) };
  }).sort((a,b)=> b.skipped - a.skipped);
  return { total: byExercise.length, byExercise };
}

// Recommendation follow-through: when the user logs at least what recommendNext advised,
// did their e1RM gain on that exercise beat sessions where they under-delivered?
// Measures both acceptance and whether recommendations improve future performance.
export function longitudinalOutcomes(history, schedule = null, { weeks = 4 } = {}){
  const sessions = (history||[]).slice().sort((a,b)=> String(a.dateISO).localeCompare(b.dateISO));
  if(!sessions.length) return { note: 'No history yet — log sessions to measure longitudinal outcomes.', n: 0 };
  // strength progression: slope of e1rm over time per exercise, aggregated
  const byEx = new Map();
  for(const h of sessions) for(const b of h.blocks||[]) for(const s of b.sets||[]){
    if(!performed(s)) continue;
    const w=Number(s.weightKg)||0, r=Number(String(s.reps).match(/\d+/)?.[0]||s.reps)||0;
    if(!(w>0 && r>0)) continue;
    const e1=w*(1+r/30);
    if(!byEx.has(b.exerciseId)) byEx.set(b.exerciseId, []);
    byEx.get(b.exerciseId).push({ dateISO: h.dateISO, e1 });
  }
  const strengthProgression = [...byEx.entries()].map(([exerciseId, pts])=> {
    const ys = pts.map(p=> p.e1);
    const xs = ys.map((_,i)=> i);
    const n = ys.length;
    if(n < 2) return { exerciseId, n, slope: 0, changePct: null };
    const mx = xs.reduce((a,b)=> a+b,0)/n, my = ys.reduce((a,b)=> a+b,0)/n;
    let num=0, den=0; for(let i=0;i<n;i++){ num+=(xs[i]-mx)*(ys[i]-my); den+=(xs[i]-mx)**2; }
    const slope = den ? num/den : 0;
    const changePct = ys[0] ? Math.round((ys[ys.length-1]/ys[0]-1)*1000)/10 : null;
    return { exerciseId, n, slope: Math.round(slope*100)/100, changePct };
  });
  // workout completion & adherence
  const adherence = schedule ? (()=> {
    const total = schedule.sessions?.length || 0;
    const done = new Set(sessions.map(h=> h.id));
    const completed = (schedule.sessions||[]).filter(s=> done.has(s.id)).length;
    return { total, completed, adherencePct: total ? Math.round(completed/total*1000)/10 : null };
  })() : { total: null, completed: sessions.length, adherencePct: null, note: 'Provide a schedule to measure planned vs completed adherence.' };
  // volume progression
  const wv = weeklyVolume(history);
  const volumeProgression = wv.length >= 2 ? { weeks: wv, first: wv[0]?.vol || 0, last: wv[wv.length-1]?.vol || 0, changePct: wv[0]?.vol ? Math.round((wv[wv.length-1].vol / wv[0].vol - 1)*1000)/10 : null } : { weeks: wv, changePct: null, note: 'Need 2+ weeks to judge volume trend.' };
  // exercise retention: how many exercises introduced still appear in last 2 weeks
  const allExercises = new Set(sessions.flatMap(h=> (h.blocks||[]).map(b=> b.exerciseId)));
  const recent = new Set(sessions.slice(-6).flatMap(h=> (h.blocks||[]).map(b=> b.exerciseId)));
  const retention = allExercises.size ? { introduced: allExercises.size, retained: recent.size, retentionPct: Math.round(recent.size / allExercises.size * 1000)/10 } : { introduced: 0, retained: 0, retentionPct: null };
  // progression failures: hold decisions that preceded regression?
  const progressionFailures = (()=> {
    let failures = 0, total = 0;
    for(const [exerciseId, pts] of byEx.entries()){
      if(pts.length < 3) continue;
      for(let i=1;i<pts.length;i++){
        total++;
        if(pts[i].e1 < pts[i-1].e1 * 0.95) failures++;
      }
    }
    return { n: total, failures, failureRate: total ? Math.round(failures/total*1000)/10 : null };
  })();
  return {
    coverage: { sessions: sessions.length, weeks: wv.length, exercises: allExercises.size },
    strengthProgression,
    workoutCompletion: { completed: sessions.length, adherence },
    volumeProgression,
    exerciseRetention: retention,
    progressionFailures,
    note: 'Descriptive trends only; do not claim superior hypertrophy or strength without controlled real evidence. Use these series as longitudinal inputs to future validation.',
  };
}

export function recommendationFollowThrough(history){
  const byEx = new Map();
  for(const h of history||[]) for(const b of h.blocks||[]) {
    if(!byEx.has(b.exerciseId)) byEx.set(b.exerciseId, []);
    const best = (b.sets||[]).filter(performed).map(s=> ({ w:Number(s.weightKg)||0, r:Number(String(s.reps).match(/\d+/)?.[0]||s.reps)||0 })).filter(x=> x.w>0||x.r>0);
    if(best.length) byEx.get(b.exerciseId).push({ dateISO:h.dateISO, sets: best });
  }
  let followed=0, total=0; const gainsF=[], gainsN=[];
  const e1 = s=> (s.w||0)*(1+(s.r||0)/30);
  for(const [exId, sessions] of byEx){
    if(sessions.length < 3) continue;
    for(let i=1;i<sessions.length;i++){
      const slice = history.filter(h=> h.dateISO < sessions[i].dateISO);
      if(!slice.some(h=> (h.blocks||[]).some(b=> b.exerciseId===exId))) continue;
      const rec = recommendNext({ exerciseId: exId, history: slice });
      const actual = sessions[i].sets[0], prev = sessions[i-1].sets[0];
      if(!actual || !prev) continue;
      if(rec.reps == null && (rec.load==null || rec.load<=0)) continue;
      const gain = e1(actual) - e1(prev);
      const met = (rec.reps==null || actual.r >= rec.reps) && (rec.load==null || rec.load<=0 || actual.w >= rec.load);
      total++; if(met) followed++;
      (met? gainsF : gainsN).push(gain);
    }
  }
  const avg = arr=> arr.length? arr.reduce((a,b)=>a+b,0)/arr.length : null;
  const avgF = avg(gainsF), avgN = avg(gainsN);
  const round = v=> v==null? null : Math.round(v*10)/10;
  return {
    n: total,
    followedPct: total? Math.round(followed/total*100) : null,
    avgE1rmGainFollowed: round(avgF),
    avgE1rmGainNotFollowed: round(avgN),
    differential: (avgF!=null && avgN!=null)? round(avgF-avgN) : null,
    note: total ? 'Positive differential = following recommendations precedes better e1RM gains.' : 'Not enough data yet.',
  };
}

// Observed prescription follow-through: scored ONLY from the ACTIVE immutable
// snapshot stored on each saved history block (`block.prescription`) — the
// exact revision that governed the block when it was completed. Superseded
// revisions live in `block.prescriptionHistory` and are audit-only: they are
// never added to the denominator and never mixed with the active scoring.
// Legacy blocks without a snapshot are excluded — never reconstructed, never
// counted as compliant. One prescribed set is one target: it counts as met only
// when the logged set at that position was completed and met the stored
// reps/load/assist targets.
function prescriptionRepTarget(rx){
  if(rx?.prescribedReps != null && Number.isFinite(Number(rx.prescribedReps))) return Number(rx.prescribedReps);
  const range = String(rx?.prescribedRepRange || '').match(/\d+/g)?.map(Number) || [];
  return range.length ? range[0] : null;
}

// Follow-through scores each set against the ONE active prescription revision
// that governs it, via stable set identity (`setId`/`plannedSlot`/
// `governingPrescriptionId`) plus the `removedSlots` ledger — never the raw
// array position and never a summed `prescribedSets`. So a three-set workout
// that did two bench sets then swapped the last slot has exactly three governed
// targets, split across the two revisions, and a "+ Set" row (or a removed slot)
// is reported in its own bucket, never inflating the denominator. Superseded
// revisions in `prescriptionHistory` stay audit-only. Legacy records with no set
// identity fall back to the conservative position count — never fabricating
// attribution they do not have.
export function observedPrescriptionFollowThrough(history){
  const ordered = (history || []).slice().sort((a, b)=> String(a?.dateISO || '').localeCompare(String(b?.dateISO || '')));
  const workouts = new Set();
  const exercises = new Set();
  const attempted = new Set();
  let governedTargets = 0, setsCompleted = 0, repTargetsMet = 0, loadTargetsMet = 0, completeTargets = 0;
  let skippedSets = 0, failedSets = 0, removedSets = 0, userAddedSets = 0, extraSets = 0;
  const assess = (rx, set)=>{
    const reps = Number(String(set.reps).match(/\d+/)?.[0] || set.reps) || 0;
    const weightKg = Number(set.weightKg) || 0;
    const assistedKg = Number(set.assistedKg) || 0;
    const repTarget = prescriptionRepTarget(rx);
    const loadTarget = rx.prescribedLoadKg != null && Number(rx.prescribedLoadKg) > 0 ? Number(rx.prescribedLoadKg) : null;
    const assistTarget = rx.prescribedAssistKg != null ? Number(rx.prescribedAssistKg) : null;
    const repsOk = repTarget == null || reps >= repTarget;
    const loadOk = loadTarget == null || weightKg >= loadTarget;
    const assistOk = assistTarget == null || assistedKg <= assistTarget;
    return { repsOk, loadOk, complete: repsOk && loadOk && assistOk };
  };
  for(const session of ordered){
    let sessionHasSnapshot = false;
    for(const block of session?.blocks || []){
      const rx = block?.prescription;
      if(!rx || typeof rx !== 'object') continue;
      const rxId = rx.prescriptionId;
      const sets = block.sets || [];
      const userAddedHere = sets.filter(s=> s && s.origin === 'user-added').length;
      userAddedSets += userAddedHere;
      const outcomes = activePrescriptionOutcomes(block, rx);
      if(!(outcomes.targets > 0)) continue;
      sessionHasSnapshot = true;
      exercises.add(block.exerciseId);
      governedTargets += outcomes.targets;
      if(outcomes.identified){
        const foreign = sets.filter(s=> s && s.origin !== 'user-added' && s.governingPrescriptionId !== rxId).length;
        extraSets += userAddedHere + foreign;
        let doneHere = 0;
        for(const set of outcomes.live){
          if(set.failed){ failedSets++; continue; }
          if(!set.completed || set.skipped){ skippedSets++; continue; }
          doneHere++;
          const { repsOk, loadOk, complete } = assess(rx, set);
          if(repsOk) repTargetsMet++;
          if(loadOk) loadTargetsMet++;
          if(complete) completeTargets++;
        }
        removedSets += (outcomes.removed || []).length;
        setsCompleted += doneHere;
        if(doneHere) attempted.add(block.exerciseId);
        continue;
      }
      // Legacy path (no per-set identity): position-based, unchanged.
      const targets = outcomes.targets;
      const completed = sets.filter(s=> s?.completed && !s?.failed && !s?.skipped);
      if(completed.length) attempted.add(block.exerciseId);
      setsCompleted += Math.min(completed.length, targets);
      skippedSets += sets.filter(s=> s?.skipped).length;
      failedSets += sets.filter(s=> s?.failed).length;
      extraSets += Math.max(0, sets.length - targets);
      for(let i = 0; i < targets; i++){
        const set = sets[i];
        if(!set?.completed || set.failed || set.skipped) continue;
        const { repsOk, loadOk, complete } = assess(rx, set);
        if(repsOk) repTargetsMet++;
        if(loadOk) loadTargetsMet++;
        if(complete) completeTargets++;
      }
    }
    if(sessionHasSnapshot && session?.id) workouts.add(session.id);
  }
  const pct = governedTargets ? Math.round(completeTargets / governedTargets * 100) : null;
  return {
    source: 'observed',
    workouts: workouts.size,
    exercises: exercises.size,
    attempted: attempted.size,
    governedTargets,
    prescribedSets: governedTargets,
    setsCompleted,
    repTargetsMet,
    loadTargetsMet,
    completeTargets,
    skippedSets,
    failedSets,
    removedSets,
    userAddedSets,
    extraSets,
    followThroughPct: pct,
    note: governedTargets ? 'Scored against the prescription revision governing each set slot — never reconstructed, never double-counted.' : 'No stored prescriptions yet — legacy sessions are excluded, never fabricated.',
  };
}

// Rest actually taken between consecutive completed sets of one exercise,
// from the per-set completion stamp (`doneAtMs`) the Gym Mode runner records.
// Gaps under 10 s (double tap) or over 15 min (left the gym floor) are noise.
// Returns per-lift median seconds vs the prescribed rest, and flags a lift
// whose median is under 60% of prescribed across >= 4 measured gaps.
export function restTakenByExercise(history, { minGaps = 4 } = {}) {
  const acc = new Map();
  for (const w of Array.isArray(history) ? history : []) {
    for (const b of w?.blocks || []) {
      const presc = Number(b?.restSec);
      if (!b?.exerciseId || !Number.isFinite(presc) || presc <= 0) continue;
      const sets = (b.sets || []).filter(
        (s) => s?.completed && Number(s.doneAtMs) > 0,
      );
      for (let i = 1; i < sets.length; i++) {
        const gap =
          (Number(sets[i].doneAtMs) - Number(sets[i - 1].doneAtMs)) / 1000;
        if (gap < 10 || gap > 900) continue;
        const e = acc.get(b.exerciseId) || {
          exerciseId: b.exerciseId,
          gaps: [],
          prescribed: [],
        };
        e.gaps.push(gap);
        e.prescribed.push(presc);
        acc.set(b.exerciseId, e);
      }
    }
  }
  const med = (a) => {
    const x = [...a].sort((p, q) => p - q),
      m = x.length >> 1;
    return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2;
  };
  return [...acc.values()]
    .map((e) => {
      const medianSec = Math.round(med(e.gaps)),
        prescribedSec = Math.round(med(e.prescribed));
      return {
        exerciseId: e.exerciseId,
        gaps: e.gaps.length,
        medianSec,
        prescribedSec,
        tooShort: e.gaps.length >= minGaps && medianSec < prescribedSec * 0.6,
      };
    })
    .sort((a, b) => Number(b.tooShort) - Number(a.tooShort) || b.gaps - a.gaps);
}
