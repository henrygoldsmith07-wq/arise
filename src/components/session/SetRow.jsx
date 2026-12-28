// SetRow.jsx — one set row of the standard runner, extracted from
// SessionRunner so the logging row can be worked on (and measured) on its own.
// Presentation only: every mutation is a callback into the runner's state
// machine, and the JSX is byte-for-byte the pre-extraction row — same grid,
// same gestures, same aria labels, same value-free field-commit telemetry.
import { Fragment } from 'react';
import { isSetPerformed } from '../../lib/progression.js';
import { rirFromRpe, rpeFromRir, stepRir, nextSetType, SET_TYPE_LABEL } from '../../lib/sessionRunnerModel.js';
import { recordEvent } from '../../lib/telemetry.js';
import { swipeRowHandlers, WeightInput } from '../GymModePanel.jsx';
import StepperButton from '../StepperButton.jsx';
import JargonHelp from '../JargonHelp.jsx';

// Effort tint (Dawn Ledger pass, docs/DESIGN.md): the RIR scale now speaks
// in the one ascent amber instead of three borrowed hues — blank and 5+
// (easy) stay neutral, 3–4 (working) take a pale amber tint, 1–2 (hard) a
// stronger one, and 0 (to failure) keeps the semantic danger tint. The
// numeral in the field is the data; hue is redundant emphasis only.
function rirTone(rir){
  if(String(rir).trim() === '') return 'border-line bg-surface2';
  const n = Number(rir);
  return n <= 0 ? 'border-danger/60 bg-dangersoft' : n <= 2 ? 'border-ascent/70 bg-ascentsoft' : n <= 4 ? 'border-ascent/40 bg-ascentsoft/60' : 'border-line bg-surface2';
}

