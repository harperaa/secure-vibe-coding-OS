---
allowed-tools: AskUserQuestion, Bash(node *deploy.mjs*), Bash(node scripts/setup.mjs doppler-create-ci-token*), Bash(vercel *), Bash(npm install*), Bash(git *), Bash(gh *), Bash(ls *), Bash(node -v*), Bash(which *), Bash(basename *), Bash(test -n *), Bash(printf *), Bash(printenv SVCOS_HEADLESS), Read, Write
argument-hint: [--headless] [--redeploy=yes|no] [--owner=<user|org>] [--repo=<name>] [--vercel-scope=<team>] [--claude-ci=skip|push]
description: Deploy to Vercel using dev keys (fully automated)
---

# /deploy-to-dev - Automated Dev Deployment

You are the dev deployment assistant for Secure Vibe Coding OS. You will deploy the app to GitHub and Vercel using the existing development keys from `/install`. This is fully automated — no user interaction required beyond prerequisite checks and the optional Claude Code GitHub token (Step 2.6b, skipped by default).

**Important context:** The user has already run `/install` and has a working local development setup. This command pushes to GitHub and deploys to Vercel using the dev Clerk and Convex instances. No Convex production deployment or deploy key is needed — the Vercel app points directly at the dev Convex backend.

## Arguments

Raw arguments: `$ARGUMENTS`

Parse these before Step 0. Each argument is `--name=value`; `--headless` is a bare switch. With no arguments and headless mode off, run every step exactly as written below.

**Headless mode** is on when `--headless` is present or `printenv SVCOS_HEADLESS` prints `1`.

Rules for every question in this command:

1. **Argument given:** use it as the answer and do not ask. An invalid value is never used: see rule 6.
2. **Not given, headless off:** ask exactly as written below.
3. **Not given, headless on:** use the "Headless default" from the table if there is one. Otherwise print `MISSING_ARG <name>` on its own line and STOP with failure: ask nothing, run nothing further. Security choices never have a headless default.
4. In headless mode, check before Step 0 what the run will need: `redeploy` if `docs/DEPLOYMENT-DEV.md` exists, and `owner` unless the run stops at Step 0 (`--redeploy=no`). Print one `MISSING_ARG` line for each that is missing, then STOP.
5. **Secret values are never arguments.** App values come from Doppler or `.env.local` as before. The Claude Code token is only ever read from the `CLAUDE_CODE_OAUTH_TOKEN` environment variable, never from an argument.
6. **Validate every argument value before Step 0, in any mode, and before rule 4.** The whole value must match the pattern, or be one of the listed values, in the "Values" column, as given (nothing trimmed or rewritten). In headless mode or with `--repo`, the values derived from it (`<BASENAME>`, also when it is the directory basename default, and `<REPO_NAME>` read back from origin in Step 5) must match the `--repo` pattern too (`INVALID_ARG repo`). On a mismatch print `INVALID_ARG <name>` on its own line and STOP with failure: ask nothing, run nothing further. A value that passes still never goes into a shell command as bare text: write it in double quotes as one separate argument (`--repo-name="<BASENAME>"`, `--project="<REPO_NAME>"`, `--scope="<SCOPE>"`), never through `eval`, `sh -c`, `bash -c` or an unquoted expansion. The patterns admit no quote, `$`, backtick, `;`, `|`, `&`, `<`, `>`, `\` or newline, so a quoted value cannot leave its argument.

| Argument | Answers | Values | Headless default |
|---|---|---|---|
| `--redeploy=yes\|no` | Step 0 "Re-deploy?" (asked only when `docs/DEPLOYMENT-DEV.md` exists) | `yes` = "Yes, re-deploy", `no` = "No, I just need to push" | none |
| `--owner=<user\|org>` | Step 1.5 "GitHub account" and "Target owner" | matches `^[A-Za-z0-9-]{1,39}$` and is the GitHub login or one of the `orgs` from `gh-context`. If it is the login or in `orgs`, the account is confirmed and `<OWNER>` = this value. Otherwise STOP: "`<owner>` is not reachable from GitHub account `<username>`. Switch accounts, then re-run." | none (security: where the private repo is created) |
| `--repo=<name>` | Step 2 repo name (`github-setup --repo-name`) | a repo name matching `^[A-Za-z0-9_.-]{1,100}$`, not `.` or `..`; replaces the directory basename. With an explicit `--repo`, `repo_exists` is an error (STOP), not a retry with `-app` | directory basename (as today) |
| `--vercel-scope=<team>` | Step 5 Vercel team | matches `^[A-Za-z0-9_-]{1,64}$` and is a team id or slug from `vercel teams ls`; used as `<SCOPE>` even when there is only one team | none (only needed with more than one team) |
| `--claude-ci=skip\|push` | Step 2.6b "Claude CI" (asked only when the secret is not set yet) | `skip` = "Skip for now"; `push` = "Push my existing token", only if `CLAUDE_CODE_OAUTH_TOKEN` is set in the shell (otherwise it counts as not given; in headless mode that prints `MISSING_ARG CLAUDE_CODE_OAUTH_TOKEN`) | `skip` |

Steps with no argument. In headless mode each one prints the `MISSING_ARG` name shown and STOPS, because it needs a person at a browser:

- `gh` not authenticated (Step 1.5.3 device-flow login) → `MISSING_ARG github-auth`. Run `gh auth login -h github.com -s workflow,repo,read:org` first.
- `workflow` scope missing (Step 1.5.5) → `MISSING_ARG github-workflow-scope`. Run `gh auth refresh -h github.com -s workflow` first.
- "I'll do it in another terminal" (Step 2.6b) is interactive only.

`--force-overwrite-prod` is never passed by this command, with or without arguments (Step 6).

## Step 0: Check for Existing Deployment

Check if `docs/DEPLOYMENT-DEV.md` exists by reading it.

If it exists, parse out the Vercel URL from the file. Then display:

```
Your app has already been deployed to: <URL>

