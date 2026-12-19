import { useMemo, useRef, useState } from 'react';
import { reviewCompletedWeek, weekOf } from '../lib/mesocycle.js';
import { acknowledgeWeeklyReview } from '../services/settingsService.js';
import { e1rm } from '../lib/progression.js';
import { EXERCISE_BY_ID } from '../lib/data.js';
import { totalVolumeKg } from '../lib/store.js';
import { confidenceLanguage } from '../lib/performance.js';
import { readinessTrend, readinessCoverageTrend, readinessCoverageLine } from '../lib/readinessLog.js';
import { buildWeeklyReviewMarkdown, isDeloadPlanned, readinessVerdictLabel } from '../lib/weeklyReviewMarkdown.js';
import { shareTextAsFile } from '../lib/nativeShare.js';

const pctDelta = (a,b)=> b>0 ? Math.round((a-b)/b*1000)/10 : null;
const exName = (id)=> EXERCISE_BY_ID[id]?.name || id;

// The signature Weekly Review. Answers four questions in order:
//   1. What did I do?      — completion + volume
//   2. Did I improve?      — per-exercise performance, with honest evidence
//   3. What did Arise notice? — the narrative signals (flat exposures, hot targets, PRs)
//   4. What changes next week? — the engine's directives, each with its reason
// Analytics are converted into decisions; nothing here is a metric wall.
export default function WeeklyReviewCard({ store, setStore }){
  const [reasonOverrides,setReasonOverrides]=useState(()=>new Map());
  const [exportNote,setExportNote]=useState(null);
  const cardRef=useRef(null);

  const data = useMemo(()=>{
    try{
      const review = reviewCompletedWeek({ schedule: store.activeSchedule, history: store.history||[], readinessLog: store.readinessLog||[], availableEquipment: store.onboarding?.equipment||[], policy: store.preferences?.progressionPolicy || 'standard' });
      if(!review.ready) return null;
      const ackKey = `week:${review.reviewedWeekKey}`;
      if((store.lastWeeklyReviewAck||'') === ackKey) return null;

      const wkSessions = (store.history||[]).filter(h=> weekOf(h.dateISO)===review.reviewedWeekKey);
      const allPrev = (store.history||[]).filter(h=> weekOf(h.dateISO)<review.reviewedWeekKey);
      const previousWeekKey = [...new Set(allPrev.map(h=> weekOf(h.dateISO)).filter(Boolean))].sort().at(-1);
      const prevSessions = previousWeekKey ? allPrev.filter(h=> weekOf(h.dateISO)===previousWeekKey) : [];

      const volW = totalVolumeKg(wkSessions), volP = totalVolumeKg(prevSessions);
      const volumeDelta = volP>0 ? pctDelta(volW, volP) : null;

      // ── Did I improve? Per-exercise comparable performance ──
      const bestOf = (sessions)=>{
        const map = new Map();
        for(const h of sessions) for(const b of h.blocks||[]) for(const s of b.sets||[]){
          if(s.failed || s.skipped) continue;
          const v = e1rm(Number(s.weightKg)||0, Number(s.reps)||0);
          if(v > 0) map.set(b.exerciseId, Math.max(map.get(b.exerciseId)||0, v));
        }
        return map;
      };
      const weekBest = bestOf(wkSessions), prevBest = bestOf(prevSessions);
      const exposuresBefore = new Map();
      for(const h of allPrev) for(const b of h.blocks||[]) exposuresBefore.set(b.exerciseId, (exposuresBefore.get(b.exerciseId)||0)+1);

      const improved = [], steady = [], insufficient = [];
      for(const [id, cur] of weekBest){
        const before = prevBest.get(id) || 0;
        const exposures = exposuresBefore.get(id)||0;
        const name = exName(id);
        if(before <= 0 || exposures < 2){ insufficient.push(name); continue; }
        const delta = (cur-before)/before;
        if(delta >= 0.02) improved.push({ name, deltaPct: Math.round(delta*100), conf: exposures >= 6 ? 'high' : exposures >= 4 ? 'medium' : 'low' });
        else if(delta <= -0.02) steady.push({ name, note:'a little down on last time' });
        else steady.push({ name, note:'level with last time' });
      }

      // ── What did Arise notice? ──
      const noticed = [];
      for(const [id, cur] of weekBest){
        const before = prevBest.get(id)||0;
        if(before > 0 && (cur-before)/before >= 0.02 && improved.length <= 4){
          // reaching the top of the rep range twice is a real, named signal
          let topRange = 0;
          for(const h of wkSessions) for(const b of h.blocks||[]) if(b.exerciseId===id) for(const s of b.sets||[]){
            if(!s.failed && !s.skipped && Number(s.rpe) >= 8) topRange++;
          }
          if(topRange >= 2) noticed.push(`${exName(id)}: you pushed hard in ${topRange} sets — the load increase is earned.`);
        }
      }
      const flatExposures = [];
      for(const [id] of weekBest){
        const before = prevBest.get(id)||0, cur = weekBest.get(id)||0;
        if(before > 0 && Math.abs(cur-before)/before < 0.02 && (exposuresBefore.get(id)||0) >= 3) flatExposures.push(exName(id));
      }
      if(flatExposures.length) noticed.push(`${flatExposures.slice(0,3).join(', ')}: flat across three or more exposures — a change of stimulus is the plan, not more grinding.`);
      // Recovery: the engine's GRADUATED verdict (review.readinessDecision —
      // the same classifyReadiness output the directives already reason from)
      // instead of the naive "average of the newest 8 rows" this block used
      // before: those rows could be months old, and the average never knew
      // whether the engine considered the week as-planned or on the edge.
      const rd = review.readinessDecision || null;
      const verdict = readinessVerdictLabel(rd);
      if(verdict){
        noticed.push(`Recovery: ${verdict}${rd.score != null ? ` — ${rd.score} pts, ${rd.confidence || 'low'} confidence` : ''}.`);
      } else {
        noticed.push('Recovery: not enough logged to read fatigue yet — a couple of check-ins and this sharpens.');
      }
      // Direction read of the log (last 14 days) — the SAME source the
      // Progress "Am I improving?" card uses, so the two surfaces can never
      // disagree about which way recovery is moving. Quoted only when the
      // helper would actually call a direction; sparse logs stay honest.
      const trend = readinessTrend(store.readinessLog || [], {});
      if(trend.available){
        noticed.push(`Recovery trend: ${trend.direction} — ${trend.recentAvg} recently vs ${trend.prevAvg} before, over ${trend.entries} check-ins in ${trend.windowDays} days.`);
      }
      // Coverage is named because it IS the evidence: a verdict without the
      // half-dozen check-ins behind it is a weaker read, and the user should
      // see which week actually produced it. The cross-week framing (a
      // coverage RUN, not one reviewed week) is the streak-style reminder:
      // what matters is weeks touched, and the line never guilts.
      const readinessInWeek = (store.readinessLog||[]).filter(r=> r?.dateISO && weekOf(String(r.dateISO).slice(0, 10)) === review.reviewedWeekKey).length;
      noticed.push(readinessInWeek
        ? `Evidence: ${readinessInWeek} readiness check-in${readinessInWeek === 1 ? '' : 's'} logged in the reviewed week.`
        : 'No check-ins from the reviewed week — log one from Today to keep this read current.');
      const coverageLine = readinessCoverageLine(readinessCoverageTrend(store.readinessLog || [], { weeks: 4 }));
      if(coverageLine) noticed.push(coverageLine);
      if(!noticed.length && !improved.length && !steady.length) noticed.push('Not enough logged work this week to say much yet. Two or three sessions and the picture sharpens.');

      // New PRs: best e1RM exceeds every prior session per exercise.
      let prs = 0; const seen = new Set();
      for(const h of wkSessions) for(const b of h.blocks||[]) for(const s of b.sets||[]){
        const v = e1rm(Number(s.weightKg)||0, Number(s.reps)||0);
        if(!seen.has(b.exerciseId) && v > 0 && v > (prevBest.get(b.exerciseId)||0) && (exposuresBefore.get(b.exerciseId)||0) >= 1){ prs++; seen.add(b.exerciseId); }
      }

      // ── What did Arise learn? Only conclusions with real evidential force:
      //    the user's own concluded experiments (result + confidence, verbatim
      //    from evaluateExperiment). A single bad session is never a learning. ──
      const learned = (store.experiments || [])
        .filter(e=> e?.id && !e.deletedAt && e.status === 'completed')
        .slice(0, 2)
        .map(e=> ({
          question: e.question || e.name || 'Training experiment',
          result: e.result || 'inconclusive',
          confidence: e.confidence || 'low',
          note: e.conclusionNote || null,
        }));

      return {
        review, ackKey,
        weekNumber: review.targetWeekNumber > 1 ? review.targetWeekNumber-1 : null,
        completion: { done: review.completedSessionCount ?? wkSessions.length, total: review.reviewedSessionCount ?? wkSessions.length },
        volumeKg: volW,
        volumeDelta,
        improved, steady, insufficient, noticed, prs, learned,
        readinessInWeek,
      };
    }catch{ return null; }
  },[store]);

  if(!data || !data.review) return null;
  const { review } = data;
  const structural = review.directives.filter(d=>d.kind!=='hold');
  const deloadPlanned = isDeloadPlanned(review);
  const directiveKey = (d)=>`${review.reviewedWeekKey}:${d.exerciseId}:${d.kind}:${d.toExerciseId||''}`;
  const reasonId = (d)=>`weekly-reason-${directiveKey(d).replace(/[^a-zA-Z0-9_-]/g,'-')}`;
  // Rotation reasons start open; every other reason starts closed. Overrides
  // are keyed by review week so one week's choices never leak into the next.
  const isReasonOpen = (d)=>{
    const key = directiveKey(d);
    return reasonOverrides.has(key) ? reasonOverrides.get(key) : d.kind==='rotate';
  };
  const toggleReason = (d)=>{
    const key = directiveKey(d);
    setReasonOverrides(current=>new Map(current).set(key,!isReasonOpen(d)));
  };
  const allReasonsOpen = structural.length>0 && structural.every(isReasonOpen);
  const toggleAllReasons = ()=>{
    const open = !allReasonsOpen;
    setReasonOverrides(new Map(structural.map(d=>[directiveKey(d),open])));
  };
  const fmtDir = (d)=>{
    const name = exName(d.exerciseId);
    if(d.kind==='add-sets') return `${name}: sets → ${d.sets}`;
    if(d.kind==='deload'||d.kind==='reduce-sets'||d.kind==='recovery-session') return `${name}: ${d.sets} sets (recovery)`;
    if(d.kind==='rotate') return `${name} → ${exName(d.toExerciseId)}`;
    return `${name}: hold`;
  };

  const accept = ()=>{
    const card = cardRef.current;
    try{ setStore(acknowledgeWeeklyReview(store, data.ackKey)); }catch{}
    // Acknowledging can remove this card. If it does, keep keyboard users
    // oriented instead of leaving focus on the document body.
    requestAnimationFrame(()=> {
      if(card?.isConnected === false && document.activeElement === document.body){
        document.getElementById('main')?.focus({ preventScroll:true });
      }
    });
  };

  return (
    <section ref={cardRef} className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Weekly review">
      <div className="flex items-baseline gap-2">
        <p className="text-sm font-extrabold tracking-tight">Your week{data.weekNumber != null ? ` — week ${data.weekNumber}` : ''}</p>
        <span className={`ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full border ${structural.length?'border-success text-success':'border-line text-ink3'}`}>{structural.length?`${structural.length} change${structural.length===1?'':'s'} next week`:'no changes needed'}</span>
      </div>

      {/* 1. What did I do? */}
      <div className="rounded-lg bg-surface2 px-3 py-2">
        <p className="text-sm font-bold">{data.completion.done}/{data.completion.total} workouts completed</p>
        <p className="text-[11px] text-ink3">{data.volumeKg.toLocaleString()} kg of work{data.volumeDelta != null ? ` · ${data.volumeDelta > 0 ? '+' : ''}${data.volumeDelta}% volume vs last week` : ''}</p>
      </div>

      {/* Deload as a first-class state */}
      {deloadPlanned && (
        <div className="rounded-lg bg-reviewsoft border border-review/30 px-3 py-2" role="status">
          <p className="text-xs font-bold text-review">🔄 Deload week ahead</p>
          <p className="text-[11px] text-ink2 leading-snug">Next week's volume is reduced on purpose — the plan is the deload. Keep the loads honest, let the fatigue clear.</p>
        </div>
      )}

      {/* 2. Did I improve? */}
      <div className="rounded-lg bg-surface2 px-3 py-2 space-y-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Did I improve?</p>
        <p className="text-[10px] text-ink3">Confidence is per-row — Arise only calls a change strong when several comparable sessions agree.</p>
        {data.improved.map((row)=> (
          <p key={row.name} className="text-xs"><span className="font-semibold">{row.name}</span> <span className="text-success font-bold">↑ {row.deltaPct}%</span> <span className="text-ink3">estimated 1RM vs your last comparable session{row.conf ? ` · ${row.conf} confidence` : ''}</span></p>
        ))}
        {data.steady.map((row)=> (
          <p key={row.name} className="text-xs"><span className="font-semibold">{row.name}</span> <span className="text-ink3">— {row.note}</span></p>
        ))}
        {!!data.insufficient.length && (
          <p className="text-[11px] text-ink3">No clear trend yet on {data.insufficient.slice(0,3).join(', ')} — Arise needs a couple of comparable sessions per exercise first.</p>
        )}
        {!data.improved.length && !data.steady.length && !data.insufficient.length && (
          <p className="text-xs text-ink3">Nothing comparable yet — keep logging and this fills in.</p>
        )}
        {data.prs > 0 && <p className="text-xs font-semibold text-success">🏆 {data.prs} new personal best{data.prs === 1 ? '' : 's'} — best estimated 1RM yet on the day's top set.</p>}
      </div>

      {/* 3. What did Arise notice? */}
      <div className="rounded-lg bg-surface2 px-3 py-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">What Arise noticed</p>
        <ul className="mt-1 space-y-1">
          {data.noticed.map((line, i)=> <li key={i} className="text-[11px] text-ink2 leading-snug">{line}</li>)}
        </ul>
      </div>

      {/* 3b. What did Arise learn? Concluded experiments only — with the
          confidence level the engine assigned, never upgraded for morale.
          "Inconclusive" is shown as the valid result it is. */}
      {data.learned && data.learned.length > 0 && (
        <div className="rounded-lg bg-surface2 px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">What Arise learned</p>
          <ul className="mt-1 space-y-1.5">
            {data.learned.map((l, i)=> (
              <li key={i} className="text-[11px] text-ink2 leading-snug">
                “{l.question}” → <span className="font-bold text-ink">{l.result}</span>
                <span className={`ml-1 text-[10px] font-bold ${l.confidence === 'high' ? 'text-success' : l.confidence === 'low' ? 'text-review' : 'text-ink3'}`}>{l.confidence} confidence</span>
                {l.note && <span className="block text-ink3">{l.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 4. What changes next week? */}
      {structural.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Next week</p>
          {structural.map((d)=>{
            const open = isReasonOpen(d);
            return (
              <div key={directiveKey(d)} className="rounded-lg bg-surface2 px-3 py-2">
                <button type="button" onClick={()=>toggleReason(d)} aria-expanded={open} aria-controls={reasonId(d)} className="w-full min-h-11 text-left flex items-center gap-2">
                  <span className="text-xs font-bold">{fmtDir(d)}</span>
                  <span className="ml-auto text-[11px] text-ink3">{open?'Hide reason':'Why?'}</span>
                </button>
                <p id={reasonId(d)} hidden={!open} className="text-[11px] text-ink3 mt-1">{d.reason}</p>
              </div>
            );
          })}
          <p className="text-[11px] text-ink3">Programme: {deloadPlanned ? 'deload planned — no new stress.' : 'no deload needed.'}</p>
        </div>
      )}
      {structural.length === 0 && (
        <p className="text-[11px] text-ink3">Programme: {deloadPlanned ? 'deload planned — no new stress.' : 'no deload needed — next week continues as planned.'}</p>
      )}

      <div className="flex gap-2">
        <button type="button" onClick={accept} className="btn btn-primary flex-1 min-h-11 rounded-lg">Accept week</button>
        {structural.length > 0 && (
          <button type="button" onClick={toggleAllReasons} aria-expanded={allReasonsOpen} aria-controls={structural.map(reasonId).join(' ')} className="btn btn-secondary min-h-11 rounded-lg px-4">{allReasonsOpen?'Hide reasons':'Show reasons'}</button>
        )}
      </div>

      {/* Backlog item 6: the week as a Markdown file. Built from the same
          computed shape the card renders — nothing is re-derived, so the file
          can never drift from what the user saw. Handoff uses the platform
          share sheet where one exists, clipboard elsewhere; 'cancelled' stays
          silent and a download is not offered here — the full export surface
          lives in More → Data. */}
      {data && (
        <div className="flex items-center gap-2">
          <button
            onClick={async ()=>{
              try{
                const md = buildWeeklyReviewMarkdown({
                  weekLabel: data.weekNumber != null ? `week ${data.weekNumber}` : null,
                  reviewedWeekKey: review.reviewedWeekKey,
                  completion: data.completion,
                  volumeKg: data.volumeKg,
                  volumeDelta: data.volumeDelta,
                  improved: data.improved,
                  steady: data.steady,
                  insufficient: data.insufficient,
                  prs: data.prs,
                  noticed: data.noticed,
                  learned: data.learned,
                  readinessDecision: review.readinessDecision,
                  readinessInWeek: data.readinessInWeek,
                  directives: structural.map(d=> ({ text: fmtDir(d), reason: d.reason })),
                  deloadDecision: review.deloadDecision,
                  mesoDeloadDue: review.mesoDeloadDue,
                });
                const result = await shareTextAsFile({
                  text: md,
                  filename: `arise-week-${review.reviewedWeekKey}.md`,
                  mimeType: 'text/markdown',
                  title: 'Arise weekly review',
                });
                if(result === 'copied') setExportNote('Copied as Markdown');
                else if(result === 'shared') setExportNote('Shared');
                else if(result === 'cancelled') setExportNote(null);
                else setExportNote('Sharing unavailable — copy from the build view');
              }catch{ setExportNote('Could not export this week'); }
            }}
            className="text-[11px] font-bold text-ink3 underline underline-offset-2 min-h-11 px-1 inline-flex items-center"
          >Export as Markdown</button>
          {exportNote && <span className="text-[11px] text-ink3" role="status">{exportNote}</span>}
        </div>
      )}
    </section>
  );
}
