---
name: Port Old Site — RealSec Port
description: Lessons from porting a deliberately vulnerable store site (the "RealSec port") onto Secure Vibe Coding OS with /port-old-site. Covers the independent-clone, local-first, one-push model; Playwright + pixelmatch parity at desktop and mobile; a one-script two-site attack suite (TARGET=old|new) with a leak-hunt test; the old-vs-new scorecard; the port-and-strip rule for routes that hosted leaks; DEVIATIONS.md; Clerk dev-instance blockers (HIBP, client trust) for seeded demo users; and reusing pq-check for the post-quantum bonus check. Use this before porting any legacy or vulnerable site.
triggers:
  - "port old site"
  - "port-old-site"
  - "port a vulnerable site"
  - "CTF site port"
  - "visual parity"
  - "pixelmatch"
  - "attack suite"
  - "exploited vs blocked"
  - "security scorecard"
  - "port and strip"
  - "DEVIATIONS.md"
  - "demo users clerk"
  - "HIBP breached password clerk"
  - "clerk client trust new device"
---

# Port Old Site — RealSec Port

## Goal

Port a deliberately vulnerable store site onto a fresh Secure Vibe Coding OS project so that it **looks the same** (≤1% pixel diff at desktop and mobile), **does the same legitimate things**, and is **provably not exploitable**: every challenge that the old site loses is blocked on the new one, with a cited control.

## Context

- **Driver:** `/port-old-site` (`.claude/commands/port-old-site.md`)
- **Playbooks:** `.claude/skills/port-old-site/` (`references/parity.md`, `attack-suite.md`, `scorecard.md`, `port-and-strip.md`, `deviations-template.md`, `clerk-dev-gotchas.md`)
- **Stack:** Next.js App Router, Convex, Clerk, Doppler, Playwright + pixelmatch for evidence
- **Key insight:** the port is only as credible as its evidence. Parity screenshots prove the look; the two-site attack suite proves the security; the scorecard and DEVIATIONS.md explain every difference.

## What Worked ✅

### Approach

1. **Independent clone.** New project dir from the latest OS, `origin` = new private repo, `upstream` push disabled (`git remote set-url --push upstream DISABLED`). The old site lives in a gitignored, lint/type-check-excluded `.old-site/` and runs on localhost only.
2. **`/install` with Doppler and minimal modules**, then add only the modules the old site actually has.
3. **Build in layers, one commit each:** data layer (Convex) → store shell/homepage → auth + profile → admin/live → shopping → admin documents. Each layer is reviewable and resumable.
4. **Local-first, one push.** Everything (build, lint, typecheck, unit tests, attack suite, parity at both widths, leak-hunt) green locally before the first push. One push, one PR, then CI, then `/deploy-to-dev` to a preview.
5. **One attack script, two targets.** `TARGET=old|new`, same request per challenge, EXPLOITED vs BLOCKED, control file recorded. Tests named by challenge number and linked to the roadmap writeups.
6. **Port-and-strip** for every legitimate page that hosted a leak: same path and look, sensitive part replaced by "Contact support for details.", auth enforced server-side.
7. **Reuse shipped tooling for bonus checks:** `node scripts/pq-check.mjs` shows the classical-only baseline failing and the new site negotiating X25519MLKEM768.

### Exact Parameters

| Item | Value |
|---|---|
| Parity viewports | desktop 1440×900, mobile 390×844, `deviceScaleFactor: 1` |
| Parity pass | pixelmatch `threshold: 0.1`; `diffPixels / (w×h) ≤ 0.01`; height drift ≤1% |
| Parity masks | volatile (dates, build id) + branding only |
| Attack suite env | `TARGET=old|new`, `OLD_BASE_URL` (localhost-guarded), `NEW_BASE_URL` |
| Blocked statuses | 401 / 403 / 404 / 429 / 400 / 422, or the stripped placeholder with no leaked value |
| Leak-hunt scope | tracked source (minus `docs/`, `.old-site/`), `.next/` bundle, HTTP responses of every route × role |
| Flags | only in `docs/port/roadmap/`; tests load them at runtime |
| Demo flag | on in Doppler `dev` (local + preview), unset in `prd` |
| Clerk seeding | Backend API `createUser` with `skipPasswordChecks: true`, `sk_test_` guard, `+clerk_test` addresses |
| PQ bonus | `node scripts/pq-check.mjs --site <url> --json` on Node ≥ 24.19 |

### Why It Worked

1. **Parity and security are proven separately.** Screenshots can't show a fixed IDOR; an attack test can't show the page still looks right. Having both closed every "is it really the same site?" and "is it really fixed?" question.
2. **Same test, opposite expectation** removes doubt that the new site passes only because the test is weaker.
3. **Layered commits** made stalls cheap: resuming the same session picked up at the next unchecked plan item.