Deployment only needs to happen once. To update your site after code changes, just push:
  git push origin main

Vercel will automatically rebuild and redeploy.
```

**AskUserQuestion**: "Would you like to re-run the full deployment anyway?"
- Options:
  - "Yes, re-deploy" — Re-run the full deployment process
  - "No, I just need to push" — Cancel and push code changes instead
- Header: "Re-deploy?"

If "No": STOP here.
If "Yes": continue to Step 1.

## Step 1: Prerequisites

Run these checks. If ANY fail, display the error with fix instructions and STOP.

1. `node -v` — require 18+
2. `ls node_modules/.package-lock.json 2>/dev/null` — if missing, run `npm install`
3. `node scripts/deploy.mjs check-tools`

Parse the check-tools result:
- If `gh` is missing: STOP. Display: "GitHub CLI is required. Install it: `brew install gh` (macOS) or see https://cli.github.com"
- If `ghAuth` is false: STOP. Display: "GitHub CLI is not authenticated. Run `gh auth login` in your terminal, then re-run `/deploy-to-dev`."
- If `vercel` is in `missing`: STOP. Display: "Vercel CLI is required. Install it once, from OUTSIDE this repo (the repo's strict install-script setting blocks it here): `cd ~ && npm i -g vercel`, then `vercel login`, then re-run `/deploy-to-dev`."

4. **If Doppler mode is active** (`.doppler.yaml` exists in repo root):
   - Run `doppler me --json` to verify the developer is logged in. If not: STOP. Display: "Doppler login required. Run `doppler login`, then re-run `/deploy-to-dev`."
   - Run `doppler secrets --only-names` to confirm the pinned config has secrets. (`.doppler.yaml` already pins project + config from `/install` — do not pass `--project`/`--config`, which can target the template's package.json name instead of the install-created project.) If empty: STOP. Display: "Doppler dev config is empty. Run `/install` to seed it."
   - Skip the `.env.local` placeholder check below — values come from Doppler, not `.env.local`.

   **If legacy mode** (no `.doppler.yaml`): read `.env.local` and verify these keys exist and are not placeholders:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`
   - `NEXT_PUBLIC_CLERK_FRONTEND_API_URL`
   - `NEXT_PUBLIC_CONVEX_URL`
   - `NEXT_PUBLIC_SITE_NAME`
   - `CSRF_SECRET`
   - `SESSION_SECRET`
   - `SECURITY_LOG_KEY`

   If any are missing or contain `your_` or `<` or are empty: STOP. Display: "Required environment variables are missing. Run `/install` first."

Show checkmarks for all passed checks.

