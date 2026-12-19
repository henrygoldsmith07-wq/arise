# Network boundary

This is the current request and policy map for Arise.
The on-device deterministic coach runs locally in both build configurations.
It complements [`PRIVACY.md`](./PRIVACY.md), which explains the same boundary in user-facing
terms. A CSP permission and an application request are separate facts.

## Current destinations and request paths

| Destination | Source | Default build behavior | Policy |
|---|---|---|---|
| Same-origin app files and `logo.svg?probe=…` | Vite app, `OfflineBanner.jsx` | Allowed; the connectivity probe requires an SVG response | `'self'` |
| `https://bryllim.github.io/workout-guide/frames/...` | `src/lib/exerciseImages.js` | Static public SVG frames may be fetched and cached; no training fields are added | Allowed in `img-src` and `connect-src` |
| `http://127.0.0.1:11434` | `LOCAL_BASE_URL` in `src/lib/aiCoach.js` | `requestCoachInsight` returns before `fetch`; even loopback is blocked | CSP allows the origin, but the JavaScript gate refuses the request |
| `http://localhost:11434` | Configurable loopback alias | Same default refusal as above | CSP allows the origin, but the JavaScript gate refuses the request |
| `https://classifier.dev` | Feedback classification and coach routing | Compiled out and refused | Added to CSP only for an integrations-enabled build |
| User-configured remote coach endpoint | `src/lib/aiCoach.js` | Refused by the default build gate | A custom remote origin is also absent from the current CSP |
| User-configured WebDAV host | `src/lib/webdav.js` | Off until configured | Currently refused by the shipped CSP; see Known limits |
| Pulse adapter | Integration-supplied adapter | No fixed Arise destination | Destination and policy depend on the injected adapter |
| GitHub documentation and feedback links | Anchor elements | Not fetched by the app; a person chooses whether to follow them | Normal browser navigation |

The generated CSP and the network interceptor specs are the checks for this
map. They do not cover browser extensions, OS services, or a hosting provider's
own logs.

## Default and integrations-enabled builds

```bash
npm run build                 # default: endpoint integrations gated off
npm run build:integrations    # maintainer opt-in: integration code enabled
```

| Capability | Default build | Integrations-enabled build |
|---|---|---|
| On-device deterministic coach | Available | Available |
| `requestCoachInsight` | Returns “not available in this build” before `fetch` for every endpoint | Requires explicit request, key, valid endpoint, and an origin allowed by CSP |
| classifier.dev | Unavailable | Separate consent still required; origin added to CSP |
| Pulse | No destination supplied by Arise | Uses only an injected, separately consented adapter |
| Public illustration frames | Allowed | Allowed |
| Custom WebDAV or remote coach host | Blocked by current CSP | Still blocked unless the CSP is deliberately changed |

The build flag is compile-time so a stale browser setting cannot re-enable a
capability that the default bundle refuses. `npm test` and
`npm run test:integrations` exercise the two configurations. Local runs do not
prove that CI or a deployed host has run them.

## One source of truth for CSP

`scripts/gen-csp.cjs` exports `buildCsp(integrationsOn)` and writes the policy to
the `index.html` meta declaration and the `vercel.json` header during build.
`tests/security-csp.test.js` checks that they match the generator.

The default `connect-src` is:

```text
'self' https://bryllim.github.io http://127.0.0.1:11434 http://localhost:11434
```

An integrations build appends `https://classifier.dev`. The loopback origins
remain in policy so an integrations-enabled local coach can work; their presence
does not make the default coach request reachable.

## Host headers are not universal

The CSP meta declaration travels with the static HTML. `vercel.json` additionally
sets Referrer-Policy, X-Content-Type-Options, and Permissions-Policy headers when
deployed to Vercel. Those headers are not proven on every other host. Some CSP
directives, including frame-ancestors, also depend on header enforcement rather
than a meta declaration. Verify the actual response headers on the chosen host.

## How to check the current tree

```bash
# Show the generated default policy.
node -e "console.log(require('./scripts/gen-csp.cjs').buildCsp(false))"

# Run the default and integration unit configurations.
npm test
npm run test:integrations

# Run the browser boundary spec against the configured test server.
npm exec playwright test e2e/network-boundary.spec.js
```

## Known limits of this boundary

1. **Custom hosts need an owner decision.** The current CSP blocks user-configured
   WebDAV domains and remote OpenAI-compatible coach endpoints. Some browser specs
   use `bypassCSP` to test their logic; that is not proof of production reachability.
   Widening `connect-src` or withdrawing those features remains an explicit owner
   decision recorded in `KNOWN_ISSUES.md`.
2. **The illustration host is third party.** It receives static frame requests and
   ordinary network metadata. `Referrer-Policy: no-referrer` is proven in
   `vercel.json` for Vercel, not on every host.
3. **Automated browser coverage is bounded.** Default-settings interceptors cannot
   prove real-device behavior, every browser engine, CI execution, or a live
   deployment. Those cells remain explicitly unchecked in `docs/HANDOVER.md`.
