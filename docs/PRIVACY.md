# Privacy guide

Short version: **Arise is local-first.** Training history lives in this browser
profile. There is no Arise account or hosted training-data database. The default
build computes its on-device deterministic coach locally, and its optional
endpoint-request function refuses every endpoint, including loopback.

This page describes the code in the current tree. Hosting providers, browsers,
and networks can have their own logs and policies.

## The default build's actual boundary

- Recommendations, progression, substitutions, and readiness decisions run on
  device. They do not require a remote model.
- `requestCoachInsight` in `src/lib/aiCoach.js` returns “not available in this
  build” before calling `fetch` when `VITE_ARISE_INTEGRATIONS` is off. This
  blocks loopback and remote endpoints alike; a stored key or consent grant
  cannot bypass that gate.
- The default Content-Security-Policy permits connections to `'self'`,
  `https://bryllim.github.io`, `http://127.0.0.1:11434`, and
  `http://localhost:11434`. A CSP allowance is not proof that the app makes a
  request. The default JavaScript gate still blocks the coach request.
- An integrations-enabled build adds only `https://classifier.dev` to the CSP.
  Its coach path still requires an explicit request, a key, and an endpoint.
  A custom remote coach or WebDAV host remains blocked unless the CSP is
  deliberately changed.

`e2e/network-boundary.spec.js` and the coach unit tests exercise these gates.
They are local automated checks, not a guarantee about browser extensions,
the OS, or every possible host.

## Public illustration requests

Exercise illustrations are static SVG frames loaded from `bryllim.github.io`.
Arise does not add training history, notes, identifiers, or credentials to
those frame URLs. The host can still receive standard request metadata such as
an IP address and its own logs are governed by that host. Frames are cached by
the service worker after a successful fetch.

`vercel.json` sets `Referrer-Policy: no-referrer` for a Vercel deployment. The
repository does not prove that header on every static host, so other hosts must
configure and verify it themselves.

## What is stored, and where

- Training history, programs, preferences, readiness, and the optional
  evaluation ledger live in IndexedDB in this browser profile. The field guide
  is `docs/DATA_DICTIONARY.md`.
- `localStorage` holds paint-critical preferences, migration pointers, the
  anonymous per-device merge id, local measurement ledgers, and settings.
- In an integrations-enabled build, an AI-coach key is session-only by default.
  Durable key storage requires a separate explicit choice. Keys are excluded
  from Arise exports, backups, sync payloads, and diagnostics.
- Optional measurement and crash records stay local unless you explicitly
  export or share them. There is no embedded advertising or analytics SDK.

Clearing browser site data can erase local history. Export a backup before
clearing or changing devices; see `docs/BACKUP_RECOVERY.md`.

## What can leave the browser profile

| Channel | What is sent | Destination and persistence | Control and current limit |
|---|---|---|---|
| Export/share | The file or summary you choose; credentials are stripped | Wherever you save or share it; that destination controls retention | Manual, per action |
| Public illustrations | Static frame requests with ordinary network metadata, not training fields | `bryllim.github.io` and its hosting logs | Automatic when a frame is needed; cached after success |
| WebDAV sync | A versioned backup; optional end-to-end encryption makes the payload ciphertext | Your configured host until you remove or replace it | Explicit setup, but custom hosts are currently refused by the shipped CSP |
| AI coach | The minimized `contextVersion 4` payload below, model prompt, and API credential | The configured endpoint in an integrations-enabled build; its retention policy applies | Blocked in the default build; explicit key and request in an integrations build; custom remote hosts also need a CSP change |
| classifier.dev | Separately consented redacted feedback text or an ambiguous redacted coach question | `classifier.dev`; its retention policy applies | Integrations build plus separate opt-in |
| Pulse adapter | Only the summary defined by the supplied adapter | The integrator/user-supplied destination | Separate opt-in and an injected adapter; no Arise Pulse account |
| Telemetry/events | Nothing automatically | Local browser storage unless you export it | Off by default |

The optional health-summary adapter is an import into Arise, not an outbound
sharing channel by itself.

## Exact remote-coach context

`buildTrainingContext` creates `contextVersion 4` with this allowlist:

- `totals`: sessions logged, total sets, and custom-template count.
- `recentWeeks`: up to six rows containing `weekStart`, `sessions`, `sets`, and
  `volumeKg`.
- `topExercisesBySets`: up to eight `exerciseId` and set-count pairs.
- `muscleBalance`: set counts grouped by muscle.
- `averageReadiness`: the mean of the last eight numeric readiness scores, or
  `null` when none exists.
- `engineFindings`: weekly-review readiness, structured directives, categorical
  deload signals, and whether a mesocycle deload is due.
- `engineDecisions`: up to 12 deduplicated categorical decisions when present.

**No raw logged set rows**, session titles, notes, health-summary payloads, or
free-form evidence are included. Structured directive exercise ids, kinds,
substitution targets, and set targets can appear. The request also includes the
selected model, a fixed system prompt, and the API key as an authorization
credential. The deterministic engine remains authoritative; the remote model
is asked only to explain supplied findings.

## Your choices and rights

You can inspect, edit, export, or erase local data through More → Data and the
history screens. Withdrawing optional consent stops new use of that feature;
it does not erase copies you already exported or synced. Remove those copies at
their destination separately. Arise does not sell training data or operate an
advertising profile.

## Medical and safety disclaimer

Arise is a logging and planning tool. It does not diagnose, treat, or advise on
medical conditions. Readiness and pain signals only alter training
prescriptions. Consult a qualified professional for medical or injury decisions.

## Release note

Before public distribution, verify the deployed headers and CSP on the actual
host, publish the attribution and privacy pages, and record any host-specific
log retention. A repository configuration alone does not verify a deployment.
