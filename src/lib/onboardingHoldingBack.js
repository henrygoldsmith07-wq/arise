// onboardingHoldingBack.js — the "what's holding you back?" onboarding step.
//
// Bevel playbook (Henry, 29 Dec 2026): ask what's wrong before selling, route
// every answer to a feature, and give each answer a payoff. One question, five
// honest answers; each maps to something the app actually does and shows a
// preview of it (big numeral + one sentence) instead of a wall of copy.

export const HOLDING_BACK = Object.freeze([
  Object.freeze({
    id: 'no-plan',
    label: "I don't know where to start",
    stat: '1',
    unit: 'workout',
    where: 'Today',
    title: 'Today gives you one workout',
    body: 'One session, with the reason each lift was chosen — not a plan you have to decode.',
  }),
  Object.freeze({
    id: 'no-progress',
    label: "I can't tell if I'm getting stronger",
    stat: 'e1RM',
    unit: 'per lift, over time',
    where: 'Progress',
    title: 'Every session becomes a point on one chart',
    body: 'Estimated 1RM per lift, so a good week looks different from a lucky one.',
  }),
  Object.freeze({
    id: 'stall',
    label: 'My lifts stall for weeks',
    stat: '3',
    unit: 'flat sessions',
    where: 'Progress',
    title: 'A stall is flagged after 3 flat sessions',
    body: 'Arise suggests a deload you can accept or dismiss — instead of guessing whether to push or back off.',
  }),
  Object.freeze({
    id: 'no-time',
    label: "I don't have time",
    stat: '20',
    unit: 'minutes is enough',
    where: 'Today',
    title: 'A 20-minute session keeps the big lifts',
    body: 'A short cap preserves the highest-value blocks and cuts sets — it never drops the main work.',
  }),
  Object.freeze({
    id: 'form',
    label: "I'm not sure my form is right",
    stat: '4',
    unit: 'cues per exercise',
    where: 'Exercises',
    title: 'Every lift carries setup and common mistakes',
    body: 'Open any exercise to read the steps, the mistakes that cost the most and how to breathe.',
  }),
]);

/** The option for an id, or null when it is not a known answer. */
export function holdingBackOption(id){
  return HOLDING_BACK.find((o) => o.id === id) || null;
}

/** The payoff card shown once an answer is chosen (null for unknown ids). */
export function holdingBackPayoff(id){
  const o = holdingBackOption(id);
  if(!o) return null;
  return { stat: o.stat, unit: o.unit, where: o.where, title: o.title, body: o.body };
}

/** Stored answer must be a known id — never echo untrusted strings back. */
export function sanitiseHoldingBack(id){
  return holdingBackOption(id) ? id : null;
}

/**
 * One quiet line for Today: the answer the user gave at onboarding and the
 * payoff it buys. Null when they never answered (or the id is unknown), so
 * the screen stays silent instead of guessing.
 */
export function holdingBackLine(id){
  const o = holdingBackOption(id);
  if(!o) return null;
  const payoff = o.title.charAt(0).toLowerCase() + o.title.slice(1);
  return `You said "${o.label}" — ${payoff}.`;
}
