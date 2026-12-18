# Security testing — the same checks against the old and the new site

Goal: normal security testing of a real site, run twice. Run every check against the **old site** during the baseline and against the **new site** in the security phase, with the same inputs. Report what the old site fails and the new site passes. The new site must pass everything; anything it fails is a blocker.

**Hard rule: never port a vulnerability.** A weakness found on the old site is fixed on the new site and logged in the plan's Deviations log as a security improvement.

**Scope:** test the old site only on localhost, or on a live URL with the site owner's permission (who and when in the local `test-results/port/permission.md`). Never commit or deploy it. Every helper that can reach it calls `assertAllowedOld` (see `SKILL.md`).

## The checks

Write the HTTP checks into `scripts/port/security-checks.mjs`; it takes the base URL as its argument and writes `test-results/port/security/<old|new>.json`. Run by path:

```bash
node scripts/port/security-checks.mjs http://localhost:4000 --label old   # baseline
node scripts/port/security-checks.mjs http://localhost:3000 --label new   # security phase + final gate
```

| # | Check | How | New site passes when |
|---|---|---|---|
| 1 | **Existing OS security tests** | `npm test` (includes the CSRF, rate-limit, secrets and access tests in `scripts/*.test.mjs`); `bash scripts/security-check.sh` (dependency audit) | All green. For the old site, run its own test suite if it has one and its package manager's audit; record "no tests" if none |
| 2 | **`/security-assessment`** | Run on the new site's code. For the old site (baseline), run `/security-assessment --mode=fresh --deepsec=off assess only the code at <$OLD>, read-only; write nothing there`. It writes to this repo's gitignored `security_context/` and `security_reports/`; move both into `test-results/port/security/old-assessment/` right after, so the new-site run starts fresh. Never write into the old repo; only the category verdict goes in the plan | No medium-or-higher findings left on the new site |
| 3 | **Security headers** | `GET` every page in the parity matrix; read `Content-Security-Policy`, `Strict-Transport-Security` (production build), `X-Frame-Options` / `frame-ancestors`, `X-Content-Type-Options` (record `Referrer-Policy` and `Permissions-Policy` for information only: the OS doesn't set them); cookie attributes (`HttpOnly`, `Secure`, `SameSite`) | All present with the values `proxy.ts` sets (see `security-headers`) |
| 4 | **Auth / access control** | For every protected page and endpoint from the plan: request it signed out, as a member, and as an admin; for per-row data, request another user's record id | Signed out → redirect to sign-in or 401; member on admin route → 403/404; other user's record → 403/404. Enforced server-side, not just hidden in the UI |
| 5 | **Input validation** | For every form and endpoint: oversized input, wrong types, missing fields, script/HTML payloads (`<script>`, `"><img src=x onerror=…>`), SQL/NoSQL metacharacters, path traversal (`../`) in any file or slug parameter | 400/422 with a non-leaky error; payloads rendered as text, never executed; no stack traces (see `input-validation`, `error-handling`) |
| 6 | **CSRF** | State-changing non-Convex POST endpoints without a token, with a reused token, with a token from another session | 403 (see `csrf-protection`; the `security-testing` skill shows the request shapes) |
| 7 | **Rate limiting** | Burst each sign-in-adjacent, contact, search and AI endpoint past its limit (`node scripts/test-rate-limit.js` for the shipped routes) | 429 after the limit, recovers after the window |
| 8 | **Secrets / leak scan** | (a) source: `/scan-secrets` on tracked files; (b) bundle: grep the built `.next/static/` (old site: its build output) for key-shaped strings, private env var names and internal hosts; (c) HTTP: grep every response body and header from checks 3–7 for the same patterns, plus stack traces, internal paths and debug output | No secrets in source, bundle or responses. `NEXT_PUBLIC_*` holds no secret (an explicit, documented feature flag is the only exception) |

Print verdicts only (`PASS headers /pricing`, `FAIL access /dashboard/admin signed-out → 200`). Never print a matched secret value: report the file or URL and the pattern name.

## Reporting

Keep the itemized results in `test-results/port/security/` — it stays local, because a committed list of the old site's weaknesses would outlive the port. Save only an allowlisted summary per request: route, payload name, status code, header names, the names of the patterns that matched, and the verdict. Never save response bodies or header values: they can hold secrets, user names, IPs or home paths. Paste only the summary into the plan's "Security testing — old vs new" section, one row per check category (example rows; file names depend on the port):

| Check | Old site | New site | Control on the new site |
|---|---|---|---|
| Security headers | fail | pass | `proxy.ts` |
| Auth / access control | fail | pass | `proxy.ts`, `convex/orders.ts` |
| Input validation | fail | pass | the pages' Convex validators (`convex/contact.ts`) |
| Secrets / leak scan | fail | pass | keys moved to Doppler, server-only |

Rules:
- The "Control" column cites a file, not a claim.
- Every category the old site fails becomes a Deviations-log entry ("fixed, not ported"), described in general terms.
- Anything the **new** site fails: fix it, re-run the whole suite on the new site, update the row.

## Done when

- Old-site column filled during the baseline; new-site column filled in the security phase.
- The new site passes every check, and `/security-assessment` has no medium-or-higher findings.
- Every old-site failure is fixed on the new site and logged.
