---
allowed-tools: Bash(node *setup.mjs*), Bash(node *modules.mjs*), Bash(npx convex*), Bash(npm install*), Bash(ls *), Bash(node -v*), Bash(basename *), Bash(git *), Bash(sed *), Bash(open *), Bash(xdg-open *), Bash(printenv SVCOS_HEADLESS), Bash(doppler me *), Read, Edit
argument-hint: [--headless] [--site-name=<name>] [--admin-email=<email>] [--secrets=doppler|env] [--modules=none|all|<csv>] [--convex-team=<slug>]
description: Automated installation and setup of Secure Vibe Coding OS
---

# /install - Automated Setup

You are the installation assistant for Secure Vibe Coding OS. You will collect all required input from the user, then run the setup script to automate as much as possible.

**CRITICAL: You MUST use AskUserQuestion in Phase 2 to ask the user every question listed below that was not answered by an argument (see "Arguments"). Do NOT skip questions. Do NOT assume default values (headless mode uses only the defaults listed in "Arguments"). Do NOT proceed to Phase 3 until every question has an answer. Every question MUST be asked using the AskUserQuestion tool and you MUST wait for the user's response before continuing.**

## Arguments

Raw arguments: `$ARGUMENTS`

Parse these before Phase 1. Each argument is `--name=value`; `--headless` is a bare switch. With no arguments and headless mode off, run every phase exactly as written below.

**Headless mode** is on when `--headless` is present or `printenv SVCOS_HEADLESS` prints `1`.

Rules for every question in this command:

