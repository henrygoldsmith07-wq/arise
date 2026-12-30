// MuscleMap — the Push-style front/back body with muscle groups coloured by
// weekly-set zone (Maintaining blue · Growth green · Focus yellow), plus the
// per-muscle list with a segmented 16-set weekly bar.
//
// Zones are derived from the same weekly hard-set counts and guide that
// WeeklyVolumeCard uses (muscleVolumeHistory.volumeStatus / guideFor), so the
// map and the numbers can never disagree.
import { VOLUME_GUIDE, GUIDED_MUSCLES } from '../../lib/blockPlan.js';
import { guideFor } from '../../lib/muscleVolumeHistory.js';

export const ZONE_COLORS = {
  focus: '#d9a83a',
  growth: '#56b17e',
  maintaining: '#5b8fe0',
  none: '#3a332c',
};
export const ZONE_LABEL = {
  focus: 'Focus zone',
  growth: 'Growth zone',
  maintaining: 'Maintaining',
  none: 'Not trained',
};

/** Zone for a muscle given its weekly hard sets and the user's priority. */
export function zoneFor(muscle, sets, priority) {
  if (!GUIDED_MUSCLES.includes(muscle)) return 'none';
  if (!(sets > 0)) return 'none';
  if (priority === 'emphasize') return 'focus';
  const g = guideFor(priority);
  if (sets > g.high) return 'focus';
  if (sets >= g.low) return 'growth';
  return 'maintaining';
}

/** One-line status the Push list shows under the muscle name. */
export function zoneLine(muscle, sets, priority) {
  const zone = zoneFor(muscle, sets, priority);
  const g = guideFor(priority);
  if (zone === 'focus') return { zone, text: sets > g.high ? `${sets - g.high} sets over Focus zone` : 'Focus zone' };
  if (zone === 'growth') return { zone, text: 'Growth zone' };
  const toGo = Math.max(0, g.low - sets);
  return { zone, text: toGo ? `${toGo} set${toGo === 1 ? '' : 's'} to Growth zone` : 'Maintaining' };
}