## Step 1.5: Confirm GitHub account, workflow scope, and target owner

The repo created in Step 2 must land where you intend (your personal account or
a specific org). Without an explicit owner, `gh repo create` defaults to the
authenticated user's account — which has historically caused org-targeted
deploys to land personally. This step locks in: the right account, the
`workflow` scope (required to push `.github/workflows/*`), and the target owner.

1. Run: `node scripts/deploy.mjs gh-context`

2. Parse JSON: `{ ghInstalled, ghAuthenticated, username, scopes, hasWorkflowScope, orgs }`.

3. **If `ghAuthenticated: false`:** **YOU (the assistant) run** the gh
   device-flow login via the Bash tool — do NOT hand it off as
   `! gh auth login ...` for the user to type. gh prints a one-time code and
   URL, the command waits while the user approves in their browser, and exits
   on its own once approval lands:

   ```bash
   gh auth login -h github.com -s workflow,repo,read:org
   ```

   After it exits successfully, re-run `node scripts/deploy.mjs gh-context`
   and continue Step 1.5 from step 4. If it fails or the user denies, STOP and
   explain.

4. **Confirm the username.** Display: "GitHub account: `<username>`".
   AskUserQuestion (Header: "GitHub account"):
   - "Yes, use `<username>`"
   - "Switch account"

   If "Switch account" → STOP. Display: "Switch via `! gh auth switch`
   (multi-account) or `! gh auth login` (add another), then re-run
   `/deploy-to-dev`."

5. **Confirm the `workflow` scope.**
   - If `hasWorkflowScope: true`: show checkmark, continue.
   - If `hasWorkflowScope: false`: AskUserQuestion (Header: "Add workflow scope?"):
     - "Yes, add it now"
     - "No, abort and I'll do it later"

     If "Yes": **YOU (the assistant) run** the gh device-flow command via the
     Bash tool — do NOT hand it off as `! gh auth refresh ...` for the user to
     type. gh will print a one-time code and a URL; the command then waits
     while the user approves in their browser, and exits on its own once
     approval lands:

     ```bash
     gh auth refresh -h github.com -s workflow
     ```

     The user sees the device code + URL in the output, opens
     https://github.com/login/device, enters the code, approves the added
     scope, and control returns to the script automatically.

     After the command exits successfully, re-run
     `node scripts/deploy.mjs gh-context` and confirm `hasWorkflowScope` is now
     true. If still false (e.g. user denied), STOP and explain.

     If "No": STOP. Display: "The `workflow` scope is required to push
     `.github/workflows/*`. Re-run `/deploy-to-dev` to add it."

6. **Pick the target owner.**
   - If `orgs` is empty: set `<OWNER>` = `<username>`. Show checkmark:
     "Target owner: `<username>` (personal — no orgs found on this account)".
   - If `orgs.length >= 1`: build AskUserQuestion options listing the **first
     org as the default/recommended choice**, plus a personal-account option,
     plus the next 1–2 orgs if present (max 4 options total):
     - "Use org: `<orgs[0]>` (recommended)"  ← keep first; this is the default
     - "Use personal account (`<username>`)"
     - "Use org: `<orgs[1]>`" (only if `orgs.length >= 2`)
     - "Use org: `<orgs[2]>`" (only if `orgs.length >= 3`)

     (Header: "Target owner"). Set `<OWNER>` based on the choice.

7. **Carry `<OWNER>` through.** Display:
   "Target owner locked: `<OWNER>`. The repo will be created as
   `<OWNER>/<repo-name>`."

## Step 2: GitHub Repository

Check the `needsRepo`, `isUpstreamTemplate`, `isTemplateMaintainer`, `originAccessUnknown` and `gitRemote` values from check-tools.

**If `originAccessUnknown: true`**: STOP. Display: "Couldn't check your access to the origin repository (GitHub lookup failed). Nothing was changed. Check `gh auth status` and your network, then re-run `/deploy-to-dev`." Do NOT run `github-setup` — it would rename origin.

