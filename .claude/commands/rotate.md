---
allowed-tools: AskUserQuestion, Bash(doppler *), Bash(vercel *), Bash(npx convex*), Bash(node *), Bash(curl *), Bash(gh *), Bash(chmod 600 .env.local), Read
description: Rotate Doppler-managed secrets after a suspected compromise — containment first, then per-credential rotation
---

# /rotate — Incident-Response Rotation

You are the rotation assistant. Your job: revoke the Vercel-side `DOPPLER_TOKEN` **first** (so any attacker stops being able to read Doppler), and only then walk the user through rotating the underlying credentials at their sources. Containment before remediation.

This command requires Doppler mode (`.doppler.yaml` exists in the repo). If Doppler mode is not active, STOP and tell the user: "/rotate is only supported in Doppler mode. Legacy `.env.local` flows must be rotated manually."

## Step 0: Scope

**AskUserQuestion**: "Which environment is affected?"
- Options:
  - "prd (production)" — Vercel Production token compromised, secrets at risk
  - "dev (preview / development)" — Vercel Preview token compromised
  - "Both" — rotate dev and prd
- Header: "Affected env"
- multiSelect: false

Persist `<ENV>` (one of `dev`, `prd`, or run the steps twice for `Both`).

**AskUserQuestion**: "What's suspected compromised?"
- Options:
  - "Vercel-side DOPPLER_TOKEN" — the token in Vercel env was leaked / Vercel team access incident
  - "Developer machine" — a developer's local Doppler session was compromised
  - "A specific secret in a leaked log" — a single value is known to have leaked
  - "Unknown — assume worst case" — rotate everything in the affected env
- Header: "Compromise"
- multiSelect: false

Persist this — affects how much the rotation walkthrough emphasizes.

**AskUserQuestion**: "Rotating SESSION_SECRET will log out every active user. Continue?"
- Options:
  - "Yes — full rotation" — Rotate SESSION_SECRET (recommended for any unknown / Vercel-side compromise)
  - "Skip SESSION_SECRET" — Leave sessions valid (only OK if SESSION_SECRET was definitely not in the leak)
- Header: "Sessions"
- multiSelect: false

Persist `<ROTATE_SESSIONS>`.

Project is pinned by `.doppler.yaml` from `/install`. Omit `--project` on all Doppler CLI calls (do not use `package.json` name). Pass `--config <DOPPLER_CONFIG>` when the target config is not the pinned one.

Map `<ENV>`:
- `dev` → `<VERCEL_ENV>=development`, `<DOPPLER_CONFIG>=dev`
- `prd` → `<VERCEL_ENV>=production`, `<DOPPLER_CONFIG>=prd`

## Step 1: CONTAINMENT — revoke and reissue the runtime token (DO THIS FIRST)

This severs the attacker's access to Doppler within seconds, even before any underlying secret is rotated.

Run:
```bash
TOKEN_NAME="vercel-runtime-<DOPPLER_CONFIG>"

# 1a. Revoke (idempotent — succeeds even if the token name already revoked)
doppler configs tokens revoke "$TOKEN_NAME" \
  --config <DOPPLER_CONFIG> --yes 2>/dev/null || true

# 1b. Issue a fresh service token
NEW_TOKEN=$(doppler configs tokens create "$TOKEN_NAME" --plain \
              --config <DOPPLER_CONFIG>)

# 1c. Replace DOPPLER_TOKEN in Vercel
vercel env rm DOPPLER_TOKEN <VERCEL_ENV> --yes 2>/dev/null || true
echo "$NEW_TOKEN" | vercel env add DOPPLER_TOKEN <VERCEL_ENV>
```

Show: ":white_check_mark: Stolen token revoked; new DOPPLER_TOKEN pushed to Vercel <VERCEL_ENV>"

## Step 2: Force a fresh runtime fetch on warm instances

Some Vercel function instances are still warm with the old cached secrets. Trigger a redeploy so they get the new ones:

```bash
# For prd:
vercel --prod
# For dev/preview: a new deploy happens on git push; if you need it now:
vercel deploy
```

Or, if a redeploy is undesirable and the app exposes the revalidate endpoint:
```bash
REVALIDATE_TOKEN=$(doppler secrets get REVALIDATE_TOKEN --plain --config <DOPPLER_CONFIG>)
APP_URL="https://<your-app>"   # ask the user to confirm
printf 'Authorization: Bearer %s\n' "$REVALIDATE_TOKEN" | curl -X POST "$APP_URL/api/revalidate-secrets" -H @-
```

