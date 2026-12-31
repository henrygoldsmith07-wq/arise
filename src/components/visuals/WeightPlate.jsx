// WeightPlate — the physical object that anchors the one-shot onboarding:
// a face-on weight plate with its stamped weight. `dial` adds the ring of
// tick marks used by "Make it yours" (lit up to `value / max`).
export default function WeightPlate({
  label = '25 KG',
  sub = null,
  dial = null,
  className = '',
  plate = '#2a211b',
  rim = '#46372b',
  ink = '#f3ead9',
  accent = '#e6b45c',
}) {
  const ticks = [];
  if (dial) {
    const total = 40;
    const lit = Math.round((Math.max(0, Math.min(1, dial.value / dial.max)) * total));
    for (let i = 0; i < total; i++) {
      const a = (-210 + (i / (total - 1)) * 240) * (Math.PI / 180);
      const r1 = 86;
      const r2 = i < lit ? 97 : 93;
      ticks.push({
        x1: 100 + Math.cos(a) * r1,
        y1: 100 + Math.sin(a) * r1,
        x2: 100 + Math.cos(a) * r2,
        y2: 100 + Math.sin(a) * r2,
        on: i < lit,
      });
    }
  }
  return (
    <svg viewBox="0 0 200 200" className={className} style={{ width: '100%', height: 'auto', display: 'block' }} aria-hidden="true">
      <defs>
        <radialGradient id="wp-body" cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#4a3a2d" />
          <stop offset="45%" stopColor={plate} />
          <stop offset="100%" stopColor="#171310" />
        </radialGradient>
      </defs>
      {dial && ticks.map((t, i) => (
        <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.on ? accent : '#4a3d31'} strokeWidth={t.on ? 3.2 : 2.2} strokeLinecap="round" />
      ))}
      <circle cx="100" cy="100" r="80" fill="url(#wp-body)" stroke={rim} strokeWidth="2" />
      <circle cx="100" cy="100" r="66" fill="none" stroke={rim} strokeWidth="2" opacity="0.8" />
      <circle cx="100" cy="100" r="26" fill="#171310" stroke={rim} strokeWidth="2" />
      <circle cx="100" cy="100" r="11" fill="#0d0b09" stroke={rim} strokeWidth="1.5" />
      <text x="100" y={sub ? 96 : 107} textAnchor="middle" fill={ink} fontSize="30" fontWeight="800" fontFamily="Charter, 'Iowan Old Style', Palatino, Georgia, serif" letterSpacing="1">
        {label}
      </text>
      {sub && (
        <text x="100" y="116" textAnchor="middle" fill={ink} opacity="0.72" fontSize="11" fontWeight="700" fontFamily="'Segoe UI', system-ui, sans-serif" letterSpacing="1.4">
          {sub}
        </text>
      )}
      {[0, 90, 180, 270].map((deg) => {
        const a = (deg * Math.PI) / 180;
        return <circle key={deg} cx={100 + Math.cos(a) * 72} cy={100 + Math.sin(a) * 72} r="3.2" fill="#171310" stroke={rim} strokeWidth="1" />;
      })}
    </svg>
  );
}