1. **Argument given:** use it as the answer and do not ask. An invalid value is never used: see rule 6.
2. **Not given, headless off:** ask exactly as written below (only the questions that are still unanswered; if a batch has none left, skip the call).
3. **Not given, headless on:** use the "Headless default" from the table if there is one. Otherwise print `MISSING_ARG <name>` on its own line and STOP with failure: ask nothing, run nothing further. Security choices never have a headless default.
4. In headless mode, check the arguments that every run needs (`admin-email`, `secrets`) before Phase 1 and print one `MISSING_ARG` line for each that is missing, then STOP.
5. **Secret values are never arguments.** Never accept a key, secret or token on the command line, even if one is passed. To bring your own Clerk app, set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in the environment (or in Doppler `dev` of the project named after the site name, which `doppler-bootstrap` pins, with `--secrets=doppler`, or `.env.local` with `--secrets=env`) before running; `init` reads them from there. In headless mode the "Bring your own Clerk keys" questions are never asked.
6. **Validate every argument value before Phase 1, in any mode, and before rule 4.** The whole value must match the pattern, or be one of the listed values, in the "Values" column, as given (nothing trimmed or rewritten); a headless default taken from the directory basename must match it too. On a mismatch print `INVALID_ARG <name>` on its own line and STOP with failure: ask nothing, run nothing further. A value that passes still never goes into a shell command as bare text: write it in double quotes as one separate argument (`--site-name="<SITE_NAME>"`), never through `eval`, `sh -c`, `bash -c` or an unquoted expansion. The patterns admit no quote, `$`, backtick, `;`, `|`, `&`, `<`, `>`, `\` or newline, so a quoted value cannot leave its argument.

| Argument | Answers | Values | Headless default |
|---|---|---|---|
| `--site-name=<name>` | Phase 2 "Site name" | matches `^[A-Za-z0-9 _.-]{1,64}$` and contains at least one letter or digit (otherwise the Doppler/Convex project slug would be empty) | directory basename |
| `--admin-email=<email>` | Phase 2 "Admin email" | matches `^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+$` | none (security) |
| `--secrets=doppler\|env` | Phase 2 "Secrets mgmt" | `doppler` = Doppler (`<USE_DOPPLER>` true), `env` = legacy `.env.local` | none (security) |
| `--modules=none\|all\|<csv>` | Phase 2 "App shell" and the module picker | `none` = Minimal shell, `all` = All modules, or a comma list of `homepage-content`, `blog`, `dashboard-sample`, `pricing` (= "Let me pick modules" with those selected; the picker is not shown). Any other value is invalid | `none` |
| `--convex-team=<slug>` | Phase 4 "Convex team" | a Convex team slug matching `^[a-z0-9][a-z0-9-]{0,63}$`; when given, add `--team="<slug>"` to every `convex-setup` call in Phase 4 | none (only needed when `needsTeamSelection: true`) |

Questions with no argument. In headless mode each one prints the `MISSING_ARG` name shown and STOPS; the steps are interactive by nature:

- "Existing config" (Doppler chosen on a project with legacy config) → `MISSING_ARG existing-config`. Moving secrets needs a person; run `/migrate-to-doppler` first, or pass `--secrets=env`.
- "Edited files" (`customized_files`) → `MISSING_ARG edited-files`; "Remove modules" on a re-run → `MISSING_ARG remove-modules`.
- Doppler not logged in (in headless mode run `doppler me --json` before `doppler-bootstrap`; a failure means not logged in) → `MISSING_ARG doppler-login`. Run `doppler login` first.
- Convex `needsLogin: true` → `MISSING_ARG convex-login` (run `npx convex login` first); "Convex setup" retry after another error → `MISSING_ARG convex-setup` (show the error and hint first).

Phase 6 in headless mode: do not open the claim URL and do not ask "Claim app" or "Did you claim the app?"; take "I'll do it later" (the URL is saved in `docs/INSTALL.md`) and finish.

## Phase 1: Prerequisites

1. Check Node.js is installed: `node -v` (require 18+)
2. Check if `node_modules` exists: `ls node_modules/.package-lock.json 2>/dev/null`
   - If not: run `npm install`
3. Get the directory basename for a default site name: `basename "$PWD"`
4. Work out a suggested admin email, `<SUGGESTED_EMAIL>`, in this order:
   - the email in your own session context (the `userEmail` the harness provides for the signed-in user), if present
   - otherwise `git config user.email`
   - otherwise leave it empty

   This value is resolved at runtime on the user's own machine — never write a literal email address into this file or any other file in the repo.

## Phase 2: Collect Input (MANDATORY — DO NOT SKIP)

**STOP. You MUST call AskUserQuestion for each question below. Do NOT assume answers or use defaults without asking.**

After Phase 1 completes, call AskUserQuestion with ALL FOUR questions in a SINGLE batch using the exact parameters below. Replace `DIRNAME` with the basename value from Phase 1 and `SUGGESTED_EMAIL` with the value from Phase 1 step 4. Do NOT split this into multiple AskUserQuestion calls — the user should see all four questions on one screen (four is the tool's maximum):

```json
{
  "questions": [
    {
      "question": "What would you like to name your site?",
      "header": "Site name",
      "multiSelect": false,
      "options": [
        { "label": "DIRNAME (Recommended)", "description": "Use the current directory name" },
        { "label": "Secure Vibe Coding OS", "description": "Keep the default template name" }
      ]
    },
    {
      "question": "What email address will you use to sign in as the site admin? This controls access to the Security Monitoring dashboard and admin functions.",
      "header": "Admin email",
      "multiSelect": false,
      "options": [
        { "label": "SUGGESTED_EMAIL (Recommended)", "description": "Use this address — it's the one already configured on this machine. Pick 'Other' to type a different one." },
        { "label": "Use a different email", "description": "Select 'Other' below and type the admin email address you want" }
      ]
    },
    {
      "question": "Use Doppler for secrets management? (Recommended — single source of truth for all env vars; runtime fetch on Vercel; one-command incident rotation via /rotate)",
      "header": "Secrets mgmt",
      "multiSelect": false,
      "options": [
        { "label": "Yes — use Doppler (Recommended)", "description": "All env vars live in Doppler. Local dev, Vercel, Convex, and CI all fetch from there. Only DOPPLER_TOKEN ends up in Vercel env." },
        { "label": "No — use legacy .env.local", "description": "Values live in .env.local locally and Vercel env vars in production. Skip Doppler bootstrap entirely." }
      ]
    },
    {
      "question": "How much of the application do you want installed now? (The full secure backend is always installed either way. Content modules — homepage content, blog, dashboard sample, pricing — can be added or removed anytime with /add-module.)",
      "header": "App shell",
      "multiSelect": false,
      "options": [
        { "label": "Minimal shell (Recommended)", "description": "Login homepage + blank dashboard, no content modules. Add any of them later with /add-module." },
        { "label": "All modules", "description": "Install every content module now: homepage content, blog, dashboard sample, and pricing." },
        { "label": "Let me pick modules", "description": "Choose which content modules to install now (homepage content, blog, dashboard sample, pricing)." }
      ]
    }
  ]
}
```

Admin email notes:

- If `<SUGGESTED_EMAIL>` is empty (no session email and no git email), drop that first option entirely and use a single option: `{ "label": "I'll enter my email", "description": "Select 'Other' below and type your admin email address" }`.
- The suggested address is only ever a suggestion — the user can override it with "Other" on the same screen.
- Admin email is required. If the user ends up without an address, OR supplies something that isn't a valid email (must contain `@` and a `.`), re-ask the same AskUserQuestion until a valid address is supplied. Do NOT proceed to Phase 3 with a placeholder email.

Clerk is always provisioned automatically — an "accountless" Clerk app is created for the user, so there is no question about existing Clerk keys. If the user has *already told you* they want to use their own existing Clerk application, ask for the Publishable Key and Secret Key using the block in "Bring your own Clerk keys" below and pass them to Phase 3; otherwise skip that section.

Persist the secrets-management choice as `<USE_DOPPLER>` (`true` if Doppler, `false` if legacy).

### Module selection (depends on the "App shell" answer)

Branch on the answer to the "App shell" question above:

- **"Minimal shell" (the default)** — do NOT ask anything further: set `<MODULES>` = empty and `<SKIPPED_MODULES>` = `homepage-content,blog,dashboard-sample,pricing`, and skip the follow-up question entirely.
- **"All modules"** — do NOT ask anything further: set `<MODULES>` = `homepage-content,blog,dashboard-sample,pricing` and `<SKIPPED_MODULES>` = empty, and skip the follow-up question entirely.
- **"Let me pick modules"** — call AskUserQuestion with the module picker below.

Module picker (only for "Let me pick modules"):

```json
{
  "questions": [
    {
      "question": "Which content modules should be installed? (All can be added later with /add-module — the secure backend is identical either way.)",
      "header": "Modules",
      "multiSelect": true,
      "options": [
        { "label": "Homepage content (Recommended)", "description": "Full marketing landing page: hero, security promo, features, testimonials, FAQs, CTA, footer" },
        { "label": "Blog", "description": "MDX blog with categories, tags, search, RSS feed, and 3 sample posts" },
        { "label": "Dashboard sample", "description": "Demo dashboard: KPI cards, interactive chart, data table" },
        { "label": "Pricing", "description": "Clerk Billing pricing section + payment-gated dashboard page" }
      ]
    }
  ]
}
```

Persist the modules choice as `<MODULES>` — the selected module names mapped to: `homepage-content`, `blog`, `dashboard-sample`, `pricing` (possibly empty if the user deselects everything). Persist the unselected names as `<SKIPPED_MODULES>`. Carry both through every phase below.

### Existing configuration check (only if the user chose Doppler)

Choosing Doppler on a project that is ALREADY set up the legacy way (app values in `.env.local` and/or stored on the Vercel project) must not start a fresh Doppler setup next to it. That leaves two sources of truth: the next `/deploy-to-dev` would refuse to run (`vercel_has_app_env`), and before that guard existed it broke sign-in on the live site. Such a project is moved over with the `/migrate-to-doppler` pattern instead.

Run the read-only inventory (it works before Doppler is bootstrapped and changes nothing):

```bash
node scripts/setup.mjs migrate-to-doppler --phase=inventory
```

Read `legacy` from the JSON output:

- **`legacy.hasLegacyConfig: false`** — nothing to migrate (fresh clone, or already on Doppler). Continue with the normal flow below. If `legacy.vercelChecked` is false, mention once that the Vercel project could not be checked (CLI missing or project not linked); `/deploy-to-dev` checks again before it touches Vercel.
- **`legacy.hasLegacyConfig: true`** — show the key NAMES only (never values) from `legacy.envLocalAppKeys` and `legacy.vercelAppKeys`, then call AskUserQuestion:
  - Question: "This project already has its own configuration (<N> app values in .env.local, <M> on the Vercel project). To use Doppler, those values need to be moved into Doppler rather than replaced. How do you want to proceed?"
  - Header: "Existing config"
  - Options:
    - "Migrate it into Doppler (Recommended)" — "Copy the existing values into Doppler (Vercel Production → prd, everything else → dev), then, after a separate confirmation, remove them from .env.local and Vercel. Your current Clerk app, database and users are kept."
    - "Stay on legacy .env.local" — "Leave everything where it is and continue the install without Doppler."
    - "Cancel" — "Stop the install without changing anything."

  Then:
  - **Migrate:** if the inventory's `conflicts` array is non-empty, the existing sources disagree with each other (more than one Clerk app or Convex deployment): show the conflicting key names and STOP the Doppler path — tell the user to run `/migrate-to-doppler` once the sources agree, and offer to continue the install on legacy `.env.local` instead. Otherwise apply the module selection below, then follow `.claude/commands/migrate-to-doppler.md` from Phase 0 through Phase 7 exactly as written (it runs `doppler-bootstrap` itself — pass `--project-name="<SITE_NAME>"` — and it has its own confirmation and HARD STOP before any cleanup; honour both). When it finishes, SKIP the "Doppler bootstrap" section below and continue at Phase 3. `init` then finds the migrated Clerk keys and secrets in Doppler `dev` and reuses them (`reusedClerk: true`), so nothing is regenerated.
  - **Stay on legacy:** set `<USE_DOPPLER>` = `false` and continue; skip every Doppler-only step.
  - **Cancel:** STOP.

### Apply the module selection (always — including "Minimal shell")

The repository itself ships with every module installed (its `main` branch is the reference website). The user's choice above is what THEIR site gets, regardless of what the repo has installed: `set` rebuilds the site for the selection from the minimal base, adding the chosen modules and removing the others.

Before Phase 3, look at the plan first (changes nothing):

```bash
node scripts/modules.mjs set <MODULES as space-separated names> --dry-run --json
```

For "Minimal shell" (`<MODULES>` empty) use `set --minimal` in place of the names. Read the JSON:

- **`changes` is empty** — the site already matches the selection. Show a checkmark and continue.
- **`error: "customized_files"`** — the files in `customized` were edited by hand and would be overwritten or removed. Show the list and call AskUserQuestion (Header: "Edited files"): "Keep my current modules (Recommended)" — set `<MODULES>` to the `current` list, recompute `<SKIPPED_MODULES>`, and continue without changing anything; or "Replace them anyway" — add `--force` to the command below.
- **`toRemove` is non-empty AND `docs/INSTALL.md` already exists** (this project was installed before, so this is a re-run) — confirm before removing: AskUserQuestion (Header: "Remove modules") "This will remove <toRemove> from your site. Continue?" with "Keep my current modules (Recommended)" / "Yes, remove them". On "Keep my current modules": set `<MODULES>` to the `current` list, recompute `<SKIPPED_MODULES>`, and continue without running the apply command below. On a first install (no `docs/INSTALL.md`) do NOT ask: choosing a smaller selection is the instruction to remove the rest.

Then, unless the user chose "Keep my current modules" above, apply it (same command without `--dry-run`, plus `--force` only if the user chose to replace edited files):

```bash
node scripts/modules.mjs set <MODULES as space-separated names>     # or: set --minimal
```

Show one checkmark line per module added or removed. Exit code 2 means nothing was changed (edited files); any other failure: show the output and STOP.

### Doppler bootstrap (only if `<USE_DOPPLER>` is true)

Before Phase 3, run the Doppler bootstrap. It auto-installs the Doppler CLI, drives `doppler login`, creates the project (named after the user's `<SITE_NAME>` from Phase 2, slugified) with `dev` and `prd` configs, and pins the repo to `dev` via `.doppler.yaml`.

**Always pass `--project-name="<SITE_NAME>"`** — without it the script falls back to the template's package.json name (`secure-vibe-coding-os`), creating the Doppler project under the wrong name:

```bash
node scripts/setup.mjs doppler-bootstrap --project-name="<SITE_NAME>"
```

If this exits non-zero, show the error and STOP. The error message is structured to tell the user exactly what to do. Common causes:
- macOS: helper tries `brew install dopplerhq/cli/doppler` first; on brew failure (often outdated Xcode CLT) or if brew is missing, it auto-falls back to Doppler's official `curl | sudo sh` installer — which will prompt for sudo. If that prompt was cancelled, re-run; if sudo is unavailable on this machine, point the user at https://docs.doppler.com/docs/install-cli for manual options.
- No internet → retry
- OAuth flow cancelled → re-run
- Windows: the helper auto-tries `winget install Doppler.doppler` (currently fails because Doppler isn't in the winget repo yet) and then `scoop install doppler` (works if scoop is already installed). If neither succeeds, the error message gives the user three options: install scoop, use WSL, or download a release binary. Just pass the error through verbatim — it's already actionable.

### Bring your own Clerk keys (only if the user volunteered that they have an existing Clerk app)

Not asked by default. Call AskUserQuestion with these two questions only in that case:

```json
{
  "questions": [
    {
      "question": "Enter your Clerk Publishable Key (starts with pk_test_ or pk_live_)",
      "header": "Clerk PK",
      "multiSelect": false,
      "options": [
        { "label": "Enter below", "description": "Paste your Publishable Key" }
      ]
    },
    {
      "question": "Enter your Clerk Secret Key (starts with sk_test_ or sk_live_)",
      "header": "Clerk SK",
      "multiSelect": false,
      "options": [
        { "label": "Enter below", "description": "Paste your Secret Key" }
      ]
    }
  ]
}
```

## Phase 3: Run Init Script

Build and run the init command with all collected values:

```bash
node scripts/setup.mjs init --site-name="<SITE_NAME>" --admin-email="<ADMIN_EMAIL>"
```

Never pass `--clerk-pk`/`--clerk-sk`: secret values do not go on the command line. In the normal case the script creates an accountless Clerk app. If the user brought their own keys in the optional section above, store them BEFORE running `init`; `init` reads Clerk keys from the `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` env vars, else reuses the keys already in Doppler `dev` / `.env.local`:
- Doppler mode (`<USE_DOPPLER>` is true): pipe them to Doppler on stdin (single bash call each; `printf` is a shell builtin, so the value is never a process argument):
  ```bash
  printf '%s' '<PK>' | doppler secrets set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY --config dev
  printf '%s' '<SK>' | doppler secrets set CLERK_SECRET_KEY --config dev
  ```
- Legacy mode: if `.env.local` does not exist, create it with `cp .env.example .env.local`. Then use Edit to replace the `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=` and `CLERK_SECRET_KEY=` lines with `<PK>` and `<SK>`.

The output then reports `reusedClerk: true` for these keys; handle it as described in the next paragraph (with the user's own keys there is normally no `claimUrl`). Never echo the keys back in chat.

Re-running is safe: `init` reuses the Clerk application and the CSRF, session and security-log secrets that are already configured (Doppler `dev` or `.env.local`) and only creates what is missing. If the output has `reusedClerk: true`, no new Clerk app was created: in Phase 6 replace "Clerk application created (accountless)" with "Existing Clerk application reused" in the completed steps. Reusing the keys does not mean the app was claimed — if the output also has a `claimUrl` (carried over from the previous `docs/INSTALL.md`), pass it with `--accountless="true"` and run the claim section and Step 3 as usual, so the link is kept until the user confirms they claimed it. Only if `claimUrl` is null: pass `--accountless="false"`, omit `--claim-url`, and skip the claim section and Step 3.

Parse the JSON output and display results to the user:
- Show each completed step with a checkmark
- Do NOT display the claim URL yet — it will be shown in the final summary (Phase 6)
- Show the list of environment variables that were set

## Phase 4: Convex Setup

Run the automated Convex setup:

```bash
node scripts/setup.mjs convex-setup --project-name="<SITE_NAME>"
```

Parse the JSON output and handle each case:

### Case: `needsLogin: true`

The user is not logged in to Convex. Tell them:

```
Convex requires authentication. I'll start the login process — a URL will appear below.
Please open it in your browser to log in (or create an account).
```

Then run the login command with poll mode (this prints a URL and waits for browser auth):

```bash
npx convex login --login-flow poll --no-open --device-name "claude-setup" 2>&1
```

**Important:** Set a 5-minute timeout (300000ms) on this command — it blocks until the user completes browser login.

After login completes successfully, re-run the convex-setup command:

```bash
node scripts/setup.mjs convex-setup --project-name="<SITE_NAME>"
```

If login fails or times out, use AskUserQuestion:
- Question: "Convex login didn't complete. Would you like to try again, or log in manually?"
- Options: "Try again", "I'll run `npx convex login` in my terminal"
- Header: "Convex login"

If they choose manual: ask them to run `npx convex login` in their terminal, then use AskUserQuestion to confirm completion before re-running convex-setup.

### Case: `needsTeamSelection: true`

Multiple Convex teams were found. The response includes a `teams` array with `{ name, slug }` objects.

Use AskUserQuestion:
- Question: "Which Convex team should this project be created under?"
- Options: One option per team, using the team name as label and slug as description
- Header: "Convex team"

Then re-run with the selected team:

```bash
node scripts/setup.mjs convex-setup --project-name="<SITE_NAME>" --team="<SELECTED_SLUG>"
```

### Case: `success: true`

Convex is set up. Show the completed steps with checkmarks and continue to Phase 5.

### Case: Other errors

Display the error and hint. Use AskUserQuestion:
- Question: "Convex setup ran into an issue. Would you like to retry or set it up manually?"
- Options: "Retry", "I'll run `npx convex dev --once` in my terminal"
- Header: "Convex setup"

If manual: wait for user confirmation, then read `.env.local` to verify `NEXT_PUBLIC_CONVEX_URL` is set.

## Phase 5: Run Configure Script

Now that Convex is set up, run the configure step. Do NOT pass the Clerk secret key on the command line and do NOT echo it — the script resolves it itself (from the `CLERK_SECRET_KEY` env var, the Doppler `dev` config, or `.env.local`, in that order).

```bash
node scripts/setup.mjs configure --admin-email="<ADMIN_EMAIL>"
```

Parse the JSON output:
- Show each completed step with a checkmark
- Show which Convex env vars were set
- If `manualSteps` array is non-empty, display those as fallback instructions

### Doppler post-init (only if `<USE_DOPPLER>` is true)

After configure succeeds, sync Convex's outputs (`CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`) from `.env.local` to Doppler `dev`, then create the CI service token and push it to GitHub.

```bash
node scripts/setup.mjs doppler-sync-env-local
node scripts/setup.mjs doppler-create-ci-token
```

If `doppler-create-ci-token` returns `deferred: true`, that is expected on a fresh clone: `origin` still points at the template, so there is no product repo to hold the secret yet. Show "DOPPLER_TOKEN GitHub secret: deferred — /deploy-to-dev sets it once your GitHub repo exists" and continue (no token was created). If it fails because `gh` is not authenticated, prompt the user: "Run `gh auth login` then re-run `node scripts/setup.mjs doppler-create-ci-token` manually." Show a checkmark for each step that succeeded.

## Phase 6: Write Summary + Completion

**Step 1:** Write the installation summary to `docs/INSTALL.md`.

Build the `write-install-summary` arguments from data collected during the installation:

- `--claim-url` from Phase 3 init result (if accountless app was created)
- `--accountless` = "true" if an accountless app was created, "false" if user provided keys
- `--completed-steps` = comma-separated list of steps that succeeded. Adjust for the chosen mode:
  - **Doppler mode** (`<USE_DOPPLER>` is true): "Dependencies installed,Doppler CLI installed and authenticated,Doppler project created with dev/prd configs,Repo pinned to dev (.doppler.yaml written),CSRF\\, Session and Security Log secrets pushed to Doppler dev,Clerk application created (accountless),JWT template for Convex created,Frontend API URL pushed to Doppler dev,Convex project set up and functions deployed,Webhook endpoint created via Svix,Convex environment variables set (CLERK_WEBHOOK_SECRET\\, ADMIN_EMAIL\\, NEXT_PUBLIC_CLERK_FRONTEND_API_URL\\, SECURITY_LOG_KEY),Convex deployment IDs synced to Doppler dev,CI service token created and pushed to GitHub Actions" — drop that last item if `doppler-create-ci-token` returned `deferred: true`
  - **Legacy mode**: "Dependencies installed,.env.local created and configured,CSRF\\, Session and Security Log secrets generated,Clerk application created (accountless),JWT template for Convex created,Frontend API URL configured,Convex project set up and functions deployed,Webhook endpoint created via Svix,Convex environment variables set (CLERK_WEBHOOK_SECRET\\, ADMIN_EMAIL\\, NEXT_PUBLIC_CLERK_FRONTEND_API_URL\\, SECURITY_LOG_KEY)"
- `--manual-steps` = comma-separated list of anything that failed and needs manual completion (from `manualSteps` arrays in configure output)
- `--modules-installed` = comma-separated `<MODULES>` (empty string if none were selected)
- `--modules-skipped` = comma-separated `<SKIPPED_MODULES>` (empty string if all were selected)

Run: `node scripts/setup.mjs write-install-summary --claim-url="<URL>" --accountless="<BOOL>" --completed-steps="<STEPS>" --manual-steps="<STEPS>" --modules-installed="<MODULES>" --modules-skipped="<SKIPPED_MODULES>"`

**Step 2:** Display the final summary, adjusting based on the mode and what actually succeeded. The on-screen summary and the saved INSTALL.md should contain the same information.

**In Doppler mode**, also call out that no secrets were written to `.env.local`. Convex CLI may have created `.env.local` with its deployment IDs (CONVEX_DEPLOYMENT, NEXT_PUBLIC_CONVEX_URL) — those are non-sensitive routing values and are also synced to Doppler `dev` so Doppler remains the source of truth.

```
## Installation Complete!

