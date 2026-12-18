---
name: Port Old Site — Local First
description: Process lessons for porting an existing site onto Secure Vibe Coding OS with /port-old-site. Covers doing the whole port locally with one push at the end, one milestone commit per phase on one working branch, proving visual parity with screenshots and a pixel diff at desktop and mobile, running the same security checks against the old and the new site, running helper scripts by path, and resuming the same session after a stall. Use this before porting any existing site.
triggers:
  - "port old site"
  - "port-old-site"
  - "migrate an existing site"
  - "visual parity"
  - "pixelmatch"
  - "screenshot diff"
  - "old vs new security testing"
  - "local-first port"
---

# Port Old Site — Local First

## Goal

Port an existing site onto a Secure Vibe Coding OS install so that it **looks the same** (≤1% pixel diff at desktop and mobile), **does the same legitimate things**, and **passes the security checks the old site fails** — with all of it proven locally before a single push.

## Context

- **Driver:** `/port-old-site` (`.claude/commands/port-old-site.md`), run manually after `/install` and before `/deploy-to-dev`
- **Playbooks:** `.claude/skills/port-old-site/` (`references/parity.md`, `references/security-testing.md`)
- **Stack:** Next.js App Router, Convex, Clerk, Doppler or `.env.local`; Playwright + pixelmatch for parity evidence
- **Key insight:** the port is only as credible as its evidence. Screenshots prove the look; the same security checks run on both sites prove the improvement; the plan's Deviations log explains every difference.

## What Worked ✅

### Approach

1. **Local first, one push.** Local dev server, local build, local tests, parity and security checks all green before anything leaves the machine. Then push once (to your product repo, not the template), let CI run, merge, update local `main`, then `/deploy-to-dev`.
2. **One working branch, a commit per milestone.** Each accepted phase (and each backend page) is one commit. Small enough to review, and the plan plus `git log` show exactly where to resume.
3. **Baseline the old site first.** Screenshots and security results for the old site are captured before any page changes, so both comparisons have a fixed reference.
4. **Parity with proof.** Every page and state shot on both sites at desktop and mobile, compared with a pixel diff against a stated threshold, volatile regions masked, gallery kept as evidence.
5. **Same checks, both sites.** Headers, access control, input validation, CSRF, rate limiting and a secrets/leak scan (source, bundle, HTTP responses), plus the OS's own tests and `/security-assessment`. The result table shows what the old site fails and the new site passes, with the control file cited.
6. **Deviations in one place.** Branding, the regenerated hero and every vulnerability fixed instead of ported live in the plan's Deviations log; parity masks and security rows point at it.

### Exact Parameters

| Item | Value |
|---|---|
| Parity viewports | desktop 1440×900, mobile 390×844, `deviceScaleFactor: 1` |
| Parity pass | pixelmatch `threshold: 0.1`; `diffPixels / (w×h) ≤ 0.01`; height drift ≤1% |
| Parity masks | volatile (dates, build ids, random ids) + logged deviations only |
| Helpers | `scripts/port/*.mjs`, run with `node scripts/port/<name>.mjs` |
| Evidence | `test-results/port/` (gitignored); summary tables in `docs/PORT-PLAN.md` |
| Old site | its own directory, localhost only (or a live URL with the owner's permission) |
| Final gate | build, lint, typecheck, `npm test`, Convex typecheck, parity, security checks on the new site |

### Why It Worked

1. **Parity and security are proven separately.** Screenshots can't show a fixed access-control gap; a security check can't show the page still looks right. Both together close "is it the same site?" and "is it really safer?".
2. **Same check, both sites** removes doubt that the new site passes only because the test is weaker.
3. **Milestone commits + a living plan** made stalls cheap: resuming picked up at the next unchecked item.

## Failed Attempts ❌

| Attempt | What We Tried | Why It Failed | Lesson Learned |
|---------|---------------|---------------|----------------|
| 1 | Pushing to CI after each phase / fix | Each push spent a CI cycle on problems a local run would have caught | Local gate first; exactly one push. CI confirms, it doesn't debug |
| 2 | A branch and PR per phase | Review and merge overhead per phase; later phases waited on earlier merges | One working branch, one commit per milestone, one push at the end |
| 3 | Dropping a page because the old version was insecure | Broke parity and removed a legitimate feature | Port the page, fix the weakness, log it. Never port the vulnerability, but keep the feature |
| 4 | Writing a parallel tool for a check the OS already ships | Duplicated tooling that can disagree with the shipped one | Call the shipped script (`npm test`, `scripts/security-check.sh`, `/scan-secrets`, `/security-assessment`) and cite it |
| 5 | Long inline shell one-liners | Triggered approval prompts and stalled the run | Write helpers to `scripts/port/*` and run them by path |
| 6 | Starting a fresh session after a stall | Lost context and redid finished work | Resume the SAME session; the plan doc says where to continue |

## Lessons Learned 📚

### Key Insights

1. **Never weaken or bypass auth protections to make a port work.** No auth bypass in app code, no shared test logins, no trust exceptions.
2. **Never port a vulnerability.** Fix it on the new site and log it; the fix is part of the evidence.
3. **Masks are for volatile regions and logged deviations only.** Every other mask hides a parity bug.

### Best Practices

- Check off `docs/PORT-PLAN.md` items as you go, not in batches.
- Put `data-parity` attributes on volatile and deviation elements in the new site.
- Every security result row cites a file, not a claim.
- Fix every medium-or-higher `/security-assessment` finding before the final gate.
- If a sub-step fails three times, note it in the plan, stop and report what is red.

### Pitfalls to Avoid

- ⚠️ **Don't test anything but localhost** for the old site unless the owner gave permission.
- ⚠️ **Don't copy, commit or deploy the old site.**
- ⚠️ **Don't put secrets in the repo or in `NEXT_PUBLIC_*`** (an explicit, documented feature flag is the only exception), and don't print values in scripts.
- ⚠️ **Don't store password hashes**; Clerk owns credentials.

## Final Working Solution

Follow `/port-old-site`. The final local gate, in order:

```bash
set -eo pipefail                     # stop at the first failing step or pipeline
doppler run -- npm run build        # legacy mode: npm run build
npm run lint && npm run typecheck && npm test
npx convex dev --once --typecheck=enable 2>&1 | tail -20
if curl -s -o /dev/null http://localhost:3000; then echo "port 3000 is busy, stop it first"; exit 1; fi
doppler run -- npm start & SERVER_PID=$!    # serve the production build in the background
trap 'kill $SERVER_PID 2>/dev/null' EXIT    # stopped on success and on failure
until curl -sf -o /dev/null http://localhost:3000; do kill -0 $SERVER_PID || exit 1; sleep 1; done
node scripts/port/parity.mjs                # compares against the saved old-site baseline
node scripts/port/security-checks.mjs http://localhost:3000 --label new
# then: product repo as origin (push its main first) → push once → CI → merge → git checkout main && git pull → /deploy-to-dev
```

## Related Skills

- `port-old-site` playbooks skill (`.claude/skills/port-old-site/`)
- `security-testing`, `security-headers`, `auth-security`, `rate-limiting`, `input-validation`, `csrf-protection` (`.claude/skills/security/`)

## When to Use This Skill

**Use this when:**
- Porting any existing site onto Secure Vibe Coding OS
- You need evidence (parity, old-vs-new security results) that the port is faithful and safer

**Don't use this when:**
- Building a net-new product (`/create-new-site`)
- Adding a single page to an existing install

---

**Created**: 2026-12-17
**Updated**: 2026-12-18 — generalized to any old site