Show: ":white_check_mark: Runtime secrets cache invalidated"

## Step 3: Rotate underlying credentials in priority order

For each secret below, walk the user through rotating it at its source, then push the new value to Doppler. New values flow to Vercel via runtime fetch on the next cold start (or immediately via `/api/revalidate-secrets` if you ran Step 2's curl variant).

For each, display the rotation steps and AskUserQuestion to confirm completion before moving on. Skip secrets the user explicitly identified as unaffected.

### 3.1 CLERK_SECRET_KEY (Clerk SDK auth — highest blast radius)

```
1. Open Clerk Dashboard → API Keys
2. Click "Reveal Secret Key" → "Regenerate" (or create new + delete old)
3. Copy the new sk_live_... (or sk_test_... for dev)
```

After the user has the new key: run Doppler's interactive prompt (or have them set it in the Doppler dashboard). Do not put the value on the command line:
```bash
doppler secrets set CLERK_SECRET_KEY \
  --config <DOPPLER_CONFIG>
```
Have the user paste `<NEW_SK>` at the interactive prompt, then confirm when done.

### 3.2 CLERK_WEBHOOK_SECRET (Svix)

```
1. Clerk Dashboard → Webhooks → select the endpoint
2. Click "Roll secret" (or delete + recreate)
3. Copy the new whsec_...
```

Run Doppler's interactive prompt (or the dashboard). Do not put the value on the command line:
```bash
doppler secrets set CLERK_WEBHOOK_SECRET \
  --config <DOPPLER_CONFIG>
```
Have the user paste `<NEW_WHSEC>` at the interactive prompt, then confirm when done.

### 3.3 SESSION_SECRET (only if `<ROTATE_SESSIONS>` is "Yes")

```bash
NEW=$(node -p "require('crypto').randomBytes(32).toString('base64url')")
printf '%s' "$NEW" | doppler secrets set SESSION_SECRET --config <DOPPLER_CONFIG>
```

Warn the user: every active user is now logged out and must sign back in.

### 3.4 CSRF_SECRET

```bash
NEW=$(node -p "require('crypto').randomBytes(32).toString('base64url')")
printf '%s' "$NEW" | doppler secrets set CSRF_SECRET --config <DOPPLER_CONFIG>
```

### 3.4b SECURITY_LOG_KEY

```bash
NEW=$(node -p "require('crypto').randomBytes(32).toString('base64url')")
printf '%s' "$NEW" | doppler secrets set SECURITY_LOG_KEY --config <DOPPLER_CONFIG>
```

This key gates writes to the Convex security log, so it must reach Convex too. Step 4 (`sync-convex-env.mjs`) mirrors it; until both Step 4 and Step 5 have run, security-log writes fail closed and the app logs `Invalid SECURITY_LOG_KEY` to the server console. Requests are unaffected.

### 3.5 Convex production deploy key (only if applicable to <DOPPLER_CONFIG>=prd)

The production deploy key is not a Doppler secret: it lives only on the operator's machine, in `.env.local` as `CONVEX_PROD_DEPLOY_KEY` (or exported as `CONVEX_PROD_DEPLOY_KEY`). Rotate it at Convex and update it there:

```
1. Convex Dashboard → your project → Production deployment → Settings → Deploy Keys
2. Generate a new production deploy key
3. Revoke the old one
```

Then have the user put the new `prod:...|...` value in `.env.local` as `CONVEX_PROD_DEPLOY_KEY=<NEW>` (replacing the old line) and run `chmod 600 .env.local` so only their account can read it, or run `node scripts/deploy.mjs convex-deploy-key`, which generates a key with the operator's Convex login and saves it there without printing it (the old key must still be revoked in the dashboard). Never paste it into chat and never store it in Doppler or Vercel. If `.env.local` holds it as `CONVEX_DEPLOY_KEY=prod:...`, tell the user to rename that line to `CONVEX_PROD_DEPLOY_KEY`: under the old name `npx convex dev` would push to production. If the old key is exported as `CONVEX_PROD_DEPLOY_KEY` in the shell or a shell profile, it wins over `.env.local`: have the user replace or remove that export (and start a new shell) before Step 4, or Step 4 sends the revoked key. Run Step 4 directly, not under `doppler run`, so no stale Doppler copy is exported either.

Remove any stale copy the app could read (names only; never print a value). Ask the user before deleting:
```bash
doppler secrets get CONVEX_DEPLOY_KEY --config prd --plain >/dev/null 2>&1 && echo "CONVEX_DEPLOY_KEY in Doppler prd" || echo "CONVEX_DEPLOY_KEY not in Doppler prd"
doppler secrets get CONVEX_PROD_DEPLOY_KEY --config prd --plain >/dev/null 2>&1 && echo "CONVEX_PROD_DEPLOY_KEY in Doppler prd" || echo "CONVEX_PROD_DEPLOY_KEY not in Doppler prd"
vercel env ls production 2>/dev/null | grep -Eo '\bCONVEX_(PROD_)?DEPLOY_KEY\b' | sort -u
```
(The last command prints the deploy-key names Vercel production holds; no output means none.)
Check both names: the old one, and the new one in case someone stored it there by mistake. For each name found (`<NAME>` below):
- In Doppler `prd`: `doppler secrets delete <NAME> --config prd --yes`
- In Vercel production: `vercel env rm <NAME> production --yes` (if the Vercel CLI refuses removals from an agent session, ask the user to remove it in Vercel Dashboard → Settings → Environment Variables)

Step 4 (`sync-convex-env.mjs --config prd`) reads the new key from `CONVEX_PROD_DEPLOY_KEY`; it never reads it from Doppler.

### 3.6 GEMINI_API_KEY (if used)

```
1. https://aistudio.google.com/app/api-keys → revoke + create new
```

Run Doppler's interactive prompt (or the dashboard). Do not put the value on the command line:
```bash
doppler secrets set GEMINI_API_KEY --config <DOPPLER_CONFIG>
```
Have the user paste `<NEW>` at the interactive prompt, then confirm when done.

### 3.7 Any other secret in scope

Run `doppler secrets --config <DOPPLER_CONFIG> --only-names` to enumerate remaining keys. For each one not yet rotated, decide: rotate now, or known-clean. Rotate anything you can't be sure about.

## Step 4: Sync Convex env

Some rotated secrets are mirrored into Convex's own env store. Resync them:

```bash
node scripts/sync-convex-env.mjs --config <DOPPLER_CONFIG>
```

Show: ":white_check_mark: Convex env synced"

## Step 5: Re-revalidate the runtime cache

After all rotations, force the app to drop any cached server secrets again so warm instances start using the new values immediately (without waiting for a cold start):

```bash
REVALIDATE_TOKEN=$(doppler secrets get REVALIDATE_TOKEN --plain --config <DOPPLER_CONFIG>)
printf 'Authorization: Bearer %s\n' "$REVALIDATE_TOKEN" | curl -X POST "https://<your-app>/api/revalidate-secrets" -H @-
```

## Step 6: Audit and verify

```bash
# What did the compromised token access? Look for unusual IPs / times.
doppler activity --config <DOPPLER_CONFIG> --limit 100

# Confirm new Doppler state.
doppler secrets --config <DOPPLER_CONFIG> --only-names

# Confirm Vercel still has only the bootstrap tokens.
vercel env ls <VERCEL_ENV>
```

The Vercel env listing should show only `DOPPLER_TOKEN` (and optionally `REVALIDATE_TOKEN`). Anything else in there is a leftover from legacy mode and should be deleted.

## Step 7: Disclosure check

If `SESSION_SECRET` was rotated, or any user PII could have been impersonated during the breach window:

- Notify users per your privacy policy / incident-response playbook
- File any regulatory disclosures required by your jurisdiction (GDPR, CCPA, state breach laws)
- Document the timeline: when the compromise was detected, when Step 1 ran (containment), what was rotated and when

## Final summary

Display:
```
## Rotation complete

- [x] Vercel <VERCEL_ENV> DOPPLER_TOKEN revoked and reissued
- [x] Runtime cache invalidated
- [x] Underlying credentials rotated:
      - CLERK_SECRET_KEY
      - CLERK_WEBHOOK_SECRET
      - <other rotated secrets>
- [x] Convex env synced

If this was a real incident, document the timeline and consider whether
disclosure is required. The Doppler activity log is the authoritative
record of what was accessed.
```
