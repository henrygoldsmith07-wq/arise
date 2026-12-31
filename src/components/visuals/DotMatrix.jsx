// DotMatrix — a dot-matrix numeral (5×7 dot glyphs), the KILO / urvak / Apex
// hero-number treatment. Renders as one inline SVG that scales to its
// container, so the big number stays crisp at any width and never shifts
// layout while fonts load.
const GLYPHS = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

export default function DotMatrix({ value, color = 'currentColor', className = '', label, dot = 2.1, gap = 1.7 }) {
  const text = String(value);
  const step = dot * 2 + gap;
  const cols = text.length * 6 - 1;
  const dots = [];
  text.split('').forEach((ch, i) => {
    const g = GLYPHS[ch] || GLYPHS[' '];
    const x0 = i * 6;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (g[r][c] === '1') dots.push([x0 + c, r]);
      }
    }
  });
  return (
    <svg
      viewBox={`0 0 ${cols * step} ${7 * step}`}
      role="img"
      aria-label={label || text}
      className={className}
      style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
    >
      {dots.map(([c, r], i) => (
        <circle key={i} cx={c * step + step / 2} cy={r * step + step / 2} r={dot} fill={color} />
      ))}
    </svg>
  );
}
