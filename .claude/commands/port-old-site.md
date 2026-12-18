---
allowed-tools: Bash, Read, Edit, Write, Glob, Grep, Skill, AskUserQuestion
argument-hint: <path-to-old-site> (absolute or relative to cwd)
description: Port an old site into a fresh, independent Secure Vibe Coding OS project — local-first, parity-checked, attack-tested, one push — without opening new vulnerabilities
---

# /port-old-site — Port a legacy site onto a new Secure Vibe Coding OS project

You are porting an existing application (the **old site**) into a **new, independent project** cloned from this template (the **new site**). Your job is to reproduce the old site's purpose, look and feature surface on this stack **without carrying over its vulnerabilities**, and to *prove* that with parity screenshots, a two-site attack suite and a scorecard.

This command is the driver. The detailed playbooks live in the `port-old-site-playbooks` skill:

| Playbook | Use it in |
|---|---|
| `.claude/skills/port-old-site/references/port-and-strip.md` | Phase 0.4 (route inventory) and Phase 7 |
| `.claude/skills/port-old-site/references/parity.md` | Phase 4 |
| `.claude/skills/port-old-site/references/attack-suite.md` | Phase 5 |
| `.claude/skills/port-old-site/references/scorecard.md` | Phase 6 |
| `.claude/skills/port-old-site/references/deviations-template.md` | Phase 8 |
| `.claude/skills/port-old-site/references/clerk-dev-gotchas.md` | Phase 3 (auth layer) |

Read `.claude/skills/port-old-site/SKILL.md` and the lesson `.claude/skills/lessons/port-old-site-realsec/SKILL.md` before Phase 1.

## Core principle — local first, ONE push

Do everything locally first. Then, strictly in this order:

```
LOCAL build + test + parity + evidence  →  ONE push  →  CI  →  /deploy-to-dev (preview, never production)
```

- **Never push to CI incrementally.** Commit locally after every milestone; do not `git push` until the Phase 10 local gate is fully green.
- There is exactly **one** branch push and **one** PR for the whole port.
- Never run `/deploy-to-prod` as part of a port.

## Hard rules (apply to every phase)

1. **Never assume behavior, data or auth.** When in doubt, stop and `AskUserQuestion`.
2. **Default to this repo's stack** (Next.js App Router, Convex, Clerk, Tailwind, shadcn/ui, Doppler/.env.local). Re-implement the old site's features on it. Do NOT copy server code, framework config, middleware, auth code, payment code or env loading from the old site.
3. **Always recommend the more secure option.** If the user asks for something that weakens posture, explain the risk, propose the secure alternative, and only proceed on explicit confirmation. Log it in the plan's deviations log.
4. **Consult the security skills** in `.claude/skills/security/` for every change that touches an attack surface:
   - New API routes / server actions → `input-validation`, `rate-limiting`, `csrf-protection`, `error-handling`
   - Auth-touching code → `auth-security`
   - Payments / billing → `payment-security`
   - AI/chat surfaces → `ai-chat-protection`
   - Headers, CSP, cookies → `security-headers`
   - New deps → `dependency-security`
   - Tests → `security-testing`
5. **No hardcoded secrets, no `@ts-ignore`, no `npm run dev` started by you unless the phase says so** (Phases 4, 5 and 10 need a running local server; start it in the background and stop it when the phase ends).
6. **Plan, then confirm, then execute.** Present each phase's change list and confirm before editing files.
7. **Commit each phase before starting the next** (`/commit`, conventional message). Locally only — see the core principle.

## Guardrails (non-negotiable)

**Secrets**
- Secrets live only in Doppler or `.env.local`. Never in the repo, never in a `NEXT_PUBLIC_*` variable. The single allowed `NEXT_PUBLIC_` exception is an explicit demo flag (see below).
- Never print a secret, key or password to the terminal, a log, a commit, a PR or evidence. When a script must check a key, check its *prefix* and print only the verdict.

**Auth**
- Store NO password hashes. Clerk hashes; the app never sees or stores a password.
- No auth bypass in app code: no "if demo then skip auth", no test-only backdoor routes, no hardcoded admin IDs.