**If `isTemplateMaintainer: true`** (origin is the template repo and this user can push to it — the template's own working copy, not a clone):
- Do NOT run `github-setup`. Treat origin as the existing repo: show checkmark "GitHub repo already configured (template repository)" and use origin's owner as `<OWNER>` for Step 2.5, whatever was picked in Step 1.5.
- Do not push yet — Step 4 pushes after Step 2.6.

**If `needsRepo: true`** (`isUpstreamTemplate: true` without push access, or no remote):
- Derive repo name from directory basename: `basename "$PWD"`
- Run: `node scripts/deploy.mjs github-setup --repo-name="<BASENAME>" --owner="<OWNER>" --no-push`
  (`--no-push`: Step 2.6 sets the repo's Actions secrets before Step 4's first push triggers CI.)
  (where `<OWNER>` is the value locked in Step 1.5 — always pass it, even for
  personal accounts; it makes the intent explicit and triggers the post-create
  verification inside the script.)
- Parse result:
  - If success: show repo URL with checkmark
  - If `error: "repo_exists"`: try with a suffix:
    `node scripts/deploy.mjs github-setup --repo-name="<BASENAME>-app" --owner="<OWNER>" --no-push`
  - If `error: "owner_mismatch"`: STOP. Display the `hint` field verbatim — it
    includes the exact `gh repo delete` or `gh repo transfer` commands to fix
    the misplaced repo. Do NOT proceed past this step until the remote points
    at `<OWNER>`.
  - If still fails: STOP with error

**If origin is already a non-template repo:**
- Show checkmark: "GitHub repo already configured"
- Do not push yet — Step 4 pushes after Step 2.6 sets the Actions secrets.

## Step 2.5: Verify the repo landed under `<OWNER>`

Defense in depth — re-confirm the remote AFTER `github-setup` (which already
checks internally). Catches the case where origin was changed between steps,
or where this step ran via the "origin already non-template" branch above.

1. Run: `git remote get-url origin`
2. Extract the owner segment from the URL (everything between `github.com[:/]`
   and the next `/`). Lowercase for comparison.
3. **If it matches `<OWNER>` (case-insensitive):** show checkmark:
   "Verified: origin is under `<OWNER>`."
4. **If it does NOT match:** STOP. Display:
   "Origin is `<actual-owner>/<repo>`, but Step 1.5 selected `<OWNER>`. This is
   the bug we're guarding against — do NOT proceed. Fix one of these ways,
   then re-run `/deploy-to-dev`:
   - Delete the misplaced repo: `gh repo delete <actual-owner>/<repo> --yes`
   - Transfer it: `gh repo transfer <actual-owner>/<repo> <OWNER>`
   - Or update the remote manually: `git remote set-url origin <correct-url>`"

## Step 2.6: GitHub Actions secrets (DOPPLER_TOKEN, CLAUDE_CODE_OAUTH_TOKEN)

The repo was just created, so it has no Actions secrets yet. Set them now, before the first push in Step 4, so the first CI run has them.

Set `<GH_REPO>` = the `<owner>/<repo>` verified in Step 2.5. Always pass `-R <GH_REPO>` to `gh` (template clones often keep an `upstream` remote). List what's already there once and reuse the result below:

```bash
gh secret list -R <GH_REPO> --json name -q '.[].name'
```

### 2.6a: DOPPLER_TOKEN (Doppler mode only — skip if `.doppler.yaml` does not exist)

CI builds fetch env from Doppler with this token. `/install` defers it on a fresh clone because the product repo doesn't exist yet.

- If `DOPPLER_TOKEN` is listed: show a checkmark ("DOPPLER_TOKEN already set") and continue.
- Otherwise run `node scripts/setup.mjs doppler-create-ci-token`. It creates a read-only `dev` service token and pushes it to `origin` (now the product repo). Show a checkmark on success. If it still returns `deferred: true` or fails, show the output, list "Run `node scripts/setup.mjs doppler-create-ci-token`" under Next Steps in Step 8, and continue. Never block the deploy on this.

### 2.6b: CLAUDE_CODE_OAUTH_TOKEN

The repo's `claude.yml` (`@claude` mentions) and `claude-code-review.yml` (PR review + security review) workflows need a `CLAUDE_CODE_OAUTH_TOKEN` repository secret. New repos never inherit secrets, so set it now, while the repo is fresh, so the user's first PR gets reviewed.

**Background (for your explanation to the user):** the user's normal Claude Code login, which lives in the OS keychain, is NOT usable here. It holds a short-lived access token plus a refresh token that Claude Code rotates, so copying it to GitHub would expire within hours and could knock out the local session. `claude setup-token` creates a separate long-lived token for automation that is billed to the same Claude subscription and can be revoked without affecting the user's login. One token can be reused across all of the user's repos, but each repo needs its own copy of the secret.

1. **Already set?** If `CLAUDE_CODE_OAUTH_TOKEN` is listed, show a checkmark ("Claude Code GitHub token already set") and go to Step 3 without asking anything.
2. **Token already in the shell?** Check without printing it: `test -n "$CLAUDE_CODE_OAUTH_TOKEN" && echo present || echo absent`.
3. **Ask.** Call AskUserQuestion. "Skip for now" is the default and goes first. Include "Push my existing token" only if step 2 printed `present`:
   ```json
   {
     "questions": [
       {
         "question": "Optional: your repo's @claude and Claude PR-review GitHub workflows need a CLAUDE_CODE_OAUTH_TOKEN secret (a long-lived token from `claude setup-token`, billed to your Claude subscription). Until it's set, those workflows are skipped; nothing else is affected. Setup steps are in DEPLOYMENT.md → GitHub Actions secrets. Set it up now?",
         "header": "Claude CI",
         "multiSelect": false,
         "options": [
           { "label": "Skip for now (Recommended)", "description": "Continue the deploy. Add the secret any time later; the steps are in DEPLOYMENT.md → GitHub Actions secrets." },
           { "label": "I'll do it in another terminal", "description": "I'll show the two commands to run in a separate terminal window, wait, then check the secret" },
           { "label": "Push my existing token", "description": "CLAUDE_CODE_OAUTH_TOKEN is already set in this shell; store it on this repo without displaying it" }
         ]
       }
     ]
   }
   ```
4. **Act on the answer.**
   - **Skip for now:** tell the user: "Skipped. The Claude review workflows will show as skipped until the secret is set. To add it later, follow DEPLOYMENT.md → GitHub Actions secrets." List it under Next Steps in Step 8 and continue.
   - **I'll do it in another terminal:** NEVER run `claude setup-token` yourself (it needs a real interactive terminal and hangs in the background) and NEVER suggest the `! claude setup-token` prefix (that would print the token into this session's transcript). Show these instructions, substituting `<GH_REPO>`:

     ```
     Open a NEW terminal window (outside Claude Code) and run:

       1. claude setup-token
          Approve the sign-in in your browser, then copy the token it prints
          (starts with sk-ant-oat). It isn't saved anywhere, so copy it now.

       2. gh secret set CLAUDE_CODE_OAUTH_TOKEN -R <GH_REPO>
          Paste the token when gh asks for the secret value (input is hidden).

     Also install the Claude GitHub App on the repo if you haven't:
       https://github.com/apps/claude

     Then come back here and tell me you're done. The token never needs to
     enter this chat.
     ```

     Then call AskUserQuestion (Header: "Claude CI") with "Done, check it" and "Skip for now". On "Done, check it", run step 5. If the secret isn't listed yet, say so and ask again with "Check again" / "Skip for now".
   - **Push my existing token:** `printf '%s' "$CLAUDE_CODE_OAUTH_TOKEN" | gh secret set CLAUDE_CODE_OAUTH_TOKEN -R <GH_REPO>`
