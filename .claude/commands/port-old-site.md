---
allowed-tools: Bash, Read, Edit, Write, Glob, Grep, Skill, AskUserQuestion
argument-hint: <path-to-old-site> (absolute or relative to cwd)
description: Port an old site into this Secure Vibe Coding OS install — homepage, blogs, dashboard, and backend pages — locally, with parity proof and old-vs-new security testing, without opening new vulnerabilities
---

# /port-old-site — Port a legacy site onto this Secure Vibe Coding OS install

You are porting an existing application (the **old site**) onto this repo (the **new site** — a Secure Vibe Coding OS install). Your job is to translate the old site's purpose, content, and feature surface into this repo's framework **without weakening its security posture**, and to **prove** it: the new site looks like the old one (parity), and it passes the security checks the old one fails.

## Where this command fits

Run it **manually, after `/install` and before `/deploy-to-dev`**:

```
/install  →  /port-old-site <path>  →  push once  →  CI  →  merge  →  /deploy-to-dev
```

- It does **not** clone or create a repo, and it does **not** run `/install`. It works in the install you are in.
- It does the whole port **locally**: local dev server, local build, local tests. It commits per milestone on **one working branch**.
- It does **not** push, open a PR per phase, run CI, or run `/deploy-to-dev`. It ends by telling the user the next steps (see **Next steps** at the end).

Playbooks for the parity and security phases live in the `port-old-site` skill: `.claude/skills/port-old-site/SKILL.md`, with `references/parity.md` and `references/security-testing.md`. Read each reference when you reach its phase.

## Hard rules (apply to every phase)

1. **Never make assumptions about behavior, data, or auth.** When in doubt, stop and `AskUserQuestion`.
2. **Default to this repo's stack** (Next.js App Router, Convex, Clerk, Tailwind, shadcn/ui, Doppler/.env.local for secrets). If the old site used a different stack, you re-implement equivalent functionality on this stack — do NOT copy-paste server code, framework configs, middleware, auth code, payment code, or env loading from the old site.
3. **Always recommend the more secure option.** If the user requests something that weakens posture (disable CSRF, skip auth on a route, embed third-party scripts, hardcode secrets, accept arbitrary HTML, etc.), explain the risk, propose the secure alternative, and only proceed with the insecure path on explicit confirmation — and record it in the plan's **Deviations log**.
4. **Never port a vulnerability.** If the old site has a weakness (see **Never port these** below, and anything the old-site security baseline finds), fix it on the new site and note it in the Deviations log as a security improvement.
5. **Never weaken or bypass auth protections to make a port work.** No auth bypass in app code, no shared test logins or seeded sign-in accounts, no trust exceptions (allowlisted IPs, header-based skips, "internal" routes without auth).
6. **Secrets live only in Doppler or `.env.local`** (the env layer the install picked: Doppler if `.doppler.yaml` exists, else `.env.local`). Never in the repo, never in a `NEXT_PUBLIC_*` variable — the only exception is an explicit, documented feature flag. No stored password hashes: Clerk owns credentials.
7. **Consult the security skills** in `.claude/skills/security/` for every change that touches an attack surface. Map work to skills:
   - New API routes / server actions → `input-validation`, `rate-limiting`, `csrf-protection`, `error-handling`
   - Auth-touching code → `auth-security`
   - Payments / billing → `payment-security`
   - AI/chat surfaces → `ai-chat-protection`
   - Headers, CSP, cookies → `security-headers`
   - New deps → `dependency-security`
   - Tests → `security-testing`
8. **No `@ts-ignore`.** You may start the local dev server yourself (in the background, through the env layer: `npm run dev:doppler` or `npm run dev`) to check pages, take screenshots and run tests. Stop it when the phase is done.
9. **One working branch, commit per milestone.** Branch once from `main` (see 0.5). Commit with `/commit` at each milestone (every accepted phase, and each backend page). Don't push and don't open PRs during the port.
10. **Run helper scripts by path.** Write any helper (parity runner, security checks, gallery builder) to a file under `scripts/port/` and run it by path (`node scripts/port/<name>.mjs`). No long inline one-liners.
11. **Plan, then confirm, then execute.** At the start of every phase, present the concrete change list and `AskUserQuestion` to confirm before editing files.

## Never port these

If you see any of these in the old site, treat it as a finding: fix it on the new site and log it in the Deviations log.

- **Client-side env vars with secrets** (e.g., `NEXT_PUBLIC_*` containing API keys that should be private): move to server-side; never copy a public exposure.
- **Stored passwords or password hashes**: do not port the auth code. Use Clerk; document this as a security improvement.
- **`dangerouslySetInnerHTML` on user content**: refuse to port verbatim. Sanitize via the input-validation skill.
- **Raw SQL with string concatenation**: re-implement as Convex queries (no SQL surface). Note as a security improvement.
- **Missing auth or per-row authorization on a protected page or endpoint**: enforce it server-side on the new site.
- **A long-lived background worker / cron**: map to a Convex scheduled action or a Vercel Cron, not a separate Node process.
- **S3 / blob storage**: map to Vercel Blob or Convex file storage. Default new buckets to private; only the user can flip to public after explicit confirmation.

## Usage

```
/port-old-site <path-to-old-site>
```

The path is **required** but can be **absolute or relative to the current working directory** (e.g. `/Users/me/code/oldsite`, `~/code/oldsite`, `../oldsite`, or `oldsite`). Always normalize it to an absolute path before any further use, and from that point on store/print the absolute form (so the plan file is unambiguous if the user later runs the command from a different `cwd`).