**Demo credentials**
- The old site's demo accounts and the login-page demo box are **not a vulnerability**. Keep them for parity.
- Put them behind a demo flag that is **on for local and preview, off by default** (unset in the `prd` Doppler config). Prefer a server-side `DEMO_MODE` read in a server component; `NEXT_PUBLIC_DEMO_MODE` is acceptable only if a client component must read it.
- Demo users are real Clerk users seeded through the Clerk API. Their passwords come from Doppler/`.env.local`, never from source.

**Clerk dev-instance gotchas** (they block seeded demo users)
- The breached-password (HIBP) check and the new-device / client-trust email-code step.
- Handle them on the **DEV instance only**, behind an `sk_test_`-only guard, never printing keys. Production keeps every protection on.
- If no API change is possible, document the exact dev-dashboard step. Details: `references/clerk-dev-gotchas.md`.

**Branding**
- The store name / branding is the **single intended visual deviation**. Mask it in parity and list it in `DEVIATIONS.md`.

**The old site**
- The old vulnerable site is a **reference clone**: gitignored, run on localhost only, never committed, never deployed, never pushed.
- Every test that hits it must refuse any base URL that is not `localhost` / `127.0.0.1`.

**Operational**
- On a stall, resume the SAME session; don't start a fresh one that loses context.
- Commit per milestone. Don't batch a day of work into one commit, and don't go silent: report progress at each phase boundary.
- If a sub-step keeps failing (3 attempts), record it in the plan's "Notes for resume", skip it and move on. Come back at the Phase 10 gate.
- Write helper scripts to files (e.g. `scripts/port/<name>.mjs` or `.sh`) and run them by path. Long inline shell one-liners trigger false "outside worktree" / command-classifier approval prompts.

## Usage

```
/port-old-site <path-to-old-site>
```

The path is **required** and can be absolute or relative to the current working directory. Normalize it once, right after the resume check:

```bash
RAW="$ARGUMENTS"
EXPANDED="${RAW/#\~/$HOME}"
OLD="$(cd "$(dirname -- "$EXPANDED")" 2>/dev/null && cd "$(basename -- "$EXPANDED")" 2>/dev/null && pwd -P)"
[ -z "$OLD" ] && OLD="$(cd "$EXPANDED" 2>/dev/null && pwd -P)"
echo "$OLD"
```

If `$ARGUMENTS` is empty, or `$OLD` is empty / not a readable directory, `AskUserQuestion` for a corrected path. Reject a path equal to this repo (`pwd -P`). From here on "the old-site path" means the absolute `$OLD`.

## Living plan document

The port is tracked in **`docs/PORT-PLAN.md` inside the new project**. It is the single source of truth and survives across sessions:

- Every phase's tasks are `- [ ]` items under a phase heading.
- Flip a task to `- [x] <task> (<YYYY-MM-DD>)` as soon as it is done. Do not batch checkbox updates.
- Never rewrite the file mid-port; only edit lines, append or check boxes.

### Resume check (run FIRST)

```bash
test -f docs/PORT-PLAN.md && echo PLAN_EXISTS || echo NO_PLAN
```

- **`PLAN_EXISTS`**: read it fully; identify the old-site path, current phase and open items. `AskUserQuestion`:
  > "I found a port plan in `docs/PORT-PLAN.md` targeting `<old-path>`, at `<current phase>` with `<N>` items open. Continue, or start over?"
  - `Continue this plan`: check `$ARGUMENTS` matches the plan's old-site path (ask if not), then jump to the first unchecked item. Skip Phase 0.
  - `Start over (replace the plan)`: confirm a second time, rename the file to `docs/PORT-PLAN.archive-<YYYY-MM-DD>.md`, then run Phase 0.
  - `Cancel`: stop.
- **`NO_PLAN`**: run Phase 0. (Phase 0 is read-only and may run from the template clone; the plan file itself is written into the new project in Phase 1.)

---

## Phase 0 — Pre-flight (read-only)

### 0.1 Where am I?

```bash
test -f package.json && test -f app/layout.tsx && test -d convex && test -d .claude/skills/security && echo OS_PRESENT || echo OS_MISSING
git remote -v
```