export default function SetRow({
  block,
  blockIndex,
  set,
  setIndex,
  sessionId,
  gymMode = false,
  unit = 'kg',
  supportsWeighted = false,
  rirSuggest = null,
  confirmRirSuggestion,
  updateSet,
  adjustReps,
  completeSet,
  markFailed,
  removeSet,
  openKeypad,
  commitProps,
}){
  const s = set;
  const si = setIndex;
  const bi = blockIndex;
  const b = block;
  const activeSetIdx = b.sets.findIndex(x=> !x.completed);
  const isActive = si === activeSetIdx; // the row being logged now
  // Gym Mode row gestures: right = complete, left = failed,
  // long-press = load keypad. Buttons/inputs stay exclusive.
  const gestures = gymMode && !s.completed ? swipeRowHandlers({
    onComplete: ()=> completeSet(bi,si),
    onFail: ()=> markFailed(bi,si),
    onLongPress: ()=> openKeypad(bi,si),
  }) : null;
  return (
    <Fragment>
    <div {...(gestures ? { onPointerDown:gestures.onPointerDown, onPointerMove:gestures.onPointerMove, onPointerUp:gestures.onPointerUp, onPointerLeave:gestures.onPointerLeave, onPointerCancel:gestures.onPointerCancel } : {})} style={gestures?.style}
      className={`ledger-row grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)] gap-1 sm:grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)_64px_42px_auto_26px] sm:gap-1.5 items-center rounded-lg ${s.failed ? 'bg-reviewsoft border border-review/30' : ''}`}>
      {/* Set number doubles as the set-type toggle: tap cycles
          normal → W(arm-up) → D(rop) → F(ailure). A true 44px box in
          its own 44px column: the old 28px badge + ::before expansion
          failed the house cover gate (neighbours intercepted the
          expanded tap zone on the right and below). */}
      <button type="button" onClick={()=> updateSet(bi,si,{ setType: nextSetType(s.setType) })} aria-label={`Set ${si+1}: ${SET_TYPE_LABEL[s.setType||'']}. Change set type`} title={SET_TYPE_LABEL[s.setType||'']}
        className={`relative w-[44px] h-[44px] grid place-items-center rounded-full border text-xs font-bold tabular-nums ${s.completed?'bg-ink text-bg border-ink':s.failed?'bg-review text-bg border-review':s.setType?'bg-ascentsoft text-ascent border-ascent/40':'bg-surface2 border-line'}`}>{s.setType ? s.setType[0].toUpperCase() : si+1}</button>
      <div className="min-w-0 flex items-center gap-1 col-span-2 sm:col-span-1">
        <WeightInput type="text" inputMode="decimal" value={s.weightKg} unit={unit} onChange={v=> updateSet(bi,si,{weightKg:v})} {...commitProps('load-field-commit', b.exerciseId, si)} placeholder={supportsWeighted?unit:'bw'} aria-label={`Load set ${si+1} in ${unit === 'lb' ? 'pounds' : 'kilograms'}`} className={`min-w-0 w-full h-14 rounded-lg border border-line bg-surface2 px-2 py-3 text-2xl font-black tabular-nums text-center ${s.completed?'opacity-60':''}`} />
        {supportsWeighted && !s.completed && (
          <button onClick={()=> openKeypad(bi,si)} aria-label={`Open load keypad for set ${si+1}`} title="Load keypad" className="shrink-0 w-[44px] min-h-11 self-stretch grid place-items-center rounded-lg border border-line bg-surface2 text-sm font-black">✛</button>
        )}
      </div>
      {isActive ? (
        <div className="flex items-center gap-1 min-w-0 col-span-3 row-start-2 sm:col-span-1 sm:row-auto">
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink3 sm:hidden">Reps</span>
          <StepperButton label="−" ariaLabel={`Decrease reps set ${si+1}`} onStep={()=> adjustReps(bi,si,-1)} className="min-w-[44px] px-0 h-14" />
          <input type="number" min="0" step="1" inputMode="numeric" value={s.reps} onChange={e=> updateSet(bi,si,{reps:e.target.value})} {...commitProps('reps-field-commit', b.exerciseId, si)} placeholder="9" aria-label={`Reps set ${si+1}`} className={`min-w-0 flex-1 h-14 rounded-lg border border-line bg-surface2 px-1 py-3 text-2xl font-black tabular-nums text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${s.completed?'opacity-60':''}`} />
          <StepperButton label="+" ariaLabel={`Increase reps set ${si+1}`} onStep={()=> adjustReps(bi,si,1)} className="min-w-[44px] px-0 h-14" />
        </div>
      ) : (
        // Non-active rows mirror the active row's placement (full-width
        // second row on narrow screens) — otherwise the bare input lands
        // in the 26px set-number column and squeezes to ~26px wide.
      <div className="min-w-0 col-span-3 row-start-2 sm:col-span-1 sm:row-auto">
      <input type="number" min="0" step="1" inputMode="numeric" value={s.reps} onChange={e=> updateSet(bi,si,{reps:e.target.value})} {...commitProps('reps-field-commit', b.exerciseId, si)} placeholder="9" aria-label={`Reps set ${si+1}`} className={`min-w-0 w-full h-14 rounded-lg border border-line bg-surface2 px-2 py-3 text-2xl font-black tabular-nums text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${s.completed?'opacity-60':''}`} />
      </div>
      )}
      {/* Second line on narrow screens (RIR + side + actions); on
          sm+ this wrapper dissolves (display:contents) so the
          children join the single 7-column desktop grid in DOM
          order — desktop layout is pixel-identical. */}
      <div className="col-span-3 row-start-3 grid grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-1 items-center sm:contents sm:col-auto sm:row-auto">
      <input type="number" min="0" max="10" step="1" inputMode="numeric" value={rirFromRpe(s.rpe)} onChange={e=> updateSet(bi,si,{rpe:rpeFromRir(e.target.value)})} {...commitProps('rir-field-commit', b.exerciseId, si)} placeholder="—" aria-label={`Reps in reserve set ${si+1}`} className={`min-w-0 h-14 rounded-lg border ${rirTone(rirFromRpe(s.rpe))} px-1 py-3 text-2xl font-black tabular-nums text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${s.completed?'opacity-60':''}`} />
      {b.unilateral ? (
        <select value={s.side||'L'} onChange={e=> updateSet(bi,si,{side:e.target.value})} aria-label={`Side set ${si+1}`} className="min-w-0 h-14 rounded-lg border border-line bg-surface2 px-1 py-3 text-xs font-bold"><option value="L">L</option><option value="R">R</option></select>
      ) : <span />}
      <span className="flex items-center gap-1">
        <button onClick={()=> completeSet(bi,si)} aria-pressed={s.completed} aria-describedby={`done-desc-${sessionId}-${bi}-${si}`} className={`h-14 min-w-[44px] px-2.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${s.completed?'bg-ink text-bg border-ink':'bg-surface2 border-line'}`}>{s.completed?'✓':'Done'}</button>
        {/* Keep the visible name ("Done" / "✓") intact for existing automation;
            screen readers get the set identity and state from this description. */}
        <span id={`done-desc-${sessionId}-${bi}-${si}`} className="sr-only">Set {si+1}: {s.completed ? 'completed, undo' : 'not done, complete'}</span>
        {/* Gesture parity: the swipe-left "failed" action and the
            long-press keypad both exist as buttons, so touch-only
            gestures never gate an action (WCAG 2.5.6 / 2.1.1). */}
        {gymMode && !s.completed && (
          <button
            onClick={()=> { if(s.failed){ try{ recordEvent('undo-set', { sessionId, exerciseId:b.exerciseId, setIndex:si, ...(s.setId ? { setId: s.setId } : {}), mode: gymMode ? 'gym' : 'standard' }); }catch{} updateSet(bi,si,{ failed:false }); } else markFailed(bi,si); }}
            aria-pressed={s.failed}
            aria-label={s.failed ? `Unmark set ${si+1} failed` : `Mark set ${si+1} failed`}
            className={`h-14 min-w-[44px] grid place-items-center rounded-lg border text-[11px] font-bold ${s.failed?'bg-review text-bg border-review':'bg-surface2 border-line'}`}>{s.failed?'↺':'✗'}</button>
        )}
        {/* Standard mode gets the same one-tap failure log: a
            failed attempt stays a failed attempt in history
            instead of being deleted or faked as completed. */}
        {!gymMode && !s.completed && (
          <button
            onClick={()=> { if(s.failed){ try{ recordEvent('undo-set', { sessionId, exerciseId:b.exerciseId, setIndex:si, ...(s.setId ? { setId: s.setId } : {}), mode: 'standard' }); }catch{} updateSet(bi,si,{ failed:false }); } else markFailed(bi,si); }}
            aria-pressed={s.failed}
            aria-label={s.failed ? `Unmark set ${si+1} failed` : `Mark set ${si+1} failed`}
            className={`h-14 min-w-[44px] grid place-items-center rounded-lg border text-[11px] font-bold ${s.failed?'bg-review text-bg border-review':'bg-surface2 border-line'}`}>{s.failed?'↺':'✗'}</button>
        )}
      </span>
      {isSetPerformed(s) ? (
        <span className="w-[44px] h-14 grid place-items-center rounded-lg border border-line text-ink3" title="Already performed — undo it before removing" aria-label={`Set ${si+1} performed`}>✓</span>
      ) : (
        <button onClick={()=> removeSet(bi,si)} aria-label={`Remove set ${si+1}`} className="relative w-[44px] h-14 grid place-items-center rounded-lg border border-line text-ink3 before:absolute before:-inset-1 before:rounded-lg before:content-['']">×</button>
      )}
      </div>
    </div>
    {/* RIR suggestion: the previous set's RIR offered for one-tap
        confirm — never written until confirmed or typed. Hidden
        once the row carries any RIR (confirmed, edited) or is
        done: Done alone must never persist a suggestion. */}
    {rirSuggest && rirSuggest.bi===bi && rirSuggest.si===si && !s.completed && rirFromRpe(s.rpe).trim()==='' && (
      <div role="group" aria-label={`Suggested RIR ${rirSuggest.value} for set ${si+1}`} className="flex items-center gap-1.5 rounded-lg border border-dashed border-line bg-surface2 px-2.5 py-1.5 -mt-1">
        <span className="text-[11px] text-ink3 flex-1 min-w-0">RIR {rirSuggest.value} suggested from last set<JargonHelp term="RIR" /></span>
        <button onClick={()=> confirmRirSuggestion(rirSuggest.value)} aria-label={`Use suggested RIR ${rirSuggest.value} for set ${si+1}`} className="min-h-11 px-3 rounded-full bg-ink text-bg text-xs font-bold">Same</button>
        <button onClick={()=> confirmRirSuggestion(stepRir(rirSuggest.value,-1))} aria-label={`Decrease suggested RIR for set ${si+1}`} className="min-h-11 min-w-11 grid place-items-center rounded-full border border-line bg-surface text-sm font-black">−</button>
        <span aria-hidden className="text-xs font-black tabular-nums w-6 text-center">{rirSuggest.value}</span>
        <button onClick={()=> confirmRirSuggestion(stepRir(rirSuggest.value,1))} aria-label={`Increase suggested RIR for set ${si+1}`} className="min-h-11 min-w-11 grid place-items-center rounded-full border border-line bg-surface text-sm font-black">+</button>
      </div>
    )}
    </Fragment>
  );
}