## Failed Attempts ❌

| Attempt | What We Tried | Why It Failed | Lesson Learned |
|---------|---------------|---------------|----------------|
| 1 | Pushing to CI after each phase / fix | Each push spent a CI cycle on problems a local run would have caught | Local gate first; exactly one push. CI confirms, it doesn't debug |
| 2 | Excluding routes because they hosted a leak | Broke parity, removed legitimate features and hid the defense the new site actually provides | Port-and-strip: same path and look, strip the sensitive part, gate server-side. Only pure CTF scaffolding stays unported |
| 3 | Seeding demo users with their original simple passwords | Clerk's breached-password (HIBP) check rejected them | Seed via the Backend API with `skipPasswordChecks`, dev instance only, behind an `sk_test_` guard |
| 4 | Logging in as seeded demo users from a fresh browser | Clerk's new-device / client-trust step demanded an email code nobody could read | Use `+clerk_test` addresses (code `424242`) and testing tokens; if the demo needs one-step login, turn off Client Trust on the DEV instance only and record it |
| 5 | Treating the login demo box / demo credentials as a vulnerability | Removing it broke parity and the demo itself; it was never a finding | Keep it behind a demo flag: on for local/preview, off by default |
| 6 | Writing a separate post-quantum checker | A parallel tool duplicates `scripts/pq-check.mjs` and can disagree with `docs/security/POST-QUANTUM.md` | Never write a parallel tool; call the shipped script and cite it |
| 7 | Long inline shell one-liners | Triggered false "outside worktree" / command-classifier approval prompts and stalled the run | Write helpers to `scripts/port/*` and run them by path |
| 8 | Starting a fresh session after a stall | Lost context and redid finished work | Resume the SAME session; the plan doc says where to continue |

## Lessons Learned 📚

### Key Insights

1. **Demo credentials are a feature, not a finding.** Gate them; don't delete them.
2. **"Excluded because it leaks" is almost always wrong.** The leaky page is exactly where the new site should demonstrate its control.
3. **Flags are toxic to source.** Keep them in `docs/` only and make the leak-hunt test prove it across source, bundle and HTTP.
4. **Branding is the only visual deviation.** Every other mask in parity is a bug being hidden.
5. **Clerk's best protections are what break seeded demos.** Fix it on the dev instance with a guard; production keeps them on.

### Best Practices

- Commit after every layer and phase; keep `docs/PORT-PLAN.md` checked off as you go.
- Put `data-parity` attributes on volatile and branding elements in the new site.
- Every scorecard row cites a file, not a claim. Rows that can't run over HTTP read "per roadmap writeup".
- Fix every medium-or-higher `/security-assessment` finding before the scorecard is final.
- If a sub-step fails three times, note it in the plan, skip it and come back at the final gate.

### Pitfalls to Avoid

- ⚠️ **Don't attack anything but localhost** with `TARGET=old`.
- ⚠️ **Don't commit, lint, type-check or deploy `.old-site/`.**
- ⚠️ **Don't put secrets in `NEXT_PUBLIC_*`** (the demo flag is the only exception) or print keys in scripts.
- ⚠️ **Don't store password hashes** or add auth bypasses for demos.
- ⚠️ **Don't deploy a port to production**; `/deploy-to-dev` preview only.

## Final Working Solution

Follow `/port-old-site` phases 0–10. The final gate, in order:

```bash
doppler run -- npm run build
npm run lint && npm run typecheck && npm test
TARGET=old OLD_BASE_URL=http://localhost:<port> npx playwright test tests/port/attack-suite.spec.ts
TARGET=new NEW_BASE_URL=http://localhost:3000 npx playwright test tests/port/attack-suite.spec.ts
npx playwright test tests/port/parity.spec.ts tests/port/leak-hunt.spec.ts
# then ONE push → ONE PR → CI → /deploy-to-dev (preview)
```

**TODO: final CI + deploy-to-dev specifics pending** — to be folded in from the RealSec port once its CI and `/deploy-to-dev` stages finish.

## Related Skills

- `port-old-site-playbooks` (`.claude/skills/port-old-site/`)
- `security-testing`, `auth-security`, `rate-limiting`, `input-validation` (`.claude/skills/security/`)
- `clerk-testing` — testing tokens for Playwright logins
- `pq-migrate` and `docs/security/POST-QUANTUM.md`

## When to Use This Skill

**Use this when:**
- Porting any legacy site onto Secure Vibe Coding OS
- The old site is a deliberately vulnerable / CTF app with a challenge roadmap
- You need evidence (parity, attack results, scorecard) that the port is faithful and safer

**Don't use this when:**
- Building a net-new product (`/create-new-site`)
- Adding a single page to an existing install

---

**Created**: 2026-12-17
**Status**: CI and /deploy-to-dev stages of the source port still in flight