- `OS_MISSING`: STOP — this is not a Secure Vibe Coding OS checkout.
- If `origin` is the template repo (or this is the user's working clone of it), Phase 1 will create the independent project. Do not build the port here.

### 0.2 Confirm the old-site path is reachable and reviewable

**(a) Reachable.** A path can resolve and still be outside the harness's allowed directories:

```bash
test -d "$OLD" -a -r "$OLD" && echo READABLE || echo UNREADABLE
ls -1 "$OLD" 2>/dev/null | head -5
```

If `UNREADABLE`, the user likely needs to add the parent dir to `additionalDirectories`, or move the repo into an allowed directory. Explain, then ask: retry / different path / cancel.

**(b) Markers.** Look for at least one codebase marker (read-only, don't execute anything from the old site):

```bash
for f in package.json requirements.txt pyproject.toml composer.json Gemfile go.mod Cargo.toml \
         next.config.js next.config.ts next.config.mjs vite.config.ts vite.config.js \
         astro.config.mjs nuxt.config.ts svelte.config.js \
         index.html app.py manage.py main.go README.md README.rst; do
  test -f "$OLD/$f" && echo "MARKER:$f"
done
```

No markers: echo `$OLD` back and ask whether it is the right path. Otherwise read each marker hit and identify framework, language, routes, data layer, auth, payments, public APIs and integrations.

### 0.2.5 Brief identification — confirm the site BEFORE the deep read

Reply in this exact shape (~5 lines):

> I read the codebase at `<$OLD>`. Quick identification:
> - **Project name / package**: `<name>`
> - **Stack**: `<framework + language + key libs>`
> - **Apparent purpose**: `<one line>`
> - **Top-level dirs**: `<max 8>`
> - **Last modified**: `<date of newest source file>`
>
> Is this the site you want to port?

`AskUserQuestion`: `Yes — proceed to deep-read` / `Wrong path — let me give you another` / `Right path but the description is off`. Loop (re-running 0.2) until the user says yes or cancels. This step is mandatory.

### 0.3 Deep-read the old site

Build a written summary:

- **What the product is** (1–2 sentences).
- **Route inventory** — every route/page (public + authenticated + admin) with its purpose. Include API routes and any "odd" paths (debug pages, raw files, `.git`, `.mcp.json`, hint pages).
- **Data model** — entities and where they live.
- **Auth model** — anonymous / member / admin, demo accounts.
- **Payments**, **third-party integrations**, **public assets** (branding, logos, imagery, palette, copy tone).
- **Known weaknesses** — if the old site is a deliberately vulnerable app with a challenge roadmap, list each challenge number with its writeup path. Flags and secrets stay where they are; never copy them into source.

Present the summary and ask: `Looks correct, draft the plan` / `I have corrections` / `Cancel port`.

### 0.4 Classify every route and draft the plan

Apply the **port-and-strip rule** (`references/port-and-strip.md`) to every route in the inventory:

- **PORT** — a normal page: port it at the old path and look.
- **PORT-AND-STRIP** — a legitimate page that hosts a leak or vuln: port it at the old path and look, remove the sensitive part, show a "contact support for details" placeholder, enforce auth server-side.
- **UNPORTED (CTF scaffolding)** — pure scaffolding with no legitimate page (flags, hints, hall of fame, `.git`, `.mcp.json`, raw internal files). Becomes an exploited-only scorecard row.
- When unsure, choose PORT-AND-STRIP.

Draft the plan using the skeleton below. Show it inline (phases + task count + the route classification table) and ask: `Approve` / `I want changes` / `Cancel`. The plan file is written in Phase 1.5, once the new project exists.

```markdown
# Port plan: <Old site name> → <new project name>

- **Old-site reference clone:** `<new project>/.old-site/` (gitignored, localhost only)
- **New project path:** `<absolute path>`
- **Env mode:** `DOPPLER`
- **Created:** `<YYYY-MM-DD>`
- **Status:** `Phase 1 in progress`

## Old-site summary (confirmed in Phase 0.3)
<summary>

## Route classification (port-and-strip rule)
| Old path | Purpose | Decision | Stripped part / reason | Server-side gate |
|---|---|---|---|---|

## Phase 1 — Independent clone
- [ ] New project dir cloned from latest OS main
- [ ] `origin` = new PRIVATE repo; `upstream` push disabled
- [ ] Old site copied to `.old-site/` and gitignored / lint-ignored / type-check-excluded
- [ ] Committed
## Phase 2 — /install (Doppler, minimal modules)
- [ ] /install complete, `.doppler.yaml` present, modules = minimal (+ only what the old site needs)
- [ ] Committed
## Phase 3 — Build in layers
- [ ] 3a Data layer (Convex schema, queries, mutations, seed) — committed
- [ ] 3b Store shell / homepage — committed
- [ ] 3c Auth + profile (demo users seeded, demo flag) — committed
- [ ] 3d Admin / live views — committed
- [ ] 3e Shopping (cart, checkout, orders) — committed
- [ ] 3f Admin documents — committed
## Phase 4 — Parity (desktop + mobile, ≤1% diff)
- [ ] Parity harness + mask map
- [ ] Every ported page and state ≤1% at both widths
- [ ] Evidence gallery generated
## Phase 5 — Two-site attack suite
- [ ] One script, TARGET=old|new, one test per challenge
- [ ] TARGET=old: every challenge EXPLOITED
- [ ] TARGET=new: every challenge BLOCKED, control file cited
- [ ] Leak-hunt test green
## Phase 6 — Security assessment + scorecard
- [ ] /security-assessment run; all medium+ findings fixed
- [ ] docs/port/SCORECARD.md written
## Phase 7 — Port-and-strip audit
- [ ] Every PORT-AND-STRIP route served at the old path, stripped, gated server-side
## Phase 8 — DEVIATIONS.md
- [ ] docs/port/DEVIATIONS.md written
## Phase 9 — Bonus checks (existing OS tooling only)
- [ ] pq-check: old baseline FAILS, new site PASSES
## Phase 10 — Final local gate → one push → CI → /deploy-to-dev (preview)
- [ ] build / lint / typecheck / unit tests green
- [ ] attack suite / parity (both widths) / leak-hunt green
- [ ] ONE push + ONE PR
- [ ] CI green (TODO: final CI specifics pending)
- [ ] /deploy-to-dev preview verified (TODO: final deploy-to-dev specifics pending)

## Deviations log
<date, what, why, mitigation — every user-approved deviation>

## Notes for resume
<pointer to the next unchecked item; skipped sub-steps>
```

---

## Phase 1 — Independent clone

Goal: a new project that cannot accidentally push to the template, with the old site available as a local-only reference.

1. **Clone the latest OS** into a new project directory the user names (sibling of the template clone, not inside it):
   ```bash
   git clone https://github.com/harperaa/secure-vibe-coding-OS.git <new-project-dir>
   ```
2. **Rewire remotes.** Ask the user to create a new **PRIVATE** GitHub repo (or create it with `gh repo create <name> --private` on their confirmation). Then:
   ```bash
   git remote rename origin upstream
   git remote set-url --push upstream DISABLED   # template push is impossible
   git remote add origin <new private repo URL>
   git remote -v                                  # verify: upstream push = DISABLED
   ```
   Do not push yet (core principle).
3. **Reference clone of the old site.** Copy (or `git clone`) `$OLD` into `<new project>/.old-site/`, then exclude it everywhere it could leak:
   - `.gitignore`: `/.old-site/`
   - `tsconfig.json` `exclude`, ESLint ignores, and `.vercelignore` — so it is never type-checked, linted, bundled or deployed.
   - Run it on `localhost` only, with its own instructions, from a script file under `scripts/port/`.
4. **Continue in the new project.** Tell the user to open Claude Code in the new project directory and re-run `/port-old-site .old-site` — the resume check will find the plan.
5. **Write `docs/PORT-PLAN.md`** (approved skeleton from 0.4) in the new project, check off Phase 1, and `/commit` (`chore: start port of <old site>`).

## Phase 2 — `/install` (Doppler, minimal modules)

Run `/install` in the new project. Choose **Doppler** mode and the **minimal** module set; add a module (`/add-module`) only when the old site has that surface (e.g. `blog` only if the old site had a blog). Verify:

```bash
test -f .doppler.yaml && echo DOPPLER
node scripts/modules.mjs status
```

Check off and commit.

## Phase 3 — Build in layers (commit each layer)

Build in this order. Each layer ends with `npm run typecheck`, `npx convex dev --once --typecheck=enable 2>&1 | tail -20` when Convex changed, `/commit`, and a checked box. Adapt the layer names to the old site's domain; this order is the default for a store-type app.

1. **Data layer (Convex)** — entities from 0.3 in `convex/schema.ts` with indexes matching the old access patterns; queries/mutations with `v.*` validators, identity checks and per-row authorization (`node scripts/check-convex-auth.mjs` must pass); a seed for parity data. Seed data must be deterministic so parity screenshots are stable.
2. **Store shell / homepage** — layout, header, footer, homepage at the old paths and look.
   - Reuse the old site's copy and images (local files under `public/`, no new external image domains).
   - `NEXT_PUBLIC_SITE_NAME` set in Doppler `dev`; `app/layout.tsx` metadata from the old site's title/description.
   - **Hero image**: reuse the old hero for parity. Generate a new one only if the user asks — then use `node scripts/generate-image.js "<prompt>" "public/landing/hero.jpg" --aspect-ratio 16:9` (wrapped in `doppler run --`); for a missing `GEMINI_API_KEY` follow the flow in `.claude/commands/create-blog.md`.
   - **Blog**: only if the old site had one — install the `blog` module and port its posts; use `/create-blog` for any new posts the user asks for. Restrict MDX to whitelisted components; frontmatter images local only.
3. **Auth + profile** — Clerk sign-in at the old login path and look, profile page, demo flag + login demo box, demo users seeded via the Clerk API. Read `references/clerk-dev-gotchas.md` first: HIBP and client trust will block seeded users otherwise.
4. **Admin / live** — admin views behind `checkIsAdmin` (server-side), live data via Convex subscriptions.
5. **Shopping** — catalog, cart, checkout, orders; prices and totals computed server-side; rate limits on mutations a user can spam.
6. **Admin documents** — document views at the old paths; port-and-strip any document that leaked data.

Cross-cutting, whenever you see it in the old site:
- Secrets in client env vars → server-side only; never copy a public exposure.
- Stored passwords / custom auth → don't port; Clerk.
- `dangerouslySetInnerHTML` on user content → sanitize (`input-validation`).
- String-built SQL → Convex queries.
- Background workers / cron → Convex scheduled functions or Vercel Schedules.
- Blob/S3 storage → Convex file storage or Vercel Blob, private by default.
- Data migration → only from an export file the user places under a gitignored path; never connect to the old DB with live credentials pasted into chat.

## Phase 4 — Parity tooling

Follow `references/parity.md`: Playwright + pixelmatch, **desktop AND mobile**, **≤1% pixel diff** per page and state, masking volatile regions (dates, build id) and the branding deviation, and an evidence gallery. Target: every ported page and state matches at both widths. Fix the new site, not the threshold. Commit the harness (not the screenshots).

## Phase 5 — Two-site attack/evidence suite

Follow `references/attack-suite.md`: **one** script, `TARGET=old|new` picks the site; each challenge is one test, named by challenge number and linked to its roadmap writeup, that EXPLOITS the old site (quoting the flag, leak or abuse in the local evidence output) and is BLOCKED on the new site (403/404/429/validation error) with the control file cited. Flags live only in `docs/`. The leak-hunt test asserts no flags or secrets in source, bundle or HTTP responses. Commit.

## Phase 6 — Security assessment + scorecard

1. Run `/security-assessment`. Fix **every finding of medium severity or higher**; re-run until clean. Record any accepted low findings in the plan.
2. Write `docs/port/SCORECARD.md` from `references/scorecard.md`: one row per challenge, old EXPLOITED vs new BLOCKED. Rows that can't run over HTTP read "per roadmap writeup" and cite the code control.
3. Commit.

## Phase 7 — Port-and-strip audit

Re-walk the route classification table. For every PORT-AND-STRIP route, confirm: served at the old path with the old look, sensitive part removed, "contact support for details" placeholder present, auth enforced **server-side** (not just hidden in the UI), and an attack-suite test covers it. UNPORTED rows appear in the scorecard as exploited-only. Commit any fixes.

## Phase 8 — DEVIATIONS.md

Write `docs/port/DEVIATIONS.md` from `references/deviations-template.md`: the branding deviation plus every **security-positive** deviation (e.g. an admin-only monitoring/SIEM page at the old path behind a server-side admin gate; admin SSO + MFA). Each row: old behavior, new behavior, why, control file, evidence. Commit.

## Phase 9 — Bonus checks (reuse existing OS tooling)

Never write a parallel tool. Use what ships:

- **Hybrid post-quantum key exchange (X25519MLKEM768)** — `scripts/pq-check.mjs`, documented in `docs/security/POST-QUANTUM.md`:
  ```bash
  node scripts/pq-check.mjs --site <old-site HTTPS baseline URL> --json   # expect exit 1: classical-only, FAIL
  node scripts/pq-check.mjs --site <new-site URL> --json                  # expect exit 0: X25519MLKEM768, PASS
  ```
  Run on Node 24.19+ (older 24.x shows `??`). If the old site has no HTTPS endpoint at all, its row reads "no TLS — FAIL". The new-site measurement needs a deployed URL, so its PASS row is filled in after Phase 10's `/deploy-to-dev` (which runs `pq-check` itself). Put both results in the scorecard's bonus section.
- Other bonus rows reuse shipped checks the same way: `node scripts/check-convex-auth.mjs`, `node scripts/audit-gate.mjs`, the security dashboard. Reference them by path.

Commit.

## Phase 10 — Final LOCAL gate → one push → CI → `/deploy-to-dev` (preview)

### 10.1 Local gate — everything must pass before any push

```bash
npm run build          # via doppler run -- in Doppler mode
npm run lint
npm run typecheck
npm test
npx convex dev --once --typecheck=enable 2>&1 | tail -20
node scripts/check-convex-auth.mjs
# attack suite, both targets (old on localhost only), parity at both widths, leak-hunt:
# run the commands recorded in references/attack-suite.md and references/parity.md
```

Any red → fix locally, commit, re-run the whole gate. Do not push a "fix CI" series.

### 10.2 One push, one PR

Push the port branch once and open **one** PR to `main` of the new private repo (`/create-pull-request`). Attach the parity gallery, attack-suite summary (no flag values in the PR body — link `docs/port/SCORECARD.md` instead) and DEVIATIONS.md.

### 10.3 CI

- Jobs that need **no secrets**: lint, typecheck, unit tests, `security` (audit gate, Convex auth gate), Semgrep, detect-secrets.
- Jobs that need **`DOPPLER_TOKEN`** (repo Actions secret): `build`, and any HTTP test job (attack suite `TARGET=new`, leak-hunt over HTTP). Gate those steps on the secret (`if: env.DOPPLER_TOKEN != ''`) so forks and Dependabot skip instead of failing.
- `TARGET=old` and parity never run in CI: the old site is local-only. Their results travel as PR evidence.

> **TODO: final CI + deploy-to-dev specifics pending** — job names, the exact HTTP-test job definition and its secret wiring will be folded in from the RealSec port once its CI stage completes.

### 10.4 `/deploy-to-dev` — preview only

Run `/deploy-to-dev` (dev Clerk + dev Convex keys, Doppler `dev` config). It must produce a **preview** deployment; never `/deploy-to-prod`, never `prd` keys. Then run `pq-check` against the preview URL (Phase 9) and the attack suite with `TARGET=new` against the preview.

> **TODO: final CI + deploy-to-dev specifics pending** — including how the preview-only rule is reconciled with `/deploy-to-dev`'s current use of Vercel's production target on the dev-keyed project, and the protected-preview access step for HTTP tests.

### 10.5 Wrap up

Mark the plan `Status: Complete`, then run `/retrospective` to capture new lessons.

---

## When you're unsure

Stop. `AskUserQuestion`. "Should I keep the old site's auth check / middleware?" is almost always **no — re-implement on this stack**. "Should I drop this leaky page?" is almost always **no — port-and-strip it**.
