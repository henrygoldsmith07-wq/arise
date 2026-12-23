# Privacy Policy (hosted builds)

This policy covers publicly hosted copies of Arise and the hosted landing page.
For mechanical detail see `docs/PRIVACY.md`; for adversarial analysis see
`docs/THREAT_MODEL.md`.

## The one-paragraph version

Arise stores training data in your browser profile and has no account or hosted
training-data database. The default build runs its on-device deterministic coach
locally and blocks every remote-coach endpoint request. Public illustration
frames may be fetched from a separate static host. Exports, sync, and optional
integrations are separate actions with the limits described below.

## What Arise collects

Arise does not collect an account, email address, name, payment details, or an
advertising profile. It embeds no third-party analytics or advertising SDK.

That is not a claim that no server ever sees a request. A hosting provider can
keep ordinary access logs for application files. The illustration host can keep
logs for static frame requests, including standard network metadata such as an
IP address. If Vercel is the host, its provider terms apply to that hosting
layer; Arise does not embed anything that reads those logs.

## What the app stores, and where

- **Training data** (sessions, sets, programs, readiness, and the optional
  evaluation ledger) stays in IndexedDB in this browser profile. The field guide
  is `docs/DATA_DICTIONARY.md`.
- **Browser-local settings and ledgers** include preferences, migration
  pointers, local measurement events, integration settings, and an anonymous
  merge id.
- **Local measurement events** are recorded only after opt-in and stored on the
  device. Arise does not automatically transmit them; you can inspect and export
  them yourself.
- **Optional health summary** data is imported only after separate consent,
  minimized to training-relevant fields, and stored locally.
- **Sync credentials** stay on the device and are excluded from Arise exports.
  They are used only for the endpoint you configure, subject to the current CSP
  limit.
- **AI-coach API key**, in an integrations-enabled build, is session-only by
  default. Durable storage requires explicit opt-in. It is excluded from
  backups, exports, sync payloads, diagnostics, and measurement records.

## What leaves your device, and when

1. **Public illustration frames** may be requested automatically from
   `bryllim.github.io`. Arise adds no training fields to those requests. The host
   can still receive ordinary network metadata.
2. **Backups and summaries you export** go wherever you save or share them.
3. **Sync you enable** sends a versioned backup to your chosen WebDAV storage,
   encrypted end-to-end when you set a passphrase. Custom hosts are currently
   blocked by the shipped CSP, so this is not represented as working in every
   production build.
4. **AI insight** is unavailable in the default build: `requestCoachInsight`
   refuses loopback and remote endpoints before `fetch`. In an
   integrations-enabled build, your explicit request can send the minimized
   `contextVersion 4` aggregate, model prompt, and API credential to a configured
   endpoint allowed by CSP. The exact fields are listed in `docs/PRIVACY.md`.
5. **classifier.dev**, only in an integrations-enabled build and with separate
   consent, can receive redacted feedback text or an ambiguous redacted coach
   question. It returns classification or routing, not a training prescription.
6. **Pulse**, when an integrator supplies an adapter and you opt in, sends only
   the summary defined by that adapter to its configured destination.

Arise has no remote crash-reporting or analytics service in this tree. Local
error and measurement records are not transmitted automatically. Third-party
retention is outside Arise's control. Remove exported or synced copies at their
destination when you want them erased there.

## Your rights (self-serve)

- **Access and portability:** More → Data → Export JSON produces a documented,
  versioned backup. CSV and partial exports cover other defined subsets.
- **Erasure:** More → Data → Clear local data erases Arise's local browser data
  after confirmation. It cannot erase copies already exported or synced.
- **Rectification:** edit supported sessions, notes, and readiness entries in the
  app.
- **Withdrawal:** optional measurement, health-summary, and integration controls
  can be disabled. Withdrawal stops new use; it does not delete existing local
  observations unless you choose a separate erase action.
- **No sale:** Arise does not sell training data or operate an advertising
  profile.

For a hosted copy, the maintainers hold no Arise account database on which to
exercise controller-style rights. Hosting-provider and destination-provider
logs or copies are governed by those providers' own terms.

## Children

Arise is not directed at children under 13. See the age guidance in
`docs/TERMS.md` for 13–17-year-olds.

## Changes

Material changes are noted in the repository changelog and on this page with a
date. On 2026-12-18 this policy was aligned with the actual default request gate,
local schema validator, illustration requests, and host-specific header limits.

## Contact

Open an issue on the project repository for a privacy question. Do not attach
training history, health data, credentials, or backup files.