// Stylised body shapes — a 100×240 viewBox per body, front on the left, back
// on the right. Regions are grouped by the muscle they belong to so a zone
// colour paints the whole group.
const FRONT = {
  head: <ellipse cx="50" cy="22" rx="13" ry="16" />,
  neck: <rect x="44" y="36" width="12" height="12" rx="4" />,
  torso: <path d="M30 50 Q50 42 70 50 L74 96 Q72 118 68 132 L32 132 Q28 118 26 96 Z" />,
  armL: <path d="M27 52 Q14 58 13 82 L12 118 Q12 128 18 130 Q24 128 23 118 L25 84 Q26 70 31 62 Z" />,
  armR: <path d="M73 52 Q86 58 87 82 L88 118 Q88 128 82 130 Q76 128 77 118 L75 84 Q74 70 69 62 Z" />,
  legL: <path d="M33 134 Q30 164 33 192 L34 222 Q34 232 40 232 Q46 232 46 222 L47 192 Q50 164 48 134 Z" />,
  legR: <path d="M67 134 Q70 164 67 192 L66 222 Q66 232 60 232 Q54 232 54 222 L53 192 Q50 164 52 134 Z" />,
};
const FRONT_MUSCLES = {
  chest: (
    <>
      <path d="M32 56 Q41 52 49 55 L49 78 Q40 82 33 76 Z" />
      <path d="M68 56 Q59 52 51 55 L51 78 Q60 82 67 76 Z" />
    </>
  ),
  shoulders: (
    <>
      <path d="M27 52 Q18 54 15 64 Q20 70 28 68 Z" />
      <path d="M73 52 Q82 54 85 64 Q80 70 72 68 Z" />
    </>
  ),
  arms: (
    <>
      <path d="M16 70 Q14 84 14 96 Q19 98 23 94 L24 72 Z" />
      <path d="M84 70 Q86 84 86 96 Q81 98 77 94 L76 72 Z" />
    </>
  ),
  abs: <path d="M41 82 L59 82 L60 118 L40 118 Z" />,
  legs: (
    <>
      <path d="M35 136 Q33 162 35 186 Q40 190 46 186 L46 136 Z" />
      <path d="M65 136 Q67 162 65 186 Q60 190 54 186 L54 136 Z" />
    </>
  ),
};
const BACK = {
  head: <ellipse cx="50" cy="22" rx="13" ry="16" />,
  neck: <rect x="44" y="36" width="12" height="12" rx="4" />,
  torso: <path d="M30 50 Q50 42 70 50 L74 96 Q72 118 68 132 L32 132 Q28 118 26 96 Z" />,
  armL: <path d="M27 52 Q14 58 13 82 L12 118 Q12 128 18 130 Q24 128 23 118 L25 84 Q26 70 31 62 Z" />,
  armR: <path d="M73 52 Q86 58 87 82 L88 118 Q88 128 82 130 Q76 128 77 118 L75 84 Q74 70 69 62 Z" />,
  legL: <path d="M33 134 Q30 164 33 192 L34 222 Q34 232 40 232 Q46 232 46 222 L47 192 Q50 164 48 134 Z" />,
  legR: <path d="M67 134 Q70 164 67 192 L66 222 Q66 232 60 232 Q54 232 54 222 L53 192 Q50 164 52 134 Z" />,
};
const BACK_MUSCLES = {
  back: (
    <>
      <path d="M34 52 Q50 46 66 52 L70 70 Q62 78 50 78 Q38 78 30 70 Z" />
      <path d="M30 76 Q40 80 48 86 L48 112 Q38 108 32 100 Z" />
      <path d="M70 76 Q60 80 52 86 L52 112 Q62 108 68 100 Z" />
      <path d="M42 112 L58 112 L56 130 L44 130 Z" />
    </>
  ),
  shoulders: (
    <>
      <path d="M27 52 Q18 54 15 64 Q20 70 28 68 Z" />
      <path d="M73 52 Q82 54 85 64 Q80 70 72 68 Z" />
    </>
  ),
  arms: (
    <>
      <path d="M16 70 Q14 84 14 98 Q19 100 23 96 L24 72 Z" />
      <path d="M84 70 Q86 84 86 98 Q81 100 77 96 L76 72 Z" />
    </>
  ),
  glutes: (
    <>
      <path d="M34 132 Q41 130 48 134 L48 152 Q40 156 34 150 Z" />
      <path d="M66 132 Q59 130 52 134 L52 152 Q60 156 66 150 Z" />
    </>
  ),
  legs: (
    <>
      <path d="M35 156 Q33 178 35 194 Q40 198 46 194 L46 156 Z" />
      <path d="M65 156 Q67 178 65 194 Q60 198 54 194 L54 156 Z" />
      <path d="M36 198 Q35 212 37 224 Q40 227 44 224 L45 198 Z" />
      <path d="M64 198 Q65 212 63 224 Q60 227 56 224 L55 198 Z" />
    </>
  ),
};

// Body part key → guided muscle name (the names the row list and the weekly
// guide use). `abs` has no weekly guide, so it is never selectable.
const MUSCLE_BY_KEY = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', legs: 'Legs', glutes: 'Glutes' };

