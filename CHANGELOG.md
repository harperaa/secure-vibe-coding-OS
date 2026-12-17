# Changelog

## 8.2.0 — 2026-12-17

This release includes the changes on `main` since `v8.1.0`, including the
`secure-vibe-runtime` 8.2.0 package. It adds post-quantum guidance and checks,
hardens the production CSP and the runtime's IP and logging handling, keeps the
Convex deploy key off the running app, and adds Semgrep and secret scanning as
required CI checks.

### Runtime package

- Never load `CONVEX_DEPLOY_KEY` or `CONVEX_PROD_DEPLOY_KEY` from Doppler into
  the running app; log a warning that names the key instead (#141, reported by
  a friend of the maintainer).
- Trust `x-vercel-forwarded-for` only on Vercel, return no IP when the
  rightmost `x-forwarded-for` entry is not a plausible address, and treat an
  empty `x-forwarded-for` as present (#89).
- Escape CR/LF and quotes in the security event console line so log lines
  cannot be forged (#108).
- Upgrade `rate-limiter-flexible` to 11.x (#102).

### Security

- Post-quantum: a post-quantum cryptography plan (`docs/security/POST-QUANTUM.md`, #126), the
  `pq-migrate` skill and PQ phase in the security assessment (#127), hybrid
  post-quantum defaults and the post-deploy `pq-check` tool (#128), a guide to
  post-quantum SSH for GitHub (#136), and a CI guard against TLS options that
  disable hybrid PQ key exchange (#138).
- Drop `'unsafe-eval'` from the production CSP and add `base-uri`,
  `object-src`, `form-action` and `frame-ancestors` (#123).
- Keep `CONVEX_DEPLOY_KEY` on the operator machine only (#141).
- Add Semgrep and detect-secrets CI jobs and require them in `lockdown-main`
  (#116).
- Require a Clerk-verified email for admin access (#107).
- Fix log injection, control-character spacing and empty-word counting in
  prompt validation (#119).

### App and tooling

- Headless argument contracts for interactive slash commands, including
  `deploy-to-prod` argument validation (#114).
- Build blog table-of-contents ids with `github-slugger`, matching
  `rehype-slug` anchors (#143).
- Read Convex env values even when the CLI detects an AI agent (#90); stop
  storing the text `"null"` as a user's name from Clerk (#87).
- Dependency updates: `@tanstack/react-table` 9, recharts 3, motion 14,
  react-day-picker 10, dotenv 18, lucide-react 1.x, and patched `cross-spawn`,
  `ws` and `minimatch` (#98–#105, #109, #120, #121, #124).

### Tests

- New coverage for the runtime secrets loader, security logger, CSRF and
  rate-limit paths, proxy, deployment scripts, Clerk webhook, blog queries and
  more (#82, #85, #88, #103, #110, #111, #118, #133, #140).

### Upgrade

Update the app to `8.2.0` and install `secure-vibe-runtime@8.2.0`. Existing
template forks can merge the `v8.2.0` release tag or selectively apply the
commits they need. If `CONVEX_DEPLOY_KEY` or `CONVEX_PROD_DEPLOY_KEY` is in a
Doppler config your app downloads, first make sure your `vercel.json` build
command no longer runs `convex deploy` (run `/deploy-to-prod`, which now writes
a build-only `vercel.json` and deploys Convex from your machine); otherwise the
next Vercel build fails. Then delete the key from Doppler and rotate it.

## 8.1.0 — 2026-11-24

This release includes the changes on `main` since `v7.4.0`, including the
`secure-vibe-runtime` 8.1.0 package. It adds safer secret handling and more
reliable setup and deployment flows, expands the installable content modules,
upgrades Clerk to v7, and fixes Node.js ESM imports from the runtime package.

### Runtime package

- Fix ESM output so plain Node.js can resolve the package and its exported
  entry points.
- Keep runtime security fixes already shipped since `v7.4.0`, including
  session-bound CSRF tokens, production `__Host-` cookies, safer IP handling in
  security logs, and loading the corrected CSRF package from the app.

### App and setup

- Upgrade to Clerk v7 and update the setup and deployment configuration for
  the new Clerk and Convex integration.
- Read secret inputs from environment variables, Doppler, or `.env.local`
  instead of command-line flags; avoid shell interpretation when passing
  values to Convex and Vercel.
- Make installation, migration, and deployment safer to rerun, including
  refusing conflicting secret sources and preserving user-owned settings.
- Let users choose content modules regardless of which modules are present in
  the template, and improve blog search, navigation, feeds, and module checks.
- Update dependencies to address reported advisories and keep deployment and
  CI workflows aligned with current tool versions.

### Upgrade

Update the app to `8.1.0` and install `secure-vibe-runtime@8.1.0`. Existing
template forks can merge the `v8.1.0` release tag or selectively apply the
commits they need.
