import { useEffect, useState } from 'react';
import { CAMERA_MODES } from '../lib/repCounter.js';
import { muscleLabels } from '../lib/cameraLog.js';

// MuscleBody — the working-muscle figure beside the camera stage.
//
// A lightweight 3D flip card: front and back anatomical silhouettes stacked in
// one perspective container, with the active exercise's primary muscles lit in
// the ascent amber and secondary muscles tinted behind them. A rep pulses the
// glow. No dependency and no image assets, so it stays offline and inside the
// lazy Camera Coach chunk.
//
// The sibling TalktoFit 3D exercise library integration (OPEN-218) can replace
// the figure later; the muscle contract here is the same data (primary /
// secondary / view).

const SILHOUETTE = (
  <>
    <ellipse cx="80" cy="26" rx="13" ry="15" />
    <rect x="74" y="38" width="12" height="10" rx="4" />
    <path d="M62 56 Q80 46 98 56 L106 84 Q108 110 100 136 L96 160 Q80 170 64 160 L60 136 Q52 110 54 84 Z" />
    <path d="M60 62 L46 96 L40 130" fill="none" strokeWidth="11" strokeLinecap="round" />
    <path d="M100 62 L114 96 L120 130" fill="none" strokeWidth="11" strokeLinecap="round" />
    <circle cx="39" cy="137" r="5" />
    <circle cx="121" cy="137" r="5" />
    <path d="M68 166 L64 214 L62 262" fill="none" strokeWidth="14" strokeLinecap="round" />
    <path d="M92 166 L96 214 L98 262" fill="none" strokeWidth="14" strokeLinecap="round" />
    <ellipse cx="58" cy="270" rx="8" ry="4.5" />
    <ellipse cx="102" cy="270" rx="8" ry="4.5" />
  </>
);

const FRONT_MUSCLES = {
  shoulders: [
    <ellipse key="l" cx="54" cy="66" rx="8" ry="7" />,
    <ellipse key="r" cx="106" cy="66" rx="8" ry="7" />,
  ],
  chest: [
    <path key="l" d="M62 76 Q71 70 79 76 L79 96 Q70 102 62 96 Z" />,
    <path key="r" d="M98 76 Q89 70 81 76 L81 96 Q90 102 98 96 Z" />,
  ],
  biceps: [
    <ellipse key="l" cx="47" cy="94" rx="5" ry="11" transform="rotate(-18 47 94)" />,
    <ellipse key="r" cx="113" cy="94" rx="5" ry="11" transform="rotate(18 113 94)" />,
  ],
  forearms: [
    <ellipse key="l" cx="41" cy="124" rx="4" ry="11" transform="rotate(-10 41 124)" />,
    <ellipse key="r" cx="119" cy="124" rx="4" ry="11" transform="rotate(10 119 124)" />,
  ],
  core: [
    <rect key="abs" x="71" y="105" width="18" height="43" rx="6" />,
  ],
  quads: [
    <ellipse key="l" cx="68" cy="192" rx="7" ry="26" transform="rotate(3 68 192)" />,
    <ellipse key="r" cx="92" cy="192" rx="7" ry="26" transform="rotate(-3 92 192)" />,
  ],
  calves: [
    <ellipse key="l" cx="64" cy="244" rx="5" ry="15" />,
    <ellipse key="r" cx="96" cy="244" rx="5" ry="15" />,
  ],
};

const BACK_MUSCLES = {
  traps: [
    <path key="upper" d="M67 56 Q80 50 93 56 L95 74 Q80 81 65 74 Z" />,
  ],
  lats: [
    <path key="l" d="M58 82 Q70 78 78 86 L78 118 Q66 122 58 112 Z" />,
    <path key="r" d="M102 82 Q90 78 82 86 L82 118 Q94 122 102 112 Z" />,
  ],
  lowerBack: [
    <rect key="low" x="70" y="121" width="20" height="27" rx="5" />,
  ],
  triceps: [
    <ellipse key="l" cx="47" cy="94" rx="5" ry="11" transform="rotate(-18 47 94)" />,
    <ellipse key="r" cx="113" cy="94" rx="5" ry="11" transform="rotate(18 113 94)" />,
  ],
  glutes: [
    <ellipse key="l" cx="70" cy="158" rx="9" ry="10" />,
    <ellipse key="r" cx="90" cy="158" rx="9" ry="10" />,
  ],
  hamstrings: [
    <ellipse key="l" cx="68" cy="194" rx="7" ry="24" transform="rotate(3 68 194)" />,
    <ellipse key="r" cx="92" cy="194" rx="7" ry="24" transform="rotate(-3 92 194)" />,
  ],
  calves: [
    <ellipse key="l" cx="64" cy="244" rx="5" ry="15" />,
    <ellipse key="r" cx="96" cy="244" rx="5" ry="15" />,
  ],
};