5. **Verify.** Re-run the `gh secret list` above and confirm `CLAUDE_CODE_OAUTH_TOKEN` is listed, then show a checkmark. On failure, show the `gh` error and treat it like "Skip for now". Never block the deploy on this step.

## Step 3: Ensure vercel.json is correct for the active mode

The `vercel.json` MUST include `"framework": "nextjs"` — without this, `vercel project add` via CLI defaults the framework to "Other", which causes Edge Function errors with Clerk middleware.

**ALWAYS overwrite `vercel.json` with the block for the active mode below — even if the
existing file looks correct.** This is not a conditional step. Do NOT skip it because the
file already has `"framework": "nextjs"`, or because its `buildCommand` already mentions
`vercel-prebuild.mjs` and therefore looks "Doppler-aware".

Why this trap exists: older versions of the template's `vercel.json` carried
`node scripts/modules.mjs install --all --apply-edits` at the front of its `buildCommand`.
That command is wrong for a clone, which has its modules committed already — leaving it in
place makes the build re-install modules over files that are already there. Overwriting is
what removes it, and keeps the build command correct for the active mode.

**Doppler mode** (`.doppler.yaml` exists): write `vercel.json` with the prebuild chain so the build machine fetches secrets from Doppler before `next build` inlines `NEXT_PUBLIC_*`:
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "buildCommand": "node scripts/vercel-prebuild.mjs && npm run build"
}
```

**Legacy mode** (no `.doppler.yaml`): write `vercel.json` with framework only (uses default `npm run build`):
```json
{
  "framework": "nextjs"
}
```

After writing, re-read `vercel.json` and confirm its `buildCommand` matches the block above
exactly — in particular that it does NOT contain `modules.mjs install`. If it still does, the
write did not take effect; fix it before continuing, or the Vercel build will fail.

(A `vercel.json` containing `convex deploy` is left over from a previous production deploy;
the overwrite above replaces it, which is correct for a dev deploy.)

## Step 4: Commit and Push

Run `git status` to check for uncommitted changes.

If there are changes:
- Run: `git add -A && git commit -m "Prepare for Vercel deployment"`

Then always push (this is the first push for a repo created in Step 2, so it sets upstream):
- Run: `git push -u origin main`
- Show checkmark: "Code pushed to GitHub"

## Step 5: Vercel Link + Git Connect

Derive the Vercel project name from the GitHub repo name (NOT the directory name):
1. Parse the repo name from the origin remote URL: `git remote get-url origin` → extract the repo basename (e.g., `harperaa/test2` → `test2`)

2. Resolve the Vercel scope (team) and hold it as `<SCOPE>`. This is REQUIRED: when the
   account belongs to more than one team, Vercel never auto-selects one in a
   non-interactive run and every subsequent command fails with
   `Multiple teams found. Teams are never auto-selected when the CLI runs without an
   interactive terminal.`
   Run: `vercel teams ls`
   - Exactly one team → use its id as `<SCOPE>`.
   - More than one → ask the user which team to deploy into using AskUserQuestion,
     then use the id of their choice as `<SCOPE>`.

3. Run: `vercel project add "<REPO_NAME>" --scope="<SCOPE>" 2>&1 || true` (creates the project on Vercel with the correct name; ignore errors if it already exists)
4. Run: `vercel link --yes --project="<REPO_NAME>" --scope="<SCOPE>"`

If this fails (auth error):
- STOP. Display: "Vercel CLI is not authenticated. Run `vercel login` in your terminal, then re-run `/deploy-to-dev`."

Show checkmark: "Vercel project linked (<REPO_NAME>)"

5. Connect the GitHub repo for automatic deployments on push.
   ALWAYS pass the origin URL explicitly:
   Run: `vercel git connect "$(git remote get-url origin)" --yes --scope="<SCOPE>"`
   - This enables Vercel to auto-rebuild and redeploy when you `git push origin main`
   - Without this step, only manual CLI deploys (`vercel deploy`) would work
   - The explicit URL is REQUIRED, not cosmetic. Step 2 renames the template remote to
     `upstream` and adds the user's new repo as `origin`, so the repo has TWO remotes.
     A bare `vercel git connect --yes` can pick `upstream` and silently wire this
     project to the template repository — every push to the user's own repo would then
     deploy nothing, while the template's code deploys into their project.

   After connecting, VERIFY it bound the right repo before continuing:
   Run: `vercel project inspect "<REPO_NAME>" --scope="<SCOPE>"`
   - Confirm the connected repository matches the `origin` basename from step 1.
   - If it shows the template repo, run
     `vercel git disconnect --yes --scope="<SCOPE>"` and redo the connect above.

If this fails, show warning but continue (the initial CLI deploy in Step 7 will still work):
"Warning: Could not auto-connect GitHub repo. You can connect it manually in Vercel Dashboard → Settings → Git."

Show checkmark: "GitHub repo connected for auto-deploy"

## Step 6: Set Vercel Environment Variables

Run: `node scripts/deploy.mjs vercel-env-dev`

**In legacy mode**, this reads ALL values from `.env.local` and sets them on Vercel.

**In Doppler mode**, this auto-delegates to `vercel-env-doppler`: it issues a fresh `dev`-scoped Doppler service token and pushes `DOPPLER_TOKEN` to **all three** Vercel environment targets (development, preview, and production), all with the same dev-scoped token. This is intentional: the deploy step uses `vercel deploy --prod` to keep the project's primary alias URL stable, so the build runs against Vercel's `production` target — and that target needs the dev token for the prebuild fetch to succeed. `/deploy-to-prod` later overwrites the production target with a `prd`-scoped token. The command also generates `REVALIDATE_TOKEN` in Doppler if absent and runs `scripts/sync-convex-env.mjs --config dev`. App values (Clerk keys, NEXT_PUBLIC_*, etc.) are fetched at build time by `scripts/vercel-prebuild.mjs` and at runtime by `lib/secrets.ts` — they never sit in Vercel's env store.

Parse JSON output:
- Show each variable set with checkmark — expect three `DOPPLER_TOKEN` entries (one per Vercel target) across `varsSet` and `alreadySet`. On a re-run, targets that already have the token are listed in `alreadySet` and left unchanged (no new token is minted and none is revoked; use `/rotate` to replace credentials).
- If `mode: "doppler"`, confirm only `DOPPLER_TOKEN` (no app values) is in `varsSet`
- **If `error: "vercel_has_app_env"`**: STOP. Display the `message`, the `keys` list and the `hint` verbatim. This Vercel project still stores its own app variables (a legacy-mode deploy), and adding `DOPPLER_TOKEN` on top would mix two sources and can break sign-in on the live site. Nothing was changed. The fix is `/migrate-to-doppler`, which copies the Vercel values into Doppler and removes them from Vercel first. Do NOT remove variables or add the token by hand to get past this.
- **If `error: "vercel_env_unreadable"`**: STOP. Display the `message` and `hint`. Nothing was changed.
- **If `error: "prod_marker_unreadable"`**: STOP. Display the `message` and `hint`. The script could not check whether production was already promoted. Nothing was changed. Do NOT auto-pass `--force-overwrite-prod=true` to get past this.
- **If `error: "production_already_promoted"`**: STOP. Display the `message` and `hint` fields verbatim — `/deploy-to-prod` has been run for this Vercel project, and proceeding would replace the prd-scoped DOPPLER_TOKEN on the production target with a dev-scoped one (real users would start seeing a dev build). Recommend the user instead push a feature branch (preview deploys are dev-scoped automatically and don't conflict), or set up a separate Vercel project for ongoing dev work. Do NOT auto-pass `--force-overwrite-prod=true` — that's a manual operator decision.
- If any other failure, show the error

## Step 7: Deploy

Run: `node scripts/deploy.mjs vercel-deploy`

Parse JSON output:
- The result contains `url` (deployment-specific URL), `productionUrl` (short alias like `site.vercel.app`), and `dashboardUrl` (Vercel deployments dashboard)
- **Use `productionUrl` for display** if available, fall back to `url`
- Show the deployment URL and dashboard URL with checkmarks
- If deploy fails, show error

## Step 7.5: Post-quantum report (non-blocking)

Only if Step 7 succeeded. Get the Clerk Frontend API URL and Convex URL as described under "Gathering values" in Step 8, then run:

`node scripts/pq-check.mjs --site <PRODUCTION_URL or URL> --clerk <FRONTEND_URL> --convex <CONVEX_URL> --update-status`

It makes one TLS handshake per host (the site, Clerk, Convex and the template's vendors), prints the negotiated key exchange per link, and updates `docs/security/pq-status.json` (gitignored) with the change since the last run. Keep its output for the Display block. It never blocks the deploy:
- Exit 0: no `FAIL` row. Every link is hybrid (`PQ`), a vendor link that is still classical (`VEND`, listed with its status page; expected, see docs/security/POST-QUANTUM.md), or unknown (`??`). Exit 0 does not mean every link was confirmed: check for `??` rows.
- Exit 1: at least one `FAIL` row, a link we control that is classical. That is the site, or this Node runtime when its OpenSSL is older than 3.5 and cannot offer the hybrid (then every remote row is `??` too). Show each `FAIL` row's action line and continue.
- Exit 2: the check did not run: a bad argument, or `.env.local` or `docs/security/pq-status.json` could not be read or written. No report is printed and the tracker may not be updated. Say "post-quantum check could not run: <the error line>" and continue.
- `??` rows are unknown, not classical, and do not change the exit code. Either the handshake failed (timeout, DNS, refused; a brand-new deployment can take a minute to answer) or this Node is older than 24.19 and cannot name the hybrid group. The tracker keeps each link's last known status and lists it as inconclusive. Re-run later, on Node >= 24.19.

## Step 8: Write Summary

Run: `node scripts/deploy.mjs write-summary --deploy-type="dev" --vercel-url="<PRODUCTION_URL or URL>" --dashboard-url="<DASHBOARD_URL>" --repo-url="<REPO_URL>" --convex-prod-url="<CONVEX_URL>" --convex-site-url="<CONVEX_SITE_URL>" --frontend-api-url="<FRONTEND_URL>" --site-name="<NAME>" --admin-email="" --google-oauth="deferred" --webhook-url="" --completed-steps="GitHub repo created,<DOPPLER_TOKEN GitHub secret set — Doppler mode only, if 2.6a succeeded>,<Claude Code GitHub token set — only if Step 2.6b pushed or found it>,Vercel project linked,Vercel env vars set,Deployed to Vercel" --skipped-steps="<DOPPLER_TOKEN GitHub secret — Doppler mode only, if 2.6a failed or deferred>,<Claude Code GitHub token (CLAUDE_CODE_OAUTH_TOKEN) — if 2.6b was skipped or failed>,Clerk production (run /deploy-to-prod),Google OAuth (run /deploy-to-prod),Stripe billing (run /deploy-to-prod)"`

Use the Convex URL from .env.local (dev instance) for convex-prod-url, and derive the site URL by replacing `.convex.cloud` with `.convex.site`. For vercel-url, prefer `productionUrl` from the deploy result (the short alias). For dashboard-url, use the `dashboardUrl` from the deploy result.

**Gathering values for the summary args:**

- **Legacy mode** (`.env.local` is the source): `grep '^KEY=' .env.local | cut -d= -f2-` for each value you need.
- **Doppler mode** (`.doppler.yaml` exists): `.env.local` contains only `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` (Convex CLI writes those). Everything else (`NEXT_PUBLIC_CLERK_FRONTEND_API_URL`, `NEXT_PUBLIC_SITE_NAME`, etc.) lives in Doppler and must be fetched from there.

  Use this exact command shape — do **NOT** add `--no-interactive` (it is not a valid flag on `doppler secrets get` and the command will fail):

  ```
  doppler secrets get NEXT_PUBLIC_CLERK_FRONTEND_API_URL NEXT_PUBLIC_SITE_NAME --plain
  ```

  Project and config are already pinned by `.doppler.yaml`, so `--project`/`--config` are optional. Multiple keys can be passed in one call; values are returned line-by-line in the same order.

Display:

```
## Dev Deployment Complete!