### Automated Steps
- Dependencies installed
- (Doppler mode) Doppler CLI installed, project created, repo pinned to dev
- (Doppler mode) Secrets pushed to Doppler dev — .env.local was NOT written
- (Legacy mode) .env.local created and configured
- CSRF and Session secrets generated
- Clerk application created (accountless)
- JWT template for Convex created
- Frontend API URL configured
- Convex project set up and functions deployed
- Webhook endpoint created via Svix
- Convex environment variables set (CLERK_WEBHOOK_SECRET, ADMIN_EMAIL, NEXT_PUBLIC_CLERK_FRONTEND_API_URL, SECURITY_LOG_KEY)
- (Doppler mode) Convex deployment IDs synced to Doppler dev
- (Doppler mode) CI service token created and pushed to GitHub as DOPPLER_TOKEN — or, if deferred, "DOPPLER_TOKEN GitHub secret will be set by /deploy-to-dev"

### Claim Your Clerk App (if accountless)

Your Clerk application was created WITHOUT a Clerk account (Clerk has no API to
create apps inside your account, so the installer used Clerk's "accountless app"
flow). The app is fully configured and already working — claiming simply
transfers ownership of it into your Clerk account so you can manage it from the
Clerk dashboard.

Visit: <CLAIM_URL>

⚠️  **ONLY click the "Claim" button** (sign in / create your Clerk account when
prompted). The claim page then shows a setup checklist — API keys, env vars,
middleware, JWT template, webhooks. **SKIP ALL OF THOSE STEPS — the installer
already did every one of them.** Re-doing them can overwrite your working
configuration. Just claim, then refresh the page to see your app in the
dashboard.