function BodyFace({ side, primary, secondary, pulse }){
  const muscles = side === 'front' ? FRONT_MUSCLES : BACK_MUSCLES;
  return (
    <svg viewBox="0 0 160 290" className="w-full h-full" aria-hidden="true" focusable="false">
      <g fill="var(--surface-2)" stroke="var(--line)" strokeWidth="1.5" strokeLinejoin="round">
        {SILHOUETTE}
      </g>
      {Object.entries(muscles).map(([key, shapes])=>{
        const isPrimary = primary.includes(key);
        const isSecondary = secondary.includes(key);
        const state = isPrimary ? 'primary' : isSecondary ? 'secondary' : 'idle';
        return (
          <g
            key={`${key}-${isPrimary ? pulse : 0}`}
            className={`muscle-region muscle-region--${state}${isPrimary && pulse > 0 ? ' muscle-region--pulse' : ''}`}
            data-muscle={key}
            data-state={state}
          >
            {shapes}
          </g>
        );
      })}
    </svg>
  );
}

export default function MuscleBody({ mode, repPulse = 0 }){
  const cfg = CAMERA_MODES[mode] || CAMERA_MODES.squat;
  const { primary, secondary, view } = cfg.muscles;
  const [side, setSide] = useState(view);
  useEffect(()=>{ setSide(view); }, [view, mode]);
  const back = side === 'back';
  const primaryLabel = muscleLabels(primary).join(', ');
  const secondaryLabel = muscleLabels(secondary).join(', ');

  return (
    <section className="rounded-xl border border-line bg-surface p-3 space-y-2" aria-label="Muscles worked">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="shrink-0 text-xs font-bold uppercase tracking-wider text-ink3">Muscles</h3>
        <div className="flex shrink-0 rounded-lg border border-line bg-surface2 p-0.5" role="group" aria-label="Body view">
          <button
            type="button"
            onClick={()=> setSide('front')}
            aria-pressed={!back}
            className={`min-h-11 whitespace-nowrap rounded-md px-2.5 text-[11px] font-bold ${!back ? 'bg-ink text-bg' : 'text-ink3 hover:text-ink'}`}
          >Front</button>
          <button
            type="button"
            onClick={()=> setSide('back')}
            aria-pressed={back}
            className={`min-h-11 whitespace-nowrap rounded-md px-2.5 text-[11px] font-bold ${back ? 'bg-ink text-bg' : 'text-ink3 hover:text-ink'}`}
          >Back</button>
        </div>
      </div>
      <div
        className="muscle-stage mx-auto w-full max-w-[190px] aspect-[160/290]"
        role="img"
        aria-label={`${cfg.label} muscle map — ${side} view. Primary: ${primaryLabel}. Secondary: ${secondaryLabel}.`}
      >
        <div className={`muscle-flip relative w-full h-full ${back ? 'is-back' : ''}`}>
          <div className="muscle-face absolute inset-0">
            <BodyFace side="front" primary={primary} secondary={secondary} pulse={repPulse} />
          </div>
          <div className="muscle-face muscle-face--back absolute inset-0">
            <BodyFace side="back" primary={primary} secondary={secondary} pulse={repPulse} />
          </div>
        </div>
      </div>
      <dl className="text-[11px] leading-snug space-y-0.5">
        <div className="flex gap-1.5">
          <dt className="font-bold text-ascent shrink-0">Primary</dt>
          <dd className="text-ink2">{primaryLabel}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="font-bold text-ink3 shrink-0">Secondary</dt>
          <dd className="text-ink2">{secondaryLabel}</dd>
        </div>
      </dl>
    </section>
  );
}
