// usualRange.js — "is this in your usual range?" bands (Apex). The band is the
// interquartile range of the user's own recent history: no population norms,
// no invented targets. With fewer than four points there is no band yet.
export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * Usual range from a series of numbers (oldest → newest). Returns
 * { lo, hi, mean, current, values, inRange, n } or null when there are fewer
 * than `min` points.
 */
export function usualRange(values, { min = 4 } = {}) {
  const clean = (values || []).map(Number).filter((v) => Number.isFinite(v));
  if (clean.length < min) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const lo = quantile(sorted, 0.25);
  const hi = quantile(sorted, 0.75);
  const mean = clean.reduce((a, b) => a + b, 0) / clean.length;
  const current = clean[clean.length - 1];
  const round = (v) => Math.round(v * 10) / 10;
  return {
    lo: round(lo),
    hi: round(hi),
    mean: round(mean),
    current: round(current),
    values: clean,
    inRange: current >= lo && current <= hi,
    n: clean.length,
  };
}
