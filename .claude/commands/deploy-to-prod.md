---
allowed-tools: AskUserQuestion, Bash(node *deploy.mjs*), Bash(node scripts/setup.mjs doppler-create-ci-token*), Bash(vercel *), Bash(npm install*), Bash(git *), Bash(gh *), Bash(ls *), Bash(node -v*), Bash(which *), Bash(test -n *), Bash(printf *), Read, Edit, Write
description: Full production deployment (Clerk prod + Convex prod + Vercel + Google OAuth + optional Stripe)
---

# /deploy-to-prod - Full Production Deployment

You are the production deployment assistant for Secure Vibe Coding OS. You will guide the user through a full production deployment with Clerk production keys, Convex production deployment, Google OAuth, and (optionally) Stripe billing. **Stripe is skipped by default** — the user is asked up front and the default is to defer it; instructions for enabling Stripe later are written into `docs/DEPLOYMENT-PROD.md` automatically.

**Important context:** The user has already run `/install` and has a working local development setup. They may or may not have run `/deploy-to-dev` first.

## Doppler-Mode Note (Read First)

If `.doppler.yaml` exists in the repo root, this deployment runs in **Doppler mode**. Secrets are sourced from the Doppler `prd` config rather than from `.env.local` and `vercel env`. The architectural differences:

- The operator must populate the Doppler `prd` config **before** the corresponding phase runs. As you collect each production credential (Clerk prod keys in Phase 3, Stripe in Phase 5 **only when `<SKIP_STRIPE>` is false**, Convex deploy key in Phase 6, etc.), push it immediately to Doppler:
  ```
  printf '%s' "$SK" | doppler secrets set CLERK_SECRET_KEY --config prd
  ```
- Phase 9 (Convex prod env): `sync-convex-env.mjs --config prd` is the source-of-truth path; the legacy `convex-prod-env` subcommand still works but the script supersedes it.
- Phase 10 (Vercel env): `node scripts/deploy.mjs vercel-env` automatically delegates to `vercel-env-doppler`. Only `DOPPLER_TOKEN` and `REVALIDATE_TOKEN` end up in Vercel — production app values live exclusively in Doppler.
- `vercel.json` must use the prebuild chain so Vercel's build machine fetches secrets from Doppler before `next build` inlines `NEXT_PUBLIC_*`. The repo's checked-in `vercel.json` does NOT satisfy this for production — it omits `convex deploy` and prepends the template-only `modules.mjs install --all`. Phase 10 Step 1 overwrites it; do not treat the checked-in file as already correct.
- After deployment, run `/rotate` if any compromise is suspected — it revokes the Vercel-side `DOPPLER_TOKEN` in seconds.

The legacy mode (`.env.local` → `vercel env add` → secrets stored in Vercel) is preserved as the default when `.doppler.yaml` is absent.

## Secret values never go on the command line

`scripts/deploy.mjs` reads `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CONVEX_DEPLOY_KEY` and `CLERK_WEBHOOK_SECRET` without flags: from the environment, then Doppler `prd` (Doppler mode), then `.env.local` (legacy mode). Production subcommands skip any value that is not a production key (`sk_live_`, `pk_live_`, `prod:`), so the dev keys in `.env.local` are never used here. Do NOT pass `--clerk-pk`, `--clerk-sk`, `--deploy-key` or `--webhook-secret`. Store each secret as soon as it is collected:

- **Doppler mode:** pipe it to Doppler on stdin, e.g. `printf '%s' '<SK>' | doppler secrets set CLERK_SECRET_KEY --config prd` (single bash call; `printf` is a shell builtin, so the value is never a process argument). Never use the `KEY=value` form for a secret.
- **Legacy mode:** store it in the scratch file `.env.deploy-prod` in the repo root (gitignored by `.env*`). Create it with the Write tool, one `KEY='value'` line per secret with the value in single quotes (deploy keys contain `|`, which the shell would otherwise read as a pipe), then run `chmod 600 .env.deploy-prod`. Add later secrets with Edit. Phase 12 deletes the file; delete it too (`rm -f .env.deploy-prod`) if the deployment stops early.