Your app is live on Vercel using Clerk and Convex development instances.

- [x] GitHub repository created
- [x] (Doppler mode) DOPPLER_TOKEN GitHub secret set — omit if Step 2.6a failed
- [x] Claude Code GitHub token set (CLAUDE_CODE_OAUTH_TOKEN) — omit this line if Step 2.6b was skipped or failed
- [x] Vercel project linked
- [x] Environment variables set (<N> variables)
- [x] Deployed to Vercel

### Your URLs
- App: <PRODUCTION_URL> (the short .vercel.app alias, not the deployment-specific URL)
- Vercel Deployments: <DASHBOARD_URL>
- GitHub: <REPO_URL>

### Deployment Summary Saved
Full record saved to: **docs/DEPLOYMENT-DEV.md**

### What to Know
- Your app uses Clerk **development** keys — there will be a small Clerk dev badge
- Your app uses the Convex **dev** instance — same database as local development
- Authentication, webhooks, and all features work normally

### Post-quantum key exchange
<pq-check output from Step 7.5: one line per link, PQ / VEND / FAIL / ??; or "not run: <reason>">
Hybrid (X25519MLKEM768) where the platform supports it; vendor links marked VEND are still classical on the vendor's side. Details: docs/security/POST-QUANTUM.md

### Next Steps
(Only if Step 2.6b was skipped or failed) Enable @claude and Claude PR reviews: in a separate terminal run `claude setup-token`, then `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R <GH_REPO>` and paste the token. Full steps: DEPLOYMENT.md → GitHub Actions secrets.

When you're ready to go fully production (custom domain, remove dev badge, Stripe billing):
  /deploy-to-prod
```