function Body({ view, muscles, zones, byMuscle, selected, onSelect }) {
  const base = '#3a332c';
  return (
    <svg viewBox="0 0 100 240" style={{ width: '100%', height: 'auto', display: 'block' }}>
      <g fill={base}>{Object.values(view).map((el, i) => <g key={i}>{el}</g>)}</g>
      {Object.entries(muscles).map(([key, el]) => {
        const zone = zones[key] || 'none';
        const name = MUSCLE_BY_KEY[key];
        const pick = name && onSelect
          ? {
              role: 'button',
              tabIndex: 0,
              'aria-label': `${name}: ${Number(byMuscle[name]) || 0} hard sets this week`,
              'aria-pressed': selected === name,
              onClick: () => onSelect(selected === name ? null : name),
              onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(selected === name ? null : name); } },
              style: { cursor: 'pointer', outline: 'none' },
            }
          : {};
        return (
          <g key={key} fill={ZONE_COLORS[zone]} opacity={zone === 'none' ? 0.55 : 1}
            stroke={selected === name ? '#f6eee0' : 'none'} strokeWidth={selected === name ? 1.6 : 0} {...pick}>
            {el}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * MuscleMap — front/back bodies + legend. `byMuscle` maps muscle → weekly
 * hard sets; `priorities` maps muscle → 'emphasize' | 'grow' | 'maintain'.
 * Pass `onSelect` to make the bodies tappable (click-any-muscle): the tapped
 * muscle is outlined and the card highlights its row.
 */
export function MuscleBodies({ byMuscle = {}, priorities = {}, selected = null, onSelect = null, className = '' }) {
  const zone = (m) => zoneFor(m, Number(byMuscle[m]) || 0, priorities[m]);
  const frontZones = {
    chest: zone('Chest'),
    shoulders: zone('Shoulders'),
    arms: zone('Arms'),
    abs: 'none',
    legs: zone('Legs'),
  };
  const backZones = {
    back: zone('Back'),
    shoulders: zone('Shoulders'),
    arms: zone('Arms'),
    glutes: zone('Glutes'),
    legs: zone('Legs'),
  };
  return (
    <div className={`flex items-end justify-center gap-3 ${className}`} role="group" aria-label="Muscle map: front and back">
      <div className="w-[42%] max-w-[120px]"><Body view={FRONT} muscles={FRONT_MUSCLES} zones={frontZones} byMuscle={byMuscle} selected={selected} onSelect={onSelect} /></div>
      <div className="w-[42%] max-w-[120px]"><Body view={BACK} muscles={BACK_MUSCLES} zones={backZones} byMuscle={byMuscle} selected={selected} onSelect={onSelect} /></div>
    </div>
  );
}

export function ZoneLegend() {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-ink2" aria-label="Zone legend">
      {[['maintaining', 'Maintaining'], ['growth', 'Growth Zone'], ['focus', 'Focus Zone'], ['none', 'Not trained']].map(([k, label]) => (
        <li key={k} className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={k === 'none' ? { boxShadow: 'inset 0 0 0 1.5px var(--ink3)' } : { background: ZONE_COLORS[k] }} />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Segmented weekly-set bar: 16 segments coloured by zone, filled up to `sets`. */
export function SetBar({ sets = 0, priority = 'grow', max = 16, className = '' }) {
  const g = guideFor(priority);
  const n = Math.max(8, Math.min(24, max));
  const segs = Array.from({ length: n }, (_, i) => {
    const idx = i + 1;
    const zone = priority === 'emphasize' ? (idx > g.low ? 'focus' : idx >= VOLUME_GUIDE.low ? 'growth' : 'maintaining') : idx <= g.low ? 'maintaining' : idx <= g.high ? 'growth' : 'focus';
    const filled = idx <= sets;
    return { zone, filled };
  });
  return (
    <div className={`flex items-center gap-[3px] ${className}`} aria-hidden="true">
      {segs.map((s, i) => (
        <span key={i} className="h-3 flex-1 rounded-[2px]" style={{ background: ZONE_COLORS[s.zone], opacity: s.filled ? 1 : 0.22 }} />
      ))}
    </div>
  );
}

/** One muscle row for the map's list: name, sets, zone line, segmented bar. */
export function MuscleRow({ muscle, sets, priority, max = 16, active = false }) {
  const { zone, text } = zoneLine(muscle, sets, priority);
  return (
    <li className={`py-2 space-y-1.5 ${active ? 'rounded-lg bg-surface2/70 px-2 -mx-2' : ''}`} aria-current={active ? 'true' : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-bold">{muscle}</p>
        <p className="text-[11px] text-ink3 tabular-nums">{sets} of {max} weekly sets</p>
      </div>
      <div className="flex items-center gap-2">
        <SetBar sets={sets} priority={priority} max={max} className="flex-1" />
        <span className="shrink-0 text-[11px] font-semibold" style={{ color: zone === 'none' ? 'var(--ink3)' : ZONE_COLORS[zone] }}>{text}</span>
      </div>
    </li>
  );
}

export default function MuscleMap({ byMuscle = {}, priorities = {}, className = '' }) {
  return (
    <div className={className}>
      <MuscleBodies byMuscle={byMuscle} priorities={priorities} />
      <ZoneLegend />
    </div>
  );
}
