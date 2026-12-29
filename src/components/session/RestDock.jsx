// RestDock.jsx — the rest countdown with per-exercise presets, voice
// announcements, fine ± adjustments, and a mini mode (compact pill) so the
// session stays scrollable while the clock runs.
//
// Extracted from GymModePanel (its previous home) into its own module:
// the dock is shared by every presentation style, not a Gym-Mode-only piece.
// Presentation + callbacks only — the runners own the timer state.
import { useEffect, useRef, useState } from 'react';
import { REST_PRESET_CHOICES } from '../../lib/gymMode.js';
import { speak, voiceSupported } from '../../lib/voiceCoach.js';
import { fmtRest } from '../../lib/guidedMode.js';
import { adjustRestEndsAt } from '../../hooks/useRestTimer.js';
import { announce } from '../../lib/a11y.js';

// The screen shifts colour as rest runs down (SatelliteDes idea: blue → red
// as you slow down): cool blue with time in hand, amber as it gets tight,
// red when the bar is waiting. Deep tones so white text stays ≥ 5:1.
const REST_BLUE = [47, 95, 208];
const REST_AMBER = [154, 91, 18];
const REST_RED = [179, 64, 63];
function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return a.map((v, i) => Math.round(v + (b[i] - v) * k));
}
export function restTone(frac) {
  let rgb;
  if (frac >= 0.6) rgb = REST_BLUE;
  else if (frac >= 0.3) rgb = mix(REST_AMBER, REST_BLUE, (frac - 0.3) / 0.3);
  else if (frac >= 0.12) rgb = mix(REST_RED, REST_AMBER, (frac - 0.12) / 0.18);
  else rgb = REST_RED;
  return `rgb(${rgb.join(', ')})`;
}