Resolution recipe — run this once at the very top, after the resume check:

```bash
RAW="$ARGUMENTS"
# Expand ~ if the user typed it
EXPANDED="${RAW/#\~/$HOME}"
# Resolve to absolute. -m so it doesn't fail if a sub-segment is symlinked oddly.
OLD="$(cd "$(dirname -- "$EXPANDED")" 2>/dev/null && cd "$(basename -- "$EXPANDED")" 2>/dev/null && pwd -P)"
# Fallback if the cd-twice form failed (e.g., path is a single segment in cwd):
[ -z "$OLD" ] && OLD="$(cd "$EXPANDED" 2>/dev/null && pwd -P)"
echo "$OLD"
```

If `$ARGUMENTS` is empty, or the resolved `$OLD` is empty / not a directory / not readable, `AskUserQuestion` for a corrected path. **Reject** any resolved path that equals the new-site path (`pwd -P` of this repo) or lies inside it — porting a repo onto itself is a mistake, and the old site must never be committed here. From here on, every reference to "the old-site path" means the absolute, resolved `$OLD`.

## Living plan document

The full port is tracked in **`docs/PORT-PLAN.md`** in this repo. It is the single source of truth for what's done and what's next, and it survives across Claude Code sessions. Treat it as a living checklist:

- Every phase's tasks live there as `- [ ]` items grouped under a phase heading.
- When you finish a task, flip its checkbox to `- [x]` and append the date.
- When the user confirms a phase passed their test, mark the phase's "User accepted" line and update the "Status" line.
- Never rewrite the file from scratch mid-port — only append, edit specific lines, or check off boxes.

### Resume check (run FIRST, before anything else)

```bash
test -f docs/PORT-PLAN.md && echo PLAN_EXISTS || echo NO_PLAN
```

- **If `PLAN_EXISTS`**: read the file fully. Identify the old-site path it was created for, the working branch, the current phase, and which items are still unchecked. Then `AskUserQuestion`:

  > "I found an existing port plan in `docs/PORT-PLAN.md` targeting `<old-path-from-plan>`, currently at `<current-phase>` with `<N>` items still open. Continue this plan, or start over?"

  Options:
  - `Continue this plan` — verify the `$ARGUMENTS` old-site path matches the plan; if it doesn't, ask which is correct. If the plan's `Status:` is still `Awaiting plan approval`, no working branch exists yet: resume at the approval question at the end of 0.4, and cut the branch (0.5) only after `Approve and start`. Otherwise check out the plan's working branch (`git checkout <branch>`). Then jump straight to the next unchecked item under the next active phase. **Skip Phase 0 discovery** — re-read the existing summary from the plan instead. Prefer resuming in the same Claude Code session after a stall; the plan says where to continue either way.
  - `Start over (replace the plan)` — confirm a second time (this is destructive): `AskUserQuestion` "Confirm: I will overwrite docs/PORT-PLAN.md. Commits already on the working branch stay on disk but will no longer be referenced by the plan. Proceed?". On confirm, `Read` the existing file once for archival reference, rename it to `docs/PORT-PLAN.archive-<YYYY-MM-DD>.md`, then continue with Phase 0.
  - `Cancel` — stop.

- **If `NO_PLAN`**: continue to Phase 0.

---

## Phase 0 — Pre-flight (run before showing any plan)

### 0.1 Confirm Secure Vibe Coding OS is installed *here*

Run these checks in the current working directory (`pwd`):

```bash
test -f package.json && test -f app/layout.tsx && test -d app/dashboard && test -d convex && test -d .claude/skills/security && echo OS_PRESENT || echo OS_MISSING
test -f .doppler.yaml && echo DOPPLER || (test -f .env.local && echo LEGACY || echo NO_ENV)
test -f docs/INSTALL.md && echo INSTALLED || echo NOT_INSTALLED
node scripts/modules.mjs status
```

- If `OS_MISSING`: STOP. Tell the user this directory does not look like a Secure Vibe Coding OS install and ask them to run `/install` first or `cd` to the right project.
- If `NOT_INSTALLED` or `NO_ENV`: STOP. This command runs after `/install`; tell the user to run `/install` first, then re-run `/port-old-site <path>`.
- Capture the env mode (`DOPPLER` or `LEGACY`) — every later command that touches secrets or runs the app must respect it.
- Capture the installed content modules. Porting phases build on them:
  - **Phase 1 (homepage)** requires `homepage-content`; **Phase 2 (blog)** requires `blog`; the dashboard remap can start from `dashboard-sample`; offer `pricing` if the old site sold subscriptions.
  - Before the relevant phase, if its module is missing, AskUserQuestion: "Module X isn't installed — install it now?" On yes, run `node scripts/modules.mjs install <name>` and perform the steps in `templates/modules/<name>/INSTALL.md` (the `/add-module` flow).

### 0.2 Confirm the old-site path is reachable and reviewable

`$OLD` was already resolved to an absolute path in the **Usage** step above. Confirm two things now:

**(a) Reachable from this Claude Code session.** A path can resolve and still be unreadable if it lies outside the harness's allowed directories. Probe before relying on it:

```bash
test -d "$OLD" -a -r "$OLD" && echo READABLE || echo UNREADABLE
ls -1 "$OLD" 2>/dev/null | head -5
```

