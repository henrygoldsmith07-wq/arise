# Security & privacy threat model

What Arise defends against, what it explicitly does not, and which residual
risks remain. The implementation and current verification limits are recorded
in `docs/HANDOVER.md`.

## Assets

1. Training history: sessions, sets, loads, notes, and pain tags.
2. The optional minimized health-summary payload.
3. Consent state and local measurement records.
4. Sync credentials: WebDAV app password and encryption passphrase.
5. AI-coach credential in an integrations-enabled build, session-only by default.
6. Integrity of recommendations and the prior-only evidence boundary.

## Adversaries and defences

**A hostile backup file.**
*Defence:* imports use the local runtime validator in `src/lib/schema.js` through
the canonical schemas in `src/lib/domain.js`, plus dangerous-field policy,
structural sanitising, size/depth limits, fuzz-tested parsing, and a preview
before commit. Credentials, consents, and device identity are denied by export
policy. Validation happens before application so malformed input is not
intentionally half-applied.

**A compromised or malicious WebDAV host.**
*Defence:* HTTPS is required and optional end-to-end encryption leaves ciphertext
on the host. Without encryption the host can read the backup and the UI says so.
Import policy denies injected credentials. The current shipped CSP blocks custom
WebDAV hosts, so this path is not production-reachable until that owner decision
is resolved.

**Credential theft through browser storage.**
*Defence:* an AI key is kept in session storage by default and moves to durable
browser storage only after explicit opt-in. Legacy durable keys are demoted;
clearing removes both copies, and exports, sync payloads, and diagnostics exclude
the key. This reduces exposure duration but cannot defend against code already
executing with the origin's storage privileges.

**An optional integration receives more data than expected.**
*Defence:* the default `requestCoachInsight` gate refuses every endpoint before
`fetch`. An integrations-enabled build still requires explicit user action and a
key. Its coach context is the allowlisted `contextVersion 4` aggregate documented
in `PRIVACY.md`, not raw history or notes. classifier.dev has separate consent and
receives redacted text only. Pulse uses an injected adapter. Arise cannot control
an external service's retention after an authorised request.

**Local malware or another site in the same browser profile.**
*Not defended.* Code running with access to the origin can read IndexedDB. No
third-party script tags, a restrictive CSP, and a same-origin service worker are
hygiene measures, not a sandbox against local malware. Site-data isolation is the
browser's job.

**A curious co-user of the same device profile.**
*Not defended.* Local-first storage is unencrypted at rest apart from browser
profile protections. Use an encrypted export and a private browser profile when a
shared device is a threat.

**Storage pressure or browser eviction.**
*Defence:* quota warnings, local snapshots, and exports. Browsers can still evict
data; `docs/BACKUP_RECOVERY.md` is the recovery path.

**Engine integrity and data leakage into decisions.**
*Defence:* prior-only slicing, leak tests, a separate evaluation ledger, and
versioned deterministic policies. Recommendations can be audited against the
inputs they were allowed to see.

## Accepted residual risks

- Browser-profile compromise and malware with origin access.
- Unencrypted at-rest local data outside browser-profile protections.
- A malicious mirror or hostile first install; use a source you trust because a
  plain PWA has no separate code-signing story here.
- WebDAV availability and retention at a user-selected provider.
- Retention and security at optional coach, classifier, or adapter destinations.
- Host-specific header drift: `vercel.json` proves Vercel configuration only, and
  a CSP meta declaration does not enforce every directive on every host.

## Dependency and supply-chain posture

Runtime dependencies are React and ReactDOM. Runtime validation uses Arise's
local `src/lib/schema.js`, not an external validation package. The repository
provides a production-only vulnerability-audit command, a license allowlist, and
a lockfile. Adding a dependency is a reviewable event. These scripts and local
test runs are not represented as a completed CI or deployed-host audit.