### Installation Summary Saved
A full record of this installation has been saved to: **docs/INSTALL.md**

### Content Modules
- [x] <each installed module name>
- [ ] <each skipped module name> — install anytime with `/add-module <name>`

(If no modules were installed, note: "Minimal site installed — login homepage + blank dashboard. Add content anytime with /add-module.")

### Optional Steps (can be done later)
These are only needed when you're ready to enable paid subscriptions:
1. **Enable Billing** in Clerk Dashboard:
   - Go to Clerk Dashboard > Billing > Settings > Enable Billing
2. **Create a Subscription Plan**:
   - Clerk Dashboard > Billing > Plans > Create Plan
   - Name it, set monthly price, save
   - If the pricing module is installed, list the plan's slug in `app/dashboard/payment-gated/page.tsx`; subscribers to an unlisted plan see the upgrade card

Claude review workflows on pull requests need the `CLAUDE_CODE_OAUTH_TOKEN` repository secret (or an organization secret that provides it); until it is set they are skipped. See the GitHub Actions secrets section of DEPLOYMENT.md.

### Post-quantum key exchange
Your site uses hybrid post-quantum key exchange (X25519MLKEM768) where the platform supports it: Vercel's edge and Node 24 (pinned by `engines` and `.nvmrc`) offer it by default. `/deploy-to-dev` and `/deploy-to-prod` measure each link after deploying (`node scripts/pq-check.mjs`); some vendor links are still classical. Run the check on Node 24.19 or later: older 24.x offers the hybrid but cannot name it, so those links show as `??` (unknown). See docs/security/POST-QUANTUM.md.

