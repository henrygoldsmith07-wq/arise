// barProgress.js — the slot math for the loaded bar: how many plate slots the
// bar draws and how many of them are filled. Capped at 12 slots; beyond that
// the fill is proportional so the bar stays readable on a phone.
export const BAR_MAX_SLOTS = 12;

export function barSlots(done = 0, total = 0) {
  const t = Math.max(0, Number(total) || 0);
  const d = Math.max(0, Math.min(Number(done) || 0, t));
  const slots = Math.min(BAR_MAX_SLOTS, t);
  const filled = t > 0 ? Math.round((d / t) * slots) : 0;
  return { slots, filled, done: d, total: t };
}