`<PROD_ENV>` below is the prefix that loads those values for a command:
- Doppler mode: empty (the script reads Doppler `prd` itself)
- Legacy mode: `set -a && . ./.env.deploy-prod && set +a && ` (shell builtins: values are exported to the script's environment, never put in an argument list)

Never echo a secret back in chat; refer to it as "the key you provided".

**Prerequisites the user must have BEFORE running this command:**
- A custom domain they own (e.g., `myapp.com`) — Clerk production requires this, `*.vercel.app` is not accepted
- A Stripe account — **optional**, only if the user chooses "Set up Stripe now" in the upfront question. The default is to skip Stripe and enable it later (instructions are written into `docs/DEPLOYMENT-PROD.md`).
- Google OAuth credentials (optional — for Google social login)

## Phase 1: Verify Prerequisites

1. Check Node.js version: `node -v` (require 18+)
2. Check if `node_modules` exists: `ls node_modules/.package-lock.json 2>/dev/null`
   - If not: run `npm install`
3. Run `node scripts/deploy.mjs check-tools`
4. Parse the JSON result and display tool status with checkmarks
   - If `vercel` is in `missing`: STOP. Display: "Vercel CLI is required. Install it once, from OUTSIDE this repo (the repo's strict install-script setting blocks it here): `cd ~ && npm i -g vercel`, then `vercel login`, then re-run `/deploy-to-prod`."

5. Read `.env.local` and verify it has been configured by `/install`:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`
   - `NEXT_PUBLIC_CONVEX_URL`
   - `NEXT_PUBLIC_SITE_NAME`
   If any are missing: STOP. Display: "Run `/install` first to set up the app."

**AskUserQuestion** (ask BOTH questions in a single batch — the user should see them together):

```json
{
  "questions": [
    {
      "question": "Stripe billing — set it up now, or skip and enable later?",
      "header": "Stripe billing",
      "multiSelect": false,
      "options": [
        { "label": "Skip Stripe for now (Recommended)", "description": "Deploy to production without billing. Instructions for connecting Stripe + Clerk Billing later will be written into docs/DEPLOYMENT-PROD.md." },
        { "label": "Set up Stripe now", "description": "I have a Stripe account ready and want to connect it to Clerk during this deploy." }
      ]
    },
    {
      "question": "Confirm you have the required prerequisites ready:",
      "header": "Prerequisites",
      "multiSelect": false,
      "options": [
        { "label": "Yes, I'm ready to proceed", "description": "I have a custom domain. (If I chose 'Set up Stripe now' above, I also have a Stripe account ready.)" },
        { "label": "I'm missing something", "description": "Show me what I need." }
      ]
    }
  ]
}
```

**Persist the Stripe answer as `<SKIP_STRIPE>` (`true` if "Skip Stripe for now", `false` if "Set up Stripe now"). Carry it through every phase below.** Default behavior throughout: `SKIP_STRIPE=true`.

**If the prerequisites answer was "I'm missing something":**

Display (omit item #2 entirely if `<SKIP_STRIPE>` is true):
```
Production deployment requires these things prepared in advance:

1. **Custom Domain** (required by Clerk)
   - Register at Namecheap, Cloudflare, Google Domains, etc.
   - You'll enter this when creating the Clerk production instance
   - *.vercel.app domains are NOT accepted by Clerk

2. **Stripe Account** (required only if you chose "Set up Stripe now")
   - Sign up at https://dashboard.stripe.com/register
   - Complete identity verification
   - You'll connect it to Clerk during this process
   - You can also skip this now and enable Stripe later — re-run /deploy-to-prod
     is NOT required; instructions for adding Stripe will land in docs/DEPLOYMENT-PROD.md

3. **Google OAuth Credentials** (optional — for Google social login)
   - Create at https://console.cloud.google.com/apis/credentials
   - You'll need a Client ID and Client Secret
   - Can be set up later if not ready now

Come back and run /deploy-to-prod when you have #1 ready.

In the meantime, you can run /deploy-to-dev to get your app on Vercel with dev keys.
```
STOP here.

## Phase 2: GitHub Setup

Check the `isUpstreamTemplate`, `isTemplateMaintainer`, `originAccessUnknown` and `gitRemote` values from check-tools.

**If `originAccessUnknown: true`**: STOP. Display: "Couldn't check your access to the origin repository (GitHub lookup failed). Nothing was changed. Check `gh auth status` and your network, then re-run `/deploy-to-prod`." Do NOT run `github-setup`.

**If `isTemplateMaintainer: true`** (origin is the template repo and this user can push to it — the template's own working copy): do NOT offer to create a repo. Show checkmark "GitHub repo already configured (template repository)" and proceed.

**If `isUpstreamTemplate: true` and `isTemplateMaintainer: false` (origin points to the template repo):**

**AskUserQuestion**: "Your git origin still points to the template repo. Would you like me to create your own private GitHub repository?"
- Options:
  - "Yes, create a private repo for me (Recommended)" — I'll create a private GitHub repo, move the template to `upstream`, and push your code
  - "No, I'll set it up myself" — I'll provide instructions for manual setup
- Header: "GitHub repo"

**If "Yes":**
- Check `gh` is installed and authenticated (from check-tools result)
- If `gh` not installed: display OS-specific install instructions, then AskUserQuestion to confirm installed
- If `gh` not authenticated: tell user to run `gh auth login`, then AskUserQuestion to confirm
- **AskUserQuestion**: "What should I name your GitHub repository?"
  - Options:
    - "[directory basename]" (Recommended) — Uses current folder name
    - "[site name from .env.local]" — Uses your configured site name
  - Header: "Repo name"
- Run: `node scripts/deploy.mjs github-setup --repo-name="<NAME>" --no-push`
  (`--no-push`: Phase 2b sets the repo's Actions secrets and then makes the first push, so CI starts with them.)
- Parse result and show new repo URL

**If "No":**
Display manual instructions and AskUserQuestion to confirm when done.

**If origin is already a non-template repo:** show checkmark and proceed.

## Phase 2b: GitHub Actions secrets (DOPPLER_TOKEN, CLAUDE_CODE_OAUTH_TOKEN)

Users who skipped `/deploy-to-dev` get their GitHub repo in Phase 2 above, so its Actions secrets were never set. Read `.claude/commands/deploy-to-dev.md` and follow **Step 2.6** (2.6a and 2.6b) exactly, with these substitutions:

- `<GH_REPO>` = `owner/repo` parsed from `git remote get-url origin`. If origin is still the template or missing (the user chose "No, I'll set it up myself" and hasn't finished), skip this phase and list both secrets under Remaining Setup in Phase 12.
- "go to Step 3" means continue to Phase 3; "Next Steps in Step 8" means Remaining Setup in Phase 12.
- `DOPPLER_TOKEN` in GitHub is the `dev`-scoped CI token on purpose (CI builds with dev config). Do not replace it with a `prd` token.

If both secrets are already listed (typical when `/deploy-to-dev` ran first), show one checkmark ("GitHub Actions secrets already set") and continue without asking anything.

**Finally, if Phase 2 created the repo** (it was run with `--no-push`), push now — even if the secrets step was skipped or failed: `git push -u origin main`.

## Phase 3: Clerk Production Instance + Keys

**AskUserQuestion**: "What is your custom domain? (e.g., myapp.com or app.mydomain.com)"
- Options: "I'll enter it below" — Select 'Other' and type your domain
- Header: "Domain"

Store the domain for use in instructions.

**AskUserQuestion**: "Do you already have Clerk Production API keys (pk_live_ and sk_live_)?"
- Options:
  - "No, I need to create a production instance" — I'll walk you through the Clerk Dashboard steps
  - "Yes, I have my production keys" — You'll paste your pk_live_ and sk_live_ keys
- Header: "Clerk prod"

**If "No, I need to create":**

Display step-by-step instructions (substitute the user's domain):
```
Let's create your Clerk Production instance. Follow these steps:

1. Open Clerk Dashboard: https://dashboard.clerk.com
2. Select your application (the one from /install)
3. Look at the top-right — you'll see "Development" with a toggle
4. Click the toggle and select "Create production instance"
5. Choose "Clone development settings" (recommended — copies your dev config)
6. For "Application domain", enter: <THEIR_DOMAIN>
7. Click "Create Instance"

Your production instance is now created alongside your dev instance.

Now get your production API keys:
8. Make sure "Production" is selected in the top toggle
9. Go to "API Keys" in the left sidebar
10. Copy both keys — you'll paste them next
```

AskUserQuestion: "Have you created your Clerk production instance and are ready to paste your keys?"
- Options: "Yes, I have my production keys"
- Header: "Keys ready"

**Collect keys (both paths converge here):**

**AskUserQuestion**: "Paste your Clerk Production Publishable Key (starts with pk_live_). Select 'Other' and paste it."
- Options: "I'll paste it below" — Select 'Other' below and paste your pk_live_ key
- Header: "Clerk PK"

**Validate:** If doesn't start with `pk_live_`, ask again.

**AskUserQuestion**: "Paste your Clerk Production Secret Key (starts with sk_live_). Select 'Other' and paste it."
- Options: "I'll paste it below" — Select 'Other' below and paste your sk_live_ key
- Header: "Clerk SK"

**Validate:** If doesn't start with `sk_live_`, ask again.

**Store both keys now** (see "Secret values never go on the command line"):
- Doppler mode:
  ```bash
  printf '%s' '<PK>' | doppler secrets set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY --config prd
  printf '%s' '<SK>' | doppler secrets set CLERK_SECRET_KEY --config prd
  ```
- Legacy mode: Write `.env.deploy-prod` with `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<PK>` and `CLERK_SECRET_KEY=<SK>`, then `chmod 600 .env.deploy-prod`.

## Phase 4: Google OAuth Setup (Optional)

**AskUserQuestion**: "Would you like to set up Google social login for production?"
- Options:
  - "Yes, walk me through it" — I'll guide you through Google OAuth setup
  - "Skip for now" — You can add Google login later from Clerk Dashboard
  - "Already configured" — I've already set up Google OAuth in Clerk production
- Header: "Google OAuth"

**If "Skip for now":** Continue to Phase 5.
**If "Already configured":** Continue to Phase 5.

**If "Yes, walk me through it":**

Display instructions:
```
Let's configure Google OAuth on your Clerk production instance.

PART A — Google Cloud Console:
1. Open: https://console.cloud.google.com/apis/credentials
2. Select your Google Cloud project (or create one)
3. If prompted, configure the OAuth consent screen first:
   - User Type: External
   - Fill in app name, support email, developer email
   - Add scopes: email, profile, openid
   - Save
4. Go back to Credentials → "Create Credentials" → "OAuth Client ID"
5. Application type: "Web application"
6. Name: "Clerk Production"
7. Authorized redirect URIs: You'll get this from Clerk in the next step
   — For now, click "Create" and copy the Client ID and Client Secret

PART B — Clerk Dashboard:
8. Open Clerk Dashboard: https://dashboard.clerk.com
9. Make sure "Production" is selected (top toggle)
10. Go to "SSO Connections" → "Google"
11. Toggle "Use custom credentials"
12. You'll see the required "Authorized redirect URI" — copy it
13. Go back to Google Cloud Console → edit your OAuth client → paste the redirect URI → Save
14. Back in Clerk: paste your Google Client ID and Client Secret → Save
```

AskUserQuestion: "Have you completed the Google OAuth setup in both Google Cloud Console and Clerk?"
- Options: "Yes, it's configured" — Google OAuth is set up
- Header: "OAuth done"

## Phase 5: Stripe Billing via Clerk

**If `<SKIP_STRIPE>` is true (the default):** SKIP this phase entirely. Display
one line and move on:

```
⏭  Skipping Stripe billing setup per your earlier choice. Instructions for
   connecting Stripe + Clerk Billing later will be written into
   docs/DEPLOYMENT-PROD.md by Phase 12.
```

Do NOT show the Clerk Dashboard / Stripe walkthrough below. Do NOT ask the
follow-up confirmation question. Do NOT push any Stripe credential to Doppler.
Set `<STRIPE_STATUS>` = `"skipped"` and continue to Phase 6.

**If `<SKIP_STRIPE>` is false:** run this phase as written.

Display instructions:
```
Now let's connect Stripe billing to your Clerk production instance.

1. Open Clerk Dashboard: https://dashboard.clerk.com
2. Make sure "Production" is selected (top toggle)
3. Go to "Billing" in the left sidebar
4. Click "Connect Stripe" and follow the Stripe onboarding
   — If prompted, log in to your Stripe account
   — Stripe will redirect back to Clerk when done
5. After connecting, create a subscription plan:
   — Clerk Dashboard → Billing → Plans → "Create Plan"
   — Set a name, monthly price, and features
   — Save the plan
6. To accept real payments:
   — Toggle from "Test Mode" to "Live Mode" in Clerk Billing settings
   — Ensure your Stripe account is fully activated (identity verification complete)
```

AskUserQuestion: "Have you connected Stripe to Clerk and created at least one plan?"
- Options:
  - "Yes, billing is configured" — Stripe is connected and I have a plan
  - "I'll set up billing later" — Skip for now, I can enable it later
- Header: "Stripe done"

Set `<STRIPE_STATUS>` = `"configured"` if "Yes, billing is configured", else
`"deferred"` (treated like skipped for the final summary).

## Phase 6: Convex Deploy Key

**AskUserQuestion**: "Do you already have a Convex Production Deploy Key, or should I generate one automatically?"
- Options:
  - "Generate it for me (Recommended)" — Uses your existing Convex login to create a deploy key via the API
  - "Yes, I have my deploy key" — You'll paste your prod:...|... key
- Header: "Convex key"

**If "Generate it for me":**

Run: `node scripts/deploy.mjs convex-deploy-key`

Parse JSON output:
- If `success: true`: Show the generated deploy key (masked) and production deployment name with checkmark
- If `error: "not_logged_in"` or `error: "auth_expired"`: Tell user to run `npx convex dev` to refresh, AskUserQuestion to confirm, retry
- If `error: "no_prod_deployment"`: Fall back to manual instructions for Convex Dashboard → Settings → Deploy Keys

**If "Yes, I have my deploy key":**
Collect via AskUserQuestion. Validate format (starts with `prod:`, contains `|`).

**Store the deploy key now** (either path):
- Doppler mode: `printf '%s' '<KEY>' | doppler secrets set CONVEX_DEPLOY_KEY --config prd`
- Legacy mode: add `CONVEX_DEPLOY_KEY=<KEY>` to `.env.deploy-prod` with Edit.

## Phase 7: Validate + Configure Clerk Production

Run: `<PROD_ENV>node scripts/deploy.mjs validate-keys --require-prod=true`

The Clerk keys and deploy key come from Doppler `prd` / `.env.deploy-prod` (stored in Phases 3 and 6). If the error says a key was not found, store it as described above and re-run.

Parse JSON output:
- Show validation results with checkmarks
- Show derived frontend API URL
- Show JWT template status

If validation fails, display error and offer to re-enter keys.

Store the `frontendApiUrl` from the result.

## Phase 8: Deploy Convex Functions to Production

Run: `<PROD_ENV>node scripts/deploy.mjs convex-deploy-functions`

Parse JSON output:
- Show production Convex URL with checkmark
- Show production HTTP actions URL (needed for webhook)

Store `prodSiteUrl` from the result.

## Phase 9: Production Webhook + Convex Env Vars

Get admin email from `.env.local` or ask user if not found.

Run: `<PROD_ENV>node scripts/deploy.mjs prod-webhook --convex-site-url="<SITE_URL>" --admin-email="<ADMIN_EMAIL>"`

Parse JSON output and show results (not the `webhookSecret` value). Store the signing secret before the next command:
- If `success: true`, take `<WHSEC>` from `webhookSecret`:
  - Doppler mode: `printf '%s' '<WHSEC>' | doppler secrets set CLERK_WEBHOOK_SECRET --config prd`
  - Legacy mode: add `CLERK_WEBHOOK_SECRET=<WHSEC>` to `.env.deploy-prod` with Edit.
- If it failed, show `manualSteps`. Once the user has the `whsec_...` value, Doppler mode: have them run `doppler secrets set CLERK_WEBHOOK_SECRET --config prd` and paste it at Doppler's interactive prompt (or set it in the dashboard). Legacy mode: collect it via AskUserQuestion and add it to `.env.deploy-prod` as above.

Run: `<PROD_ENV>node scripts/deploy.mjs convex-prod-env --frontend-api-url="<URL>" --admin-email="<ADMIN_EMAIL>"`

The deploy key and webhook secret come from Doppler `prd` / `.env.deploy-prod`.

Parse JSON output and show each env var set. `SECURITY_LOG_KEY` is read from `.env.local` (minted and written there if absent) so the Vercel push in Phase 10 sends the identical value.

## Phase 10: Vercel Setup + Environment Variables

**Step 1:** Create `vercel.json` with Next.js framework preset and production build command.
The `"framework": "nextjs"` is REQUIRED — without it, `vercel project add` via CLI defaults the framework to "Other", which causes Edge Function errors with Clerk middleware.

**ALWAYS overwrite `vercel.json` with the block for the active mode below — even if the
existing file looks correct.** This is not a conditional step. Do NOT skip it because the
file already has `"framework": "nextjs"`, or because its `buildCommand` already mentions
`vercel-prebuild.mjs` and therefore looks "Doppler-aware".

Two things make skipping actively wrong here:
- Older versions of the template's `vercel.json` began the `buildCommand` with
  `node scripts/modules.mjs install --all --apply-edits`. A clone has its modules committed
  already, so that command does not belong in its build.
- The checked-in `buildCommand` has **no `convex deploy`**. Production requires it — without
  it, Convex functions are never deployed for this release and the live site runs against
  stale backend code.

Write `vercel.json`:

**Doppler mode** (`.doppler.yaml` exists): chain prebuild → Convex deploy → Next.js build. The prebuild script fetches secrets from Doppler so `next build` can inline `NEXT_PUBLIC_*`:
```json
{
  "framework": "nextjs",
  "buildCommand": "node scripts/vercel-prebuild.mjs && npx convex deploy --cmd 'npm run build'"
}
```

**Legacy mode** (no `.doppler.yaml`):
```json
{
  "framework": "nextjs",
  "buildCommand": "npx convex deploy --cmd 'npm run build'"
}
```

**Step 2:** Ensure code is committed and pushed.
Run `git status` — if there are changes:
- AskUserQuestion: commit and push, or handle manually
- If "Yes": `git add vercel.json && git commit -m "Add vercel.json for production builds" && git push origin main`

**Step 3:** Vercel login + link + git connect.
Derive the Vercel project name from the GitHub repo name (NOT the directory name):
1. Parse the repo name from the origin remote URL: `git remote get-url origin` → extract the repo basename (e.g., `user/my-app` → `my-app`)
2. Resolve the Vercel scope (team) and hold it as `<SCOPE>`. REQUIRED: with more than one
   team, Vercel never auto-selects in a non-interactive run and the commands below fail with
   `Multiple teams found. Teams are never auto-selected when the CLI runs without an
   interactive terminal.`
   Run: `vercel teams ls`
   - Exactly one team → use its id as `<SCOPE>`.
   - More than one → ask the user which team with AskUserQuestion, then use that id.
3. Run: `vercel project add <REPO_NAME> --scope=<SCOPE> 2>&1 || true` (creates the project on Vercel with the correct name; ignore errors if it already exists)
4. Run: `vercel link --yes --project=<REPO_NAME> --scope=<SCOPE>`
If auth error: tell user to run `vercel login`, AskUserQuestion to confirm, retry.
5. Connect the GitHub repo for automatic deployments on push.
   ALWAYS pass the origin URL explicitly:
   Run: `vercel git connect "$(git remote get-url origin)" --yes --scope=<SCOPE>`
   This enables Vercel to auto-rebuild and redeploy when you `git push origin main`.
   The explicit URL is REQUIRED: this repo may carry both an `origin` (the user's repo) and
   an `upstream` (the template). A bare `vercel git connect --yes` can bind the PRODUCTION
   project to the template repository — shipping template code to a live site.

   Then VERIFY before continuing:
   Run: `vercel project inspect <REPO_NAME> --scope=<SCOPE>` and confirm the connected
   repo matches the `origin` basename. If it shows the template, run
   `vercel git disconnect --yes --scope=<SCOPE>` and redo the connect.

   If the connect itself fails, show a warning but continue — the CLI deploy will still work. User can connect manually in Vercel Dashboard → Settings → Git.

**Step 4:** Set Vercel env vars.

**Doppler mode** (`.doppler.yaml` exists): seed the **complete** required key set in Doppler `prd` BEFORE invoking the deploy. The script now performs a preflight check — if any required key is missing it aborts with `error: "doppler_prd_incomplete"` and lists the missing keys.

Required keys (the script's preflight allowlist):
```bash
# Project is pinned by .doppler.yaml from /install. Pass only --config when
# targeting prd (or reading from dev); never derive --project from package.json.

# Secrets: already stored in Phases 3, 6 and 9 (NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
# CLERK_SECRET_KEY, CONVEX_DEPLOY_KEY, CLERK_WEBHOOK_SECRET). Only if one is missing:
# have the user paste it at Doppler's interactive prompt (or set it in the dashboard),
# or pipe a value you hold on stdin: printf '%s' '<VALUE>' | doppler secrets set KEY --config prd
# Never put a secret on the command line as KEY=value.
doppler secrets set CLERK_SECRET_KEY --config prd
doppler secrets set CLERK_WEBHOOK_SECRET --config prd
doppler secrets set CONVEX_DEPLOY_KEY --config prd

# Clerk production app (public value)
doppler secrets set NEXT_PUBLIC_CLERK_FRONTEND_API_URL="<URL>" --config prd

# Convex production (public value)
doppler secrets set NEXT_PUBLIC_CONVEX_URL="<PROD_CONVEX_URL>" --config prd

# Site identity
doppler secrets set NEXT_PUBLIC_SITE_NAME="<NAME>" --config prd

# Runtime crypto (carry over from dev if you want sessions to persist; or generate new and accept that all sessions invalidate)
DEV_CSRF=$(doppler secrets get CSRF_SECRET --config dev --plain)
DEV_SESSION=$(doppler secrets get SESSION_SECRET --config dev --plain)
printf '%s' "$DEV_CSRF" | doppler secrets set CSRF_SECRET --config prd
printf '%s' "$DEV_SESSION" | doppler secrets set SESSION_SECRET --config prd

# Security log key: generate a NEW one for prd (prod Convex is a separate deployment;
# sync-convex-env.mjs --config prd mirrors it there in Phase 10)
NEW_LOG_KEY=$(node -p "require('crypto').randomBytes(32).toString('base64url')")
printf '%s' "$NEW_LOG_KEY" | doppler secrets set SECURITY_LOG_KEY --config prd

# Admin (used by Convex queries)
doppler secrets set ADMIN_EMAIL="<EMAIL>" --config prd

# Clerk redirect URLs — typically the same as dev
for KEY in NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL \
           NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL; do
  V=$(doppler secrets get "$KEY" --config dev --plain 2>/dev/null)
  [ -n "$V" ] && printf '%s' "$V" | doppler secrets set "$KEY" --config prd
done
```

Then run: `node scripts/deploy.mjs vercel-env`

**If the script returns `error: "vercel_has_app_env"`**: STOP. Display the `message`, the `keys` list and the `hint` verbatim. The Vercel project still stores its own app variables; adding `DOPPLER_TOKEN` on top would mix two sources and can break sign-in on the live site. Nothing was changed. Run `/migrate-to-doppler` first. Do NOT remove variables or add the token by hand to get past this. (`error: "vercel_env_unreadable"`: STOP and show the `message` and `hint`.)

**If the script returns `error: "doppler_prd_incomplete"`**: STOP. Display the `message` and `hint` fields verbatim, then run the `doppler secrets set` commands above for whatever's listed in `missing[]`, then retry `vercel-env`.

The command auto-delegates to `vercel-env-doppler`: issues a fresh `prd`-scoped Doppler service token, pushes only `DOPPLER_TOKEN` (and generates `REVALIDATE_TOKEN` if absent) to Vercel Production, runs `scripts/sync-convex-env.mjs --config prd`, and writes the `_PROD_PROMOTED_AT` marker (which gates future `/deploy-to-dev` runs from stomping prod). Pass no arguments in Doppler mode — values come from Doppler.

**Legacy mode** (no `.doppler.yaml`):
Run: `<PROD_ENV>node scripts/deploy.mjs vercel-env --frontend-api-url="<URL>" --site-name="<NAME>" --convex-url="<PROD_CONVEX_URL>"`

The Clerk keys and deploy key come from `.env.deploy-prod` and reach Vercel on stdin.

Use the production Convex URL from Phase 8 (`prodUrl`). This is required — server-side code (middleware, rate limiting, CSRF) needs `NEXT_PUBLIC_CONVEX_URL` at runtime.

Parse and show each variable set.

**Doppler mode verification:** After this step, `vercel env ls production` should show ONLY `DOPPLER_TOKEN`. App values are NOT in Vercel — they're fetched from Doppler at build time (via `scripts/vercel-prebuild.mjs`) and runtime (via `lib/secrets.ts`).

## Phase 11: Production Deployment

Run: `node scripts/deploy.mjs vercel-deploy`

Parse JSON output:
- The result contains `url` (deployment-specific URL) and `productionUrl` (short alias like `site.vercel.app`)
- **Use `productionUrl` for display** if available, fall back to `url`
- Show the URL with checkmark
- If deploy fails, show error and retry instructions

## Phase 11b: Post-quantum report (non-blocking)

Only if Phase 11 succeeded. Use the production values collected earlier: the production Clerk Frontend API URL (derived in Phase 7) and the production Convex URL (Phase 8 `prodUrl`). Run:

`node scripts/pq-check.mjs --site <VERCEL_URL> --clerk <PROD_FRONTEND_API_URL> --convex <PROD_CONVEX_URL> --update-status`

Add `--site https://<THEIR_DOMAIN>` too once its DNS points at Vercel. It makes one TLS handshake per host, prints the negotiated key exchange per link, and updates `docs/security/pq-status.json` (gitignored). Keep its output for the Display block. It never blocks the deployment:
- Exit 0: no `FAIL` row. Every link is hybrid (`PQ`), a vendor link that is still classical (`VEND`, listed with its status page; expected, see docs/security/POST-QUANTUM.md), or unknown (`??`). Exit 0 does not mean every link was confirmed: check for `??` rows.
- Exit 1: at least one `FAIL` row, a link we control that is classical. That is a site URL (for example a custom domain served through a proxy that does not offer the hybrid), or this Node runtime when its OpenSSL is older than 3.5 and cannot offer the hybrid (then every remote row is `??` too). Show each `FAIL` row's action line and continue.
- Exit 2: the check did not run: a bad argument, or `.env.local` or `docs/security/pq-status.json` could not be read or written. No report is printed and the tracker may not be updated. Say "post-quantum check could not run: <the error line>" and continue.
- `??` rows are unknown, not classical, and do not change the exit code. Either the handshake failed (timeout, DNS, refused; a custom domain fails until its DNS settles) or this Node is older than 24.19 and cannot name the hybrid group. The tracker keeps each link's last known status and lists it as inconclusive. Re-run later, on Node >= 24.19.

## Phase 12: Write Summary + Completion

**Legacy mode:** delete the scratch file first: `rm -f .env.deploy-prod`. The production values now live in Vercel and Convex.

Build write-summary arguments from all collected data. Include google-oauth status, billing status, and Stripe status.

**Stripe status mapping:**
- If `<SKIP_STRIPE>` is true → pass `--stripe-status="skipped"`, add "Stripe billing (deferred)" to `--skipped-steps`, do NOT add a Stripe item to `--completed-steps`.
- If `<SKIP_STRIPE>` is false and `<STRIPE_STATUS>` is `"configured"` → pass `--stripe-status="configured"`, add "Stripe billing connected" to `--completed-steps`.
- If `<SKIP_STRIPE>` is false and `<STRIPE_STATUS>` is `"deferred"` → pass `--stripe-status="deferred"`, add "Stripe billing (deferred)" to `--skipped-steps`.

**GitHub Actions secrets (Phase 2b):** add "DOPPLER_TOKEN GitHub secret set" (Doppler mode) and "Claude Code GitHub token set (CLAUDE_CODE_OAUTH_TOKEN)" to `--completed-steps` for each one that was pushed or already present; add any that were skipped or failed to `--skipped-steps`.

Run: `node scripts/deploy.mjs write-summary --deploy-type="prod" --vercel-url="<URL>" --repo-url="<URL>" --convex-prod-url="<URL>" --convex-site-url="<URL>" --frontend-api-url="<URL>" --site-name="<NAME>" --admin-email="<EMAIL>" --google-oauth="<configured|skipped>" --stripe-status="<configured|skipped|deferred>" --webhook-url="<URL>" --completed-steps="<STEPS>" --skipped-steps="<STEPS>" --vercel-vars="<VARS>" --convex-vars="<VARS>"`

When `<stripe-status>` is `"skipped"` or `"deferred"`, `write-summary` injects an "Enable Stripe billing later" section into `docs/DEPLOYMENT-PROD.md` with the exact steps to connect Stripe + Clerk Billing post-deploy. No additional guidance is needed in the live chat — the doc is the source of truth.

Display:

```
## Production Deployment Complete!

### Automated Steps
- [x] GitHub repository created / configured
- [x] GitHub Actions secrets set (DOPPLER_TOKEN in Doppler mode, CLAUDE_CODE_OAUTH_TOKEN) — list only the ones Phase 2b set or found
- [x] Clerk production instance created (with custom domain)
- [x] Clerk production keys validated (pk_live_/sk_live_)
- [x] JWT template created on production Clerk
- [x] Frontend API URL configured
- [x] Google OAuth configured
- [x] Stripe billing connected  ← include ONLY if `<STRIPE_STATUS>` is "configured"; replace with `- [ ] Stripe billing (deferred — see docs/DEPLOYMENT-PROD.md for how to enable later)` when `<SKIP_STRIPE>` is true or `<STRIPE_STATUS>` is "deferred"
- [x] Convex deploy key generated
- [x] Convex functions deployed to production
- [x] Production webhook created via Svix
- [x] Convex production env vars set
- [x] Vercel project linked
- [x] Vercel production env vars set (12+ variables)
- [x] vercel.json created with Convex build command
- [x] Production deployment triggered

### Your Production URLs
- App: <VERCEL_URL>
- Custom Domain: <THEIR_DOMAIN> (configure DNS in Vercel Dashboard → Domains)
- Convex Dashboard: https://dashboard.convex.dev (select prod deployment)
- Clerk Dashboard: https://dashboard.clerk.com (switch to Production)

### Deployment Summary Saved
Full record saved to: **docs/DEPLOYMENT-PROD.md**

### Verify Your Deployment
1. Visit your production URL
2. Create a test account (Google login should work)
3. Check Convex Dashboard → Production → Data → users table
4. User should appear (confirms webhook is working)

### Post-quantum key exchange
<pq-check output from Phase 11b: one line per link, PQ / VEND / FAIL / ??; or "not run: <reason>">
Hybrid (X25519MLKEM768) where the platform supports it; vendor links marked VEND are still classical on the vendor's side. Re-run after DNS for your domain settles. Details: docs/security/POST-QUANTUM.md

### Remaining Setup
1. **Point your domain to Vercel**: Vercel Dashboard → Settings → Domains → Add <THEIR_DOMAIN>
2. **Configure DNS**: Add the records shown by Vercel at your domain registrar
3. **Update Clerk domain**: After DNS propagates, verify in Clerk Dashboard (Production) → Domains
4. (Only if Phase 2b skipped or failed) **GitHub Actions secrets**: `node scripts/setup.mjs doppler-create-ci-token` (Doppler mode) and `claude setup-token` then `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R <GH_REPO>`

### Ongoing Deployments
Future deployments happen automatically when you push to main:
  git push origin main
Vercel will auto-deploy, including Convex function updates.
```

Adjust the summary based on what actually succeeded. Note any skipped steps with guidance.