For your own machine: GitHub over HTTPS is classical, so use SSH remotes for GitHub once an SSH key is set up there, and opt in to hybrid SSH key exchange with a `Host github.com` block in `~/.ssh/config` (we never edit your SSH config). See "Post-quantum SSH for GitHub" in README.md.

### Start Development

If `<USE_DOPPLER>` is true, instruct:
```
Terminal 1: npm run convex:doppler
Terminal 2: npm run dev:doppler
```

Otherwise:
```
Terminal 1: npm run convex
Terminal 2: npm run dev
```

The URL to access your app will be shown in Terminal 2 output.
```

**Step 3 (only if an accountless app was created):** Walk the user through claiming, right now.

Use AskUserQuestion:
- Question: "Open the Clerk claim URL in your browser now? Remember: ONLY click the Claim button — every setup step listed on that page is already done."
- Header: "Claim app"
- Options:
  - "Yes, open it now (Recommended)" — open the claim URL in the default browser: `open "<CLAIM_URL>"` on macOS, `xdg-open "<CLAIM_URL>"` on Linux, `start "" "<CLAIM_URL>"` on Windows.
  - "I'll do it later" — remind them the URL is saved in `docs/INSTALL.md`, and that the app works fine unclaimed; claiming just attaches it to their Clerk account so they can manage it in the dashboard.

If they chose to open it, after opening repeat the one-line warning:

```
In the browser: click **Claim** and sign in/create your Clerk account — that's it.
SKIP the setup checklist shown on that page (API keys, env vars, middleware, JWT
template, webhook): the installer already completed all of those, and re-doing
them can overwrite your working configuration.
```

Then use AskUserQuestion to confirm: "Did you claim the app?" with options "Claimed it" / "I'll finish later". Either answer is fine — do not block on it. If "Claimed it", congratulate and point out the app now appears in their Clerk dashboard.