export function RestDock({ endsAt, clock, label, onChange, exerciseId, exerciseName = '', presetSeconds = null, gymPrefs = null, onSetRestPreset = null, voiceRate = 1 }){
  const [mini, setMini] = useState(false);
  const [voiceRest, setVoiceRest] = useState(false);
  const spokenMinuteRef = useRef(null);

  const left = endsAt ? Math.max(0, Math.ceil((endsAt - clock) / 1000)) : 0;
  // Remember the rest length that was set so the colour can track how much
  // is left; a fresh endsAt resets it.
  const startRef = useRef(0);
  useEffect(()=>{ startRef.current = endsAt ? Math.max(1, left) : 0; }, [endsAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const frac = startRef.current > 0 ? Math.max(0, Math.min(1, left / startRef.current)) : 1;
  const tone = restTone(frac);
  const adjust = (delta)=> {
    const next = adjustRestEndsAt(endsAt, delta);
    if(next != null) onChange(next);
  };

  const say = ()=>{
    if(!voiceSupported() || !left) return;
    const m = Math.floor(left / 60), r = left % 60;
    const phrase = m ? `${m} minute${m === 1 ? '' : 's'}${r ? ` ${r} seconds` : ''}` : `${r} seconds remaining`;
    speak(`${phrase}. ${label ? `Next: ${label}.` : ''}`, voiceRate);
  };

  // Minute markers: spoken once each when voice announcements are on, and
  // always mirrored to the app's polite live region when they are OFF —
  // screen-reader users get the same "2 minutes remaining…" cadence without
  // the countdown's per-second ticks (the announcer dedupes and throttles;
  // voice-on users skip the SR copy so the two channels never double-speak).
  useEffect(()=>{
    if(!endsAt){ spokenMinuteRef.current = null; return; }
    const mark = Math.ceil(left / 60);
    if(left > 0 && left % 60 === 0 && spokenMinuteRef.current !== mark){
      spokenMinuteRef.current = mark;
      const m = Math.floor(left / 60);
      const phrase = m === 1 ? '1 minute remaining' : `${m} minutes remaining`;
      if(voiceRest){
        say();
      } else {
        announce(`${phrase}. ${label ? `Next: ${label}.` : ''}`, { key: 'rest-timer' });
      }
    }
  }, [clock, endsAt, voiceRest, left]);

  if(mini){
    return (
      <button onClick={()=> setMini(false)} aria-label={`Rest timer mini: ${fmtRest(left)} remaining. Expand`}
        style={{ background: tone, color: '#f6eee0' }}
        className="w-full max-w-3xl mx-auto rounded-full px-4 py-2 flex items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">Rest</span>
        <span className="text-lg font-black tabular-nums leading-none" aria-live="off">{fmtRest(left)}</span>
        <span className="text-[11px] min-w-0 break-words opacity-80">{label}</span>
        <span className="ml-auto text-[10px] font-bold opacity-70">expand ▲</span>
      </button>
    );
  }

  return (
    <div className="rounded-xl px-4 py-3 space-y-2" style={{ background: tone, color: '#f6eee0' }} data-testid="rest-dock">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wider opacity-70 leading-none">Rest</p>
          <p className="text-xs font-bold break-words opacity-80">{label}</p>
        </div>
        <span className="ml-auto text-4xl font-black tabular-nums leading-none" aria-live="off">{fmtRest(left)}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {voiceSupported() && (
            <button onClick={say} aria-label="Speak remaining rest time" className="min-h-11 min-w-11 px-1.5 rounded-full bg-white/15 text-sm leading-none">
              <svg viewBox="0 0 24 24" className="w-5 h-5 mx-auto" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" stroke="none" /><path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10" /></svg>
            </button>
          )}
          <button onClick={()=> setVoiceRest(v=> !v)} aria-pressed={voiceRest} aria-label={voiceRest ? 'Rest voice announcements on' : 'Rest voice announcements off'}
            title="Announce each minute aloud" className={`min-h-11 min-w-11 px-1.5 rounded-full text-sm leading-none ${voiceRest ? 'bg-[#f6eee0] text-[#12100d]' : 'bg-white/15'}`}>
            <svg viewBox="0 0 24 24" className="w-5 h-5 mx-auto" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M17 2.5l3.5 3.5L17 9.5" /><path d="M3.5 11V10a3.5 3.5 0 0 1 3.5-3.5h13.5" /><path d="M7 21.5L3.5 18 7 14.5" /><path d="M20.5 13v1a3.5 3.5 0 0 1-3.5 3.5H3.5" /></svg>
          </button>
          <button onClick={()=> setMini(true)} aria-label="Shrink rest timer" className="min-h-11 min-w-11 px-1.5 rounded-full bg-white/15 text-sm leading-none">▼</button>
        </div>
      </div>
      <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 flex-wrap">
        <button onClick={()=> adjust(-15)} aria-label="Rest 15 seconds less" className="min-h-11 min-w-11 px-1.5 rounded-full bg-white/15 text-xs font-bold tabular-nums">−15s</button>
        <button onClick={()=> adjust(-60)} aria-label="Rest 1 minute less" className="min-h-11 min-w-11 px-1.5 rounded-full bg-white/15 text-xs font-bold tabular-nums">−1m</button>
        <button onClick={()=> adjust(30)} aria-label="Rest 30 seconds more" className="min-h-11 min-w-11 px-1.5 rounded-full bg-white/15 text-xs font-bold tabular-nums">+30s</button>
        <button onClick={()=> adjust(60)} aria-label="Rest 1 minute more" className="min-h-11 min-w-11 px-1.5 rounded-full bg-white/15 text-xs font-bold tabular-nums">+1m</button>
        <button onClick={()=> onChange(null)} aria-label="Skip rest" className="min-h-11 px-3 rounded-full bg-[#f6eee0] text-[#12100d] text-xs font-bold">Skip</button>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap">
        {REST_PRESET_CHOICES.map(sec=> (
          <button key={sec}
            onClick={()=>{
              onChange(Date.now() + sec * 1000);
              if(onSetRestPreset && exerciseId) onSetRestPreset(exerciseId, sec);
            }}
            aria-pressed={presetSeconds === sec}
            className={`min-h-11 min-w-11 px-2.5 rounded-full text-[11px] font-bold tabular-nums ${presetSeconds === sec ? 'bg-[#f6eee0] text-[#12100d]' : 'bg-white/15'}`}>
            {sec < 60 ? `${sec}s` : `${sec / 60}m`}
          </button>
        ))}
      </div>
      </div>
      {onSetRestPreset && exerciseId && (
        <p className="text-[10px] opacity-60">Tapping a preset also remembers it for this exercise ({exerciseName || exerciseId}).</p>
      )}
    </div>
  );
}

export default RestDock;
