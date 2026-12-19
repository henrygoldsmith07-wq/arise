# PWA test matrix & install verification checklist

Real-device checks for the PWA surface. Automated Playwright coverage uses
Chromium and emulated mobile Chrome; it does not replace physical devices,
real screen readers, Firefox, WebKit, or a CI run.

**Status on 2026-12-18:** No completed VoiceOver or TalkBack pass is recorded.
No physical-device cell below is marked as passed, and real-device feel is not
verified. Generated icons and splashes have pixel checks, not an on-device
install pass.

## Test matrix

| # | Device class | Browser | What to verify | Status |
|---|---|---|---|---|
| 1 | iPhone (iOS 17+, Face ID, Dynamic Island) | Safari | Install flow; dark/light splash; status-bar inset; share sheet; no vibration API | Unchecked |
| 2 | iPhone SE class (small screen, Touch ID) | Safari | Same flows on a 4.7-inch viewport; bottom nav, safe area, smallest splash | Unchecked |
| 3 | iPad (iPadOS) | Safari | iOS instructions, tablet layout, install and offline launch | Unchecked |
| 4 | Android flagship (Pixel/Galaxy) | Chrome | Install prompt; shortcuts; manifest; vibration calls and actual feel | Unchecked |
| 5 | Low-end Android (2 GB RAM / Android Go) | Chrome | Cold boot, offline shell, SW update behavior, throttled CPU budget | Unchecked |
| 6 | Android in-app browser | In-app | “Open in your browser first” guidance | Unchecked |
| 7 | Desktop | Chrome / Edge | Install icon, standalone window, keyboard navigation | Unchecked on physical OS/browser combinations |
| 8 | iOS Safari installed PWA | Safari standalone | Offline session, rest timer, audio, wake lock, state restore, zoom/invert | Unchecked |
| 9 | VoiceOver and TalkBack users | Real screen readers | Landmarks, names, focus, live regions, charts, dialogs, voice-coach separation | No completed pass recorded |
| 10 | Firefox and WebKit | Current desktop/mobile engines | Core logging, dialogs, storage, offline and install behavior | Unchecked |

## iOS install instructions (expected flow, devices #1–3)

1. Open the site in Safari.
2. Tap Share.
3. Choose Add to Home Screen, then Add.
4. Launch from the home-screen icon and record the actual splash, standalone
   behavior, and status-bar inset. Do not mark the expected flow as observed
   until a device run records it.

## Android install instructions (devices #4–5)

1. Visit the site and use Chrome's install UI when offered.
2. Confirm and record the actual icon, name, and standalone launch.
3. Long-press the icon and record whether the declared shortcuts appear.

## Offline install verification checklist (devices #1, #4, #5)

- [ ] First visit online: shell cached; Cache Storage shows the versioned cache.
- [ ] Airplane mode on: cold launch renders the app rather than a browser error.
- [ ] Navigate all five tabs offline; previously cached illustrations behave as recorded.
- [ ] OfflineBanner appears when the probe fails and clears after reconnect.
- [ ] Log and save a set offline; reload online and confirm IndexedDB persistence.
- [ ] Apply an SW update while offline; no reload loop and no active-workout loss.
- [ ] Install-onboarding card does not appear inside the installed app.

## Rest timer & wake lock drill (devices #1, #4, #5)

Anything not explicitly recorded with device, OS, browser, date, and result is
UNVERIFIED.

1. **Install**
   - Android Chrome: record the install banner, standalone launch, icon, and
     whether vibration calls produce a noticeable response. API support alone
     does not verify feel.
   - iOS Safari: record Add to Home Screen, launch, and splash. iOS has no
     Vibration API; the app must not claim haptics there.
2. **Airplane-mode reload**
   - Enable airplane mode after a successful online visit, then cold-launch.
   - Record shell rendering, OfflineBanner, and whether a full session saves to
     IndexedDB offline.
3. **Rest timer in background**
   - Start a 60-second rest, background the app for about 20 seconds, then return.
   - Record the wall-clock remaining time and whether expiry cues fired. Browser
     throttling can silence or delay cues.
   - Record screen-locked iOS behavior separately; it is currently unverified.
4. **Wake lock re-acquire**
   - Enable Keep screen awake, start a session, background for 10 seconds, return.
   - Record whether the lock is re-acquired. Where the API is missing, record the
     actual fallback rather than assuming a silent no-op is acceptable.

## Platform capability expectations

These are hypotheses to test, not completed certification cells.

| Capability | Android Chrome | iOS Safari browser | iOS standalone | Desktop |
|---|---|---|---|---|
| Install prompt event | Expected; unverified | Manual flow; unverified | Already installed | Varies; unverified |
| Haptics | Vibration API expected; feel unverified | No Vibration API | No Vibration API | Varies; unverified |
| Wake lock | API expected; behavior unverified | Version-dependent; unverified | Version-dependent; unverified | Varies; unverified |
| Web Share (files) | Expected; unverified | Version-dependent; unverified | Version-dependent; unverified | Partial; unverified |
| Home-screen shortcuts | Expected; unverified | Not expected | Not expected | Not expected |
| Per-OS splash | Browser-generated; unverified | Declared files; device rendering unverified | Declared files; device rendering unverified | Not applicable |

## Recording a result

Add a dated row with device model, OS build, browser version, install context,
actual result, and a link to evidence. Never convert an expected capability into
a pass without that record.
