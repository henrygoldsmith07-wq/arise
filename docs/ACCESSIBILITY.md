# Accessibility statement

Arise aims to be usable by as many people as a browser app can be. This page
states what is built, what automated checks cover, and what remains unverified.
The audit trail and decisions live in ADR 0009 and `docs/DESIGN.md`.

## Conformance target

WCAG 2.2 level AA is a working target for a training context: bright gym
lighting, sweaty hands, and one-thumb use between sets. This is not a certified
conformance claim.

## What is built in

- **Keyboard:** audited controls have visible focus, dialogs manage and restore
  focus, and a skip link targets main content. Focused regressions cover the
  journeys listed in `docs/DESIGN.md`, not every possible custom flow.
- **Screen readers:** landmarks, accessible control names, chart text
  alternatives and data tables, and one throttled, deduplicated polite live
  region are implemented. Automation can inspect these structures; it cannot
  hear the resulting speech.
- **Voice-coach separation:** spoken voice-coach text is excluded from the live
  region. Arise cannot reliably detect VoiceOver or TalkBack, so the app does not
  claim automatic screen-reader detection or arbitration.
- **Gestures have buttons:** swipe-to-complete and swipe-to-fail have equivalent
  large buttons; nothing essential is gesture-only.
- **Motion:** the OS reduced-motion setting and Arise's preference govern shared
  scrolling and exercise illustration behavior. Normal animation timing remains
  available when reduction is off. A complete all-screen motion walkthrough is
  still unchecked.
- **Contrast and theming:** dark, light, and high-contrast modes, large text,
  and text or shape alongside color are implemented. Automated spot checks do
  not prove every state on every display.
- **Touch:** 44 px is the design target for primary runner controls. Selected
  browser checks cover target fit; physical-device comfort is unverified.

## How it is tested

- Unit and Playwright assertions cover landmarks, labels, focus order,
  live-region behavior, dialog focus, keyboard journeys, and reduced motion.
- Focused desktop and mobile keyboard journeys have been run locally in
  Chromium. A CI run and an every-surface keyboard pass are not recorded.
- Real screen-reader and physical-device checks are tracked in
  `docs/device-test-matrix.md`. No completed VoiceOver or TalkBack pass is
  recorded.

## Known shortcomings

- Illustration-only exercise depictions have text titles and instructions, but
  muscle emphasis still depends on the accompanying text.
- Charts have text alternatives, not a fully explored screen-reader data
  visualisation experience.
- iOS Safari does not expose the Vibration API. On other platforms, browser
  support and real-device haptic feel are not verified.
- Background timers, wake locks, install behavior, and spoken announcements can
  vary by OS and browser.

## Feedback

Accessibility regressions are bugs. Report the app area, input method, browser,
and what happened; do not attach private training history.