If `UNREADABLE` (or the listing is empty when the dir clearly should not be), the path resolves but Claude can't read it — the user likely needs to add the parent dir to `additionalDirectories` in their settings, or move/symlink the repo into an already-allowed directory. Stop, explain that, and `AskUserQuestion` whether to retry the same path, accept a different path, or cancel.

**(b) Enough markers to actually review.** Look for at least one credible codebase marker (read-only, don't execute):

```bash
for f in package.json requirements.txt pyproject.toml composer.json Gemfile go.mod Cargo.toml \
         next.config.js next.config.ts next.config.mjs vite.config.ts vite.config.js \
         astro.config.mjs nuxt.config.ts svelte.config.js \
         index.html app.py manage.py main.go README.md README.rst; do
  test -f "$OLD/$f" && echo "MARKER:$f"
done
```

If no markers come back, the directory may not actually be a code repo. Echo the resolved absolute `$OLD` back to the user, ask whether they pointed at the right path, and `AskUserQuestion` for the next step (retry path / cancel).

Once readable + at least one marker found, read each marker you got a hit on (e.g., `package.json` for deps + scripts, `next.config.*` to confirm framework, `README.md` for the product description). Identify: framework, language, primary pages/routes, data layer, auth, payments (if any), public APIs, third-party integrations, and **how the old site runs locally** (its dev/start script and port).

### 0.2.5 Brief identification — confirm this is the right site BEFORE the deep read

Before sinking time into the full deep-read in 0.3, present a **short** identification of what you found and ask the user to confirm it's the intended old site. Keep this to ~5 lines; do not draft the full summary yet.

Write back to the user, in this exact shape:

> I read the codebase at `<resolved absolute $OLD>`. Quick identification:
> - **Project name / package**: `<name from package.json or repo dir>`
> - **Stack**: `<framework + language + key libs>` (e.g., "Next.js 14 + TypeScript + Prisma + NextAuth")
> - **Apparent purpose** (from README + top-level routes): `<one-line guess>`
> - **Top-level dirs**: `<comma-separated, max 8>`
> - **Last modified** (newest file under src/app/pages, ignoring node_modules): `<date>`
>
> Is this the site you want to port?

Then `AskUserQuestion`:

- `Yes, this is the right site — proceed to deep-read`
- `Wrong path / wrong repo — let me give you a different one`
- `Right path but my description is off — let me clarify`

Behavior:
- `Yes`: continue to Phase 0.3.
- `Wrong path`: collect the corrected path via the "Other" field, re-run the resolution recipe from the **Usage** step against it, re-run 0.2 (reachable + markers), and re-run 0.2.5. Loop until the user says yes or cancels.
- `Right path but my description is off`: take the user's correction (free text via "Other") as ground truth — if they say it's a different stack or product than you guessed (e.g., "no, this is a Django app served behind Next, not Next itself"), revise your understanding accordingly and re-show the brief identification. Only proceed to 0.3 once they confirm.

This brief confirmation is mandatory. Do not skip it even if 0.2 found markers — the marker scan tells you the path is *a* codebase, not that it's *the* codebase.

### 0.3 Deep-read the old site

Read enough of the old site to *describe it back accurately*. Use `Read`/`Glob`/`Grep`. Build a written summary that includes:

- **What the product is** (1–2 sentences — what does it do, for whom?).
- **Core pages** (public + authenticated) — list each route/page and its purpose. This list is also the parity matrix and the protected-route list for security testing.
- **Data model** — main entities, where they live (DB, files, third-party).
- **Auth model** — anonymous-vs-authenticated, roles/permissions if any.
- **Payments / monetization** — none / Stripe / other.
- **Third-party integrations** — OAuth providers, APIs, webhooks, analytics.
- **Public assets** — branding, logos, hero imagery, color palette, copy tone.
- **Security concerns spotted while reading** — name the **Never port these** categories only. Routes, payloads and responses go to the gitignored `test-results/port/security/`, never into `docs/PORT-PLAN.md` (it is committed).

Present this summary to the user and `AskUserQuestion`:

> "Does this summary of your old site match your intent for the port? Anything to correct or add before I draft the phase plan?"

Options: `Looks correct, draft the plan` / `I have corrections` / `Cancel port`.

If `I have corrections`, take their input as free text via the "Other" field and revise the summary; re-confirm.

### 0.4 Draft the phase plan and write it to `docs/PORT-PLAN.md`

Build the plan tailored to what you found in 0.3. Each backend page in the old site becomes its own Phase 4+ entry. Write the file using the structure below, with **every actionable task as a `- [ ]` checkbox**, so the user can see at a glance what is queued and you can check items off as you finish them.

Plan-doc skeleton (write this verbatim, filling in the placeholders):

```markdown
# Port plan: <Old site name> → this Secure Vibe Coding OS install

- **Old-site path:** `<absolute path>`
- **Old site runs at:** `http://localhost:<port>` (or `<live URL>` — owner permission given on <date>; who gave it is kept in the local `test-results/port/permission.md`)
- **New-site path:** `<absolute path of this repo>`
- **Working branch:** `feat/port-<old-site-slug>`
- **Env mode:** `<DOPPLER | LEGACY>`
- **Created:** `<YYYY-MM-DD>`
- **Status:** `Awaiting plan approval`
- **Current phase:** `Phase 0 — pending approval`

## Old-site summary (confirmed by user in Phase 0.3)

<the summary text the user accepted; security concerns as category names only, no routes or payloads>

## Phase 0 — Baseline
- [ ] Working branch `feat/port-<old-site-slug>` cut from latest main
- [ ] Old site running locally (or owner permission recorded for its live URL)
- [ ] Old-site screenshots captured (desktop + mobile, every page in the parity matrix)
- [ ] Old-site security baseline recorded (see "Security testing — old vs new")
- [ ] Milestone commit

## Phase 1 — Homepage
- [ ] Old-site asset inventory complete — every homepage image and copy block catalogued
- [ ] Old-site images copied into `public/` and wired to landing components (feature illustrations, section graphics, logos, etc.)
- [ ] `NEXT_PUBLIC_SITE_NAME` updated to the old site's product name (Doppler `dev` config in Doppler mode, `.env.local` in legacy mode)
- [ ] `app/layout.tsx` `metadata.title` set to old site's title (reuse if strong; improve if vague/keyword-stuffed)
- [ ] `app/layout.tsx` `metadata.description` set to old site's description (the template currently mis-uses SITE_NAME as the description — replace with a real description string)
- [ ] OG tags (`openGraph.title`, `openGraph.description`, `openGraph.images`) updated to match
- [ ] Boilerplate references purged: `app/(landing)/hero-section.tsx` no longer reads `Build Secure Applications with <SITE_NAME>` — replaced with the old site's hero copy
- [ ] `app/feed.xml/route.ts`, `app/(landing)/footer.tsx`, `app/(landing)/header.tsx`, `app/dashboard/app-sidebar.tsx` verified to render the new product name via `NEXT_PUBLIC_SITE_NAME`
- [ ] Hero copy: reused from old site if strong, improved otherwise
- [ ] **Hero banner: freshly generated 16:9 image projecting the backend UI** (per Phase 0 plan — dashboard / data / workflow this product's authenticated users will actually see). The old hero is NOT reused here — backend projection is the whole point of this image.
- [ ] Feature section images: reused from old site
- [ ] Every other landing image: reused from old site
- [ ] Feature sections: copy reused verbatim from old site where strong, improved otherwise
- [ ] Testimonials reconciled (real reused with attribution / removed / clearly placeholder)
- [ ] FAQs reused from old-site content (light copy edits OK; do not invent)
- [ ] CTAs point to existing routes
- [ ] `npx tsc --noEmit` green
- [ ] User accepted: <pending>
- [ ] Milestone commit

## Phase 2 — Blog
- [ ] Removed `content/blog/getting-started-with-secure-vibe-coding.mdx`
- [ ] Removed `content/blog/llm-seo-optimization-guide.mdx`
- [ ] Removed `content/blog/security-best-practices-for-saas.mdx`
- [ ] Removed orphaned banner images under `public/blog/images/`
- [ ] User approved 10-topic list
- [ ] Post 1 created (<topic>)
- [ ] Post 2 created (<topic>)
- [ ] Post 3 created (<topic>)
- [ ] Post 4 created (<topic>)
- [ ] Post 5 created (<topic>)
- [ ] Post 6 created (<topic>)
- [ ] Post 7 created (<topic>)
- [ ] Post 8 created (<topic>)
- [ ] Post 9 created (<topic>)
- [ ] Post 10 created (<topic>)
- [ ] `npx tsc --noEmit` green
- [ ] User accepted: <pending>
- [ ] Milestone commit

## Phase 3 — Dashboard relevance
- [ ] `section-cards.tsx` metric labels/icons updated
- [ ] `chart-area-interactive.tsx` axis/series labels updated
- [ ] `data.json` rows reshaped to old-site primary entity
- [ ] `data-table.tsx` columns reshaped to new schema
- [ ] Security dashboard untouched (verified)
- [ ] `convex/schema.ts` untouched (verified)
- [ ] `npx tsc --noEmit` green
- [ ] User accepted: <pending>
- [ ] Milestone commit

## Phase 4+ — Backend pages
<one subsection per old-site backend page; each with checkboxes for inventory, schema additions, queries/mutations, page UI, validation, rate limiting, CSRF (if applicable), error handling, security logging, tests, user accept, milestone commit>

## Parity proof
- [ ] Harness in `scripts/port/` (run by path); evidence in gitignored `test-results/port/`
- [ ] Every page ≤1% diff at desktop and mobile
- [ ] Gallery built
- [ ] Summary table below
- [ ] Milestone commit

<summary table: page | state | desktop % | mobile % | masks>

## Security testing — old vs new
- [ ] Same checks run against old and new (see `references/security-testing.md`)
- [ ] `/security-assessment` on the new site; every medium-or-higher finding fixed
- [ ] Results table below
- [ ] Milestone commit

<summary table, one row per check category: check | old site pass/fail | new site pass/fail | control on the new site (file). Per-route findings stay in the local `test-results/port/security/`>

## Final local gate
- [ ] Build, lint, typecheck, tests green
- [ ] Parity re-run green
- [ ] Security checks re-run on the new site green
- [ ] Final commit

## Deviations log
<every deliberate difference from the old site, in one place: date, what, why, mitigation. Includes branding (the visual deviation masked in parity), every vulnerability fixed instead of ported, and every insecure-by-default choice the user approved>

## Notes for resume
<short pointer to the next unchecked item, kept updated at end of every phase>
```

After writing the file, summarize the plan inline in chat (top-level phases + total task count) and `AskUserQuestion`:

> "I've written the full port plan to `docs/PORT-PLAN.md`. Please review it. Approve to start, request changes, or cancel."

Options: `Approve and start` / `I want changes to the plan` / `Cancel`.

- If `I want changes to the plan`: collect the user's edits via "Other", apply them by editing `docs/PORT-PLAN.md` (Edit tool, do not rewrite the file), then re-confirm. Loop until approved.
- If `Cancel`: stop and leave the plan file in place so they can resume later.
- Only on `Approve and start` do you proceed. Update the plan's `Status:` to `Baseline in progress` and `Current phase:` to `Phase 0 — Baseline` before doing anything else.

### 0.5 Working branch (once for the whole port)

```bash
git checkout main && git pull
git rev-parse --verify --quiet refs/heads/feat/port-<old-site-slug> && echo BRANCH_EXISTS
git checkout -b feat/port-<old-site-slug>
```

If `BRANCH_EXISTS` (for example after `Start over` on the same old site), don't reuse, reset or delete it — its commits stay as they are. `AskUserQuestion` for an unused name (suggest `feat/port-<old-site-slug>-2`), cut that instead, and record it as the plan's `Working branch:`.

Every phase commits here. Make sure `test-results/` is in `.gitignore` (add it if missing) so screenshots and reports stay local.

### 0.6 Baseline the old site

Take the "before" picture now, before any page changes, so parity and security have a fixed reference.

1. **Run the old site locally.** Start it from `$OLD` with its own dev/start script (install its deps there, in its own directory), on a port that doesn't clash with the new site (3000). Never copy it into this repo, never commit it, never deploy it. If it can't run locally, use its live URL **only with the site owner's permission**. The security checks actively probe auth, CSRF, rate limits and input handling, so getting that permission is the user's legal responsibility; you can't verify it, so ask the user to confirm it explicitly and stop if they can't; record who gave it and when in `test-results/port/permission.md` (local, gitignored) and only the date in the plan.
2. **Screenshot it** at desktop and mobile for every page and state in the parity matrix (`references/parity.md` → "What to shoot") with `node scripts/port/parity.mjs --baseline`. It stores them under `test-results/port/parity/old/`; every later parity run compares against these saved images, not a fresh shot of the old site.
3. **Run the security checks against it** (`references/security-testing.md`) and record the old-site column of the summary table (detail stays in `test-results/port/security/`). Findings here feed **Never port these** and the Deviations log.

Check off the Baseline items, then `/commit` ("chore: port baseline and plan").

---

## Phase completion protocol (apply to every phase, 1 through N)

This protocol is mandatory. Do **not** skip steps and do **not** start the next phase without it.

1. **Open the phase**: read `docs/PORT-PLAN.md`, find the next phase whose tasks aren't all checked, update `Status:` and `Current phase:` to reflect that phase is in progress, list the open `- [ ]` items in chat.
2. **Execute one task at a time**: after each task completes, update its checkbox to `- [x] <task> (<YYYY-MM-DD>)` in `docs/PORT-PLAN.md` using the Edit tool. Do not batch checkbox updates — flip them as you go so a session restart sees accurate progress.
3. **Phase build/verify**: run `npx tsc --noEmit` (and `npx convex dev --once --typecheck=enable` for Convex changes). Fix anything red before moving on. Start the local dev server if it isn't running and load the phase's pages yourself. Check the corresponding plan items.
4. **User test gate**: at the end of every phase, `AskUserQuestion`:

   > "Phase `<N>` (`<name>`) is implemented, typechecks clean and is running at http://localhost:3000. Please check it (homepage / blog index / dashboard / etc.) and tell me whether it's accepted."

   Options:
   - `Accepted, commit and continue`
   - `Needs changes — I have feedback`
   - `Pause here, I'll come back later`

   - On `Accepted`: flip the phase's `User accepted: <pending>` line to `User accepted: <YYYY-MM-DD>`, run `/commit` (milestone commit on the working branch — no push, no PR), then continue to the next phase by re-entering this protocol at step 1.
   - On `Needs changes`: take the feedback (free text via "Other"), apply edits, re-run typecheck, re-ask the test gate. Do NOT mark the phase accepted.
   - On `Pause`: commit the work so far, update `Status:` in the plan to `Paused at end of Phase <N>` and `Notes for resume` to point at the first unchecked item of Phase `<N+1>`. Stop the command. The user will re-run `/port-old-site <path>` later — the resume check at the top of this command will find the plan and pick up where they left off.
5. **Never proceed to phase `N+1` without an explicit "Accepted" answer for phase `N`.**

---

## Phase 1 — Homepage port

Goal: replace the new repo's landing page so that it is *fully relevant to the old site's product*. **Reuse the old site's images and copy** for the bulk of the page (feature sections, illustrations, testimonials, FAQs). The **hero banner is the one exception** — it is freshly generated to project the backend UI this product's authenticated users will see (per the Phase 0 plan), since the old site's hero typically advertises the marketing brand, not the application backend. Log the new hero in the Deviations log; parity masks it.

### 1.1 Inventory old-site assets

Before touching any landing component, walk the old site and catalogue:

- **Images**: hero, feature illustrations, section graphics, logos, OG/social images. Note path on disk (or URL if remote), dimensions, and intended placement.
- **Copy**: hero headline + subhead, feature section titles + body copy, testimonials (with attribution), FAQ Q+A pairs, CTA text, footer text.
- **Brand**: color palette / typography hints — to keep the regenerated hero stylistically aligned.

Write the inventory into the plan (`docs/PORT-PLAN.md`) under Phase 1 so the user can review what's being carried over.

### 1.2 Files in scope

- **Site name (env var)** — `NEXT_PUBLIC_SITE_NAME`. Set during `/install`, read in 6+ places. Update first via the env layer:
  - **Doppler mode**: `doppler secrets set NEXT_PUBLIC_SITE_NAME=<old-site-product-name> --config dev`.
  - **Legacy mode**: edit the `NEXT_PUBLIC_SITE_NAME=` line in `.env.local`.
  - Restart the local dev server so Next.js inlines the new value.
- `app/layout.tsx` — set `metadata.title` and `metadata.description` to literals derived from the old site. The template currently has `description: process.env.NEXT_PUBLIC_SITE_NAME || "..."` — that's a bug (description ≠ name). Replace with the old site's actual description (or improved if weak). Also update `openGraph.title`, `openGraph.description`, and `openGraph.images` (point at `public/landing/hero.jpg` once generated).
- `app/(landing)/page.tsx` and every component it imports from `app/(landing)/` (hero, features, testimonials, FAQs, CTA, footer text, etc.).
- `app/(landing)/hero-section.tsx` — the boilerplate reads `Build Secure Applications with {NEXT_PUBLIC_SITE_NAME}`. Replace the entire headline with the old site's hero copy. The "Build Secure Applications with X" prefix must go for a ported product.
- `app/(landing)/header.tsx`, `app/(landing)/footer.tsx`, `app/dashboard/app-sidebar.tsx`, `app/feed.xml/route.ts` — these read `NEXT_PUBLIC_SITE_NAME` and will pick up the new name automatically once the env var is updated and the app is rebuilt. Verify visually after restart — do not edit them unless something is hardcoded.
- Old-site images: copy them into `public/` (e.g., `public/landing/<name>.jpg`) and rewire the imports in the landing components. Local files only — don't add new external image domains to `next.config` without explicit user approval (see security checks in 1.5).
- Hero image only: freshly generated via `scripts/generate-image.js` (see 1.3). Save to `public/landing/hero.jpg` (or similar) and import from the hero component.
- Add `data-parity="..."` attributes to volatile and branding elements as you go (see `references/parity.md` → Masking).

### 1.3 Hero banner — generate fresh, project the backend UI

The hero is the one image that must be regenerated. The old site's hero almost certainly advertises a marketing brand, not the application backend the new site puts behind auth — so reusing it would mis-set expectations. Generate a new 16:9 hero that:

- (a) Is visually relevant to the old site's product domain, and
- (b) **Projects what the backend of the application can look like** — suggest the dashboard / data / workflow / map / chart / queue / table that authenticated users will see (pull these specifics from the Phase 0 plan).

Prompt template (fill in from the plan):

```bash
# Doppler mode
doppler run -- node scripts/generate-image.js "<product domain> dashboard hero — <specific backend artifact, e.g., 'analytics overview with KPI cards and time-series chart'>, modern UI, 16:9, no text in image, <brand-aligned style>" "public/landing/hero.jpg" --aspect-ratio 16:9
# Legacy mode
node scripts/generate-image.js "<...same prompt...>" "public/landing/hero.jpg" --aspect-ratio 16:9
```

If the script reports `GEMINI_API_KEY is not set`, follow the missing-key flow documented in `.claude/commands/create-blog.md` (offer "I'll add it" or "I'll paste it here, you handle it" — never echo the key back in chat).

### 1.4 Copy & section content — reuse first, improve where weak

For everything below the hero, the directive is **reuse**:

- **Feature sections**: copy verbatim from the old site's actual sections (titles + body copy). Improve only if a block is genuinely weak — vague, broken, or full of dead-link CTAs. Do not invent capabilities the old site doesn't advertise.
- **Testimonials**: if the old site has real testimonials with attribution, reuse them as-is. If they're stock/placeholder, either remove the section or mark it clearly as a placeholder.
- **FAQs**: pull from the old site's actual FAQ / docs / support content. Light copy edits are fine; do not invent Q+A.
- **Hero copy** (headline + subhead): reuse the old site's value prop verbatim if strong. If it's weak, improve it using the Phase 0.3 summary the user accepted.
- **CTAs**: point to routes that exist on the new site (sign-in, dashboard, contact). If a route doesn't exist yet, use `#` and add a note in the plan.

### 1.5 Security checks for Phase 1

Even on a content-only homepage, watch for:
- **No raw HTML from the old site** — if you copy copy or markup, sanitize. If you must render HTML, use a vetted sanitizer (see `input-validation`).
- **Image hosting**: keep images local in `public/`. Don't add new external image domains to `next.config` without explicit user approval.
- **External scripts** (analytics, chat widgets, embeds): default = don't add them. If the user requests one, route through `security-headers` (CSP) and `dependency-security` first.
- **Metadata leaks**: don't include internal URLs, staging hosts, or admin emails in `<meta>`.

### 1.6 Verify and commit

```bash
npx tsc --noEmit
```

Load the homepage on the local dev server, then run the user test gate. On acceptance, `/commit`.

---

## Phase 2 — Blog content port

Goal: remove the 3 placeholder posts and replace with 10 articles relevant to the old site's product.

### 2.1 Remove placeholders

The placeholders live in `content/blog/`:
- `getting-started-with-secure-vibe-coding.mdx`
- `llm-seo-optimization-guide.mdx`
- `security-best-practices-for-saas.mdx`

Delete those three files and any images they reference under `public/blog/images/` that are no longer used.

### 2.2 Generate 10 new posts via `/create-blog`

Propose a list of 10 topics derived from the old site's product domain. Examples of topic angles to pull from:
- The product's core problem and how to solve it (top-of-funnel, SEO).
- The product's primary features, one per post.
- Industry / domain context that would attract the product's target users.
- Comparison / "vs." posts (only if accurate — never invent competitive claims).
- Migration / how-to guides specific to the product.

If the old site already has blog posts, offer to port them instead of (or alongside) new ones; ported posts go through the same MDX rules below.

Present the 10-topic list and `AskUserQuestion` for approval / edits before generating.

For each approved topic, invoke the create-blog skill:

```
Skill: create-blog with arg "<topic>"
```

Each post will produce a banner image via `scripts/generate-image.js`. Do **not** regenerate or alter any post that the user has already accepted; treat each blog as atomic.

### 2.3 Security checks for Phase 2

- MDX content can execute components — restrict imports in posts to the existing whitelisted MDX components (see `app/blog/components/`). Do not enable arbitrary component imports.
- Frontmatter `image:` paths must be local under `public/blog/images/`. Reject external URLs.
- If a topic touches code samples, verify samples don't include real secrets or insecure patterns (see `security-awareness/injection-vulnerabilities`).

### 2.4 Verify and commit

`npx tsc --noEmit`, load `/blog` locally, user test gate, then `/commit`.

---

## Phase 3 — Dashboard relevance

Goal: keep the new repo's dashboard layout/format intact, but change *what is shown* so it is meaningful to the old site's domain. Do **not** restructure the dashboard or change its routing/auth model in this phase.

### 3.1 Files in scope

- `app/dashboard/page.tsx` — top-level layout stays; section composition can change.
- `app/dashboard/section-cards.tsx` — card metrics: change labels, units, icons to match the old site's domain (e.g., "Active Customers", "Open Tickets", "Inventory On Hand"). Use placeholder numbers for now and clearly mark them as such.
- `app/dashboard/chart-area-interactive.tsx` — change axis labels, series names, and legend to the old site's domain. Keep the chart shape; do not wire to real data yet.
- `app/dashboard/data.json` — replace seed rows with rows whose schema matches the old site's primary entity (e.g., Orders, Patients, Projects). Keep field count similar so the existing `data-table.tsx` columns work.
- `app/dashboard/data-table.tsx` — adjust column headers and accessor keys to match the new `data.json` schema.
- `components/section-cards.tsx` icons (lucide / tabler) — pick icons that match the new domain.

### 3.2 Hard constraints for Phase 3

- **Do NOT** modify `app/dashboard/security/` or `app/dashboard/app-sidebar.tsx` admin gating logic. Security dashboard stays as-is.
- **Do NOT** change Convex schemas (`convex/schema.ts`) yet — Phase 4+ phases handle real entities.
- **Do NOT** add new API routes or Convex queries in this phase. Keep it presentational.

### 3.3 Security checks for Phase 3

- Confirm any new copy/labels do not leak admin-only terminology to non-admin users (review `app-sidebar.tsx` admin gates remain intact).
- Re-read `auth-security` to confirm the admin-vs-member split still matches the old site's role model. If the old site has roles beyond admin/member, defer that to a later phase and note it.

### 3.4 Verify and commit

`npx tsc --noEmit`, load `/dashboard` locally, user test gate, `/commit`.

---

## Phase 4+ — One backend page per phase

For each authenticated/backend page identified in Phase 0.3, run a dedicated phase. Order them by dependency (entities that other pages reference go first).

### Per-page phase template

Before starting each phase, present the page's plan and `AskUserQuestion` for approval.

#### A. Inventory the old page

Read the old site's implementation of this page. Document:
- Inputs (URL params, query string, form fields, file uploads).
- Auth (anonymous, member, admin) and any per-row authorization.
- Reads (which DB tables / external APIs).
- Writes (mutations, side effects, emails, payments, webhooks).
- Validation and error handling.
- Rate limits, CSRF tokens, idempotency.
- Weaknesses (cross-check the old-site security baseline) — these get fixed, not ported.

#### B. Map to this stack

- **Routing**: a new file under `app/dashboard/<slug>/page.tsx` (or a public route under `app/<slug>/page.tsx` if it was unauthenticated). Match the old slug if SEO-relevant.
- **Server logic**: Convex queries/mutations under `convex/<entity>.ts`. Never use `fetch` to call external APIs from a client component for sensitive operations — proxy through Convex actions or a Next.js Route Handler.
- **Schema**: extend `convex/schema.ts` with the entity. Add indexes that match the old site's access patterns.
- **Auth**: use `useQuery(api.users.checkIsAdmin)` and existing Clerk gates, enforced server-side. For per-row authorization, read `auth-security`.
- **Validation**: every mutation argument validated via Convex `v.*` validators **and** server-side business-rule checks (see `input-validation`). Never trust the client.
- **Rate limiting**: any mutation that can be triggered repeatedly (search, contact, AI prompts, login adjacent) gets rate-limited per `rate-limiting`.
- **CSRF**: any non-Convex POST endpoint must use the project's CSRF helper (see `csrf-protection`). Convex mutations are CSRF-safe by design — do not introduce parallel REST endpoints.
- **Error handling**: never echo raw error messages to the client (see `error-handling`). Return structured, non-leaky errors.
- **Logging**: log auth-relevant events to `securityEvents` (see `convex/security.ts`).

#### C. UI

- Reuse existing shadcn/ui primitives in `components/ui/` and the dashboard layout.
- Don't add new UI libraries without `dependency-security` review.
- All forms use server-side validation; client validation is UX-only.

#### D. Tests

Add at minimum one happy-path and one auth-failure test using the patterns in `security-testing`.

#### E. Migration of data (if applicable)

If the user wants existing data migrated:
- **STOP and confirm** the source DB credentials path. Never paste live credentials into chat.
- Write a one-shot migration as a Convex action that reads from a temporary export file (CSV / JSON) the user places under a gitignored path. Do not connect to the old DB directly from this repo without a written, time-boxed credential and explicit approval.
- Never migrate password hashes; users sign in through Clerk.

#### F. Verify and commit

`npx tsc --noEmit` (plus the Convex typecheck), load the page locally, user test gate, `/commit`.

---

## Phase N+1 — Parity proof

Read `.claude/skills/port-old-site/references/parity.md`. Then:

1. Run the harness in `scripts/port/` by path: it compares the new site on `http://localhost:3000` against the old-site baseline saved in 0.6.
2. Every page and state in the parity matrix, at **desktop and mobile**, must be **≤1% pixel diff**. Mask only volatile regions (dates, build ids, random ids) and the deviations in the Deviations log (branding, the new hero). Any other difference is a parity bug: fix the page.
3. Build the screenshot gallery (old | new | diff per case) in `test-results/port/parity/`. It stays local; paste the summary table into the plan.
4. `/commit`.

---

## Phase N+2 — Security testing: old vs new

Read `.claude/skills/port-old-site/references/security-testing.md`. Then:

1. Run the **same** checks against the old site and the new site: the OS's existing security tests and `/security-assessment`, security headers, auth/access control on protected routes, input validation, rate limiting, and a secrets/leak scan of the source, the built bundle and HTTP responses.
2. Fill the summary table in the plan: per check category, what the old site fails and the new site passes, with the control on the new site that makes it pass (a file, not a claim). Itemized findings (routes, payloads, responses) stay in the gitignored `test-results/port/security/`, so the repo's history never holds a list of the old site's weaknesses.
3. Anything the **new** site fails is a blocker: fix it, re-run, and log the fix. Fix every medium-or-higher `/security-assessment` finding.
4. `/commit`.

---

## Final local gate

Nothing is pushed until all of this is green locally, in this order:

```bash
# Doppler mode (legacy: drop "doppler run --"). Run as one script: it stops at the first failure.
set -eo pipefail                     # any failing step (or pipeline) fails the whole gate
doppler run -- npm run build
npm run lint
npm run typecheck
npm test
npx convex dev --once --typecheck=enable 2>&1 | tail -20
# Serve the production build you just made. Stop the dev server first: port 3000 must be
# free, or the checks would hit whatever else is listening there.
if curl -s -o /dev/null http://localhost:3000; then echo "port 3000 is busy, stop it first"; exit 1; fi
doppler run -- npm start & SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null' EXIT      # the server is stopped on success and on failure
until curl -sf -o /dev/null http://localhost:3000; do kill -0 $SERVER_PID || exit 1; sleep 1; done
node scripts/port/parity.mjs                                          # every case ≤1%, desktop + mobile
node scripts/port/security-checks.mjs http://localhost:3000 --label new   # new site: all pass
```

Also: `git status` clean apart from the final commit; no old-site files in the repo; no secrets in tracked files (`/scan-secrets`). Check off the Final local gate items, set `Status:` to `Port complete — ready to push`, and make the final `/commit`.

If a sub-step fails three times, note it in the plan, stop, and tell the user what is red. Do not hand off a red gate.

## Next steps (tell the user, then stop)

The command ends here. Stop the local dev server and the old site, then tell the user:

1. **Point `origin` at your product repo** (`git remote get-url origin`). On a fresh clone it still points at the template, so there is nowhere to push. Create your private repo without pushing or deploying: `node scripts/deploy.mjs github-setup --repo-name="<name>" --owner="<user|org>" --no-push`, then in Doppler mode `node scripts/setup.mjs doppler-create-ci-token` so CI can read its secrets. The new repo is empty, so publish its base branch before the port branch: `git push -u origin main` (local `main` is the installed site, without the port). `/deploy-to-dev` later finds the repo already configured.
2. **Push once**: `/push` the working branch and open one PR to `main` with `/create-pull-request` (branch rules in `CLAUDE.md`).
3. **Let CI run** (`/ci-status`). CI confirms what the local gate already proved; if it finds something, fix locally, re-run the gate, push again.
4. **Merge the approved PR into `main`, then update local `main`**: `git checkout main && git pull`. `/deploy-to-dev` pushes local `main`, so a port still on the working branch would not be deployed.
5. **Then run `/deploy-to-dev` from `main`.**

---

## When you're unsure

Stop. `AskUserQuestion`. The right answer to "should I keep the old site's auth check?" or "should I copy this middleware?" is almost always **no, re-implement on this stack** — but ask before deviating from a literal port of business logic.
