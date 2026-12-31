---
allowed-tools: Bash(node *setup.mjs*), Bash(npx convex*), Bash(vercel*), Bash(gh*), Bash(doppler*), Bash(ls *), Bash(cat *), Read
description: Migrate an existing repo's secrets from .env.local + Vercel + Convex into Doppler, then remove them from the source locations
---

# /migrate-to-doppler

You are migrating an existing repo from scattered env-var management (`.env.local` + Vercel env + Convex env) into Doppler-mode (single source of truth in Doppler, only `DOPPLER_TOKEN` left in Vercel).

This is **destructive** — the cleanup phase removes secrets from Vercel and Convex. You MUST confirm with the user before running cleanup.

## Phase 0: Preflight

1. Check Doppler is enabled: `ls .doppler.yaml 2>/dev/null`
   - If missing, run `node scripts/setup.mjs doppler-bootstrap` and wait for completion. If it fails, surface the error verbatim and STOP.
2. Check tools available (note which ones — affects what gets migrated):
   - `node -v` (required)
   - `vercel --version 2>&1` (optional — the Vercel CLI is a one-time global install, `cd ~ && npm i -g vercel`. If it's missing, Vercel migration is skipped.)
   - `npx convex env list 2>&1 | head -1` (optional — if it fails, Convex migration is skipped)
   - `gh --version 2>&1` (optional — needed only to push DOPPLER_TOKEN to GitHub at the end)

If `vercel --version` fails, tell the user: "Vercel CLI not installed — Vercel env vars will not be migrated this run. Install it once from outside this repo (`cd ~ && npm i -g vercel`, then `vercel login`) and re-run /migrate-to-doppler. Continuing without Vercel."

## Phase 1: Inventory (read-only)

```bash
node scripts/setup.mjs migrate-to-doppler --phase=inventory
```

Parse the JSON output. It contains:

- `inventory.envLocal` — keys/values from `.env.local`
- `inventory.convex.map` — keys/values from `npx convex env list`
- `inventory.vercel.byTarget.{production,preview,development}` — keys/values per Vercel environment
- `counts` — quick summary

Display a table to the user (don't include values, only keys, to keep secrets off the screen):

```
Found in .env.local:               <count> keys
Found in Convex env:               <count> keys
Found in Vercel Production:        <count> keys
Found in Vercel Preview:           <count> keys
Found in Vercel Development:       <count> keys
```

**Conflicts.** The output's `conflicts` array lists every key whose value differs between the sources that would be merged into the same Doppler config (key names and source names only). If it is non-empty, show it:

```
⚠ These keys differ between sources:
  CLERK_SECRET_KEY          .env.local  vs  Vercel development + Vercel preview  vs  Vercel production
  NEXT_PUBLIC_CONVEX_URL    .env.local  vs  Vercel development + Vercel preview
```

and STOP before Phase 2. The migrate step merges sources key by key, which is only safe when they all describe the same Clerk app and Convex deployment. Sources that disagree usually mean the project has more than one stack (for example local dev on one Clerk app and the deployed site on another); merging them would give Doppler one app's publishable key and another app's secret key and break sign-in. Explain that to the user and ask which stack is the real one. Do not continue until the sources agree (stale Vercel variables removed, or the intended values pulled into `.env.local`), then re-run Phase 1: the migrate step reads the saved inventory, so a fresh `--phase=inventory` is what clears the conflicts. `--phase=migrate` refuses to run while conflicts exist; pass `--accept-conflicts=true` only when the user confirms the differing keys are harmless (for example a display name), never for Clerk or Convex keys.

If `inventory.vercel.ok` is `false`, show the reason (e.g. "Vercel CLI not installed" or "Project not linked"). Continue with whatever was found.

**Convex deploy keys are never migrated.** `CONVEX_DEPLOY_KEY` and `CONVEX_PROD_DEPLOY_KEY` are operator-only: whoever holds one can push functions to that Convex deployment, and Doppler configs are downloaded by the running app. The script never copies them into Doppler and they are not counted above. The output's `operatorOnly` lists where each one sits (names and places, never values), and `warnings` repeats any problem with `.env.local`. Tell the user:

- The production deploy key stays on this machine, in `.env.local` as `CONVEX_PROD_DEPLOY_KEY=prod:...` (or exported in the shell). A dev deploy key (`dev:...`) can stay in `.env.local` as `CONVEX_DEPLOY_KEY`.
- If `.env.local` holds a production key as `CONVEX_DEPLOY_KEY=prod:...` (a `warnings` entry says so), they should rename that line to `CONVEX_PROD_DEPLOY_KEY`: under the old name `npx convex dev` pushes to production. Do not edit it for them.
- If `operatorOnly.CONVEX_DEPLOY_KEY` or `operatorOnly.CONVEX_PROD_DEPLOY_KEY` includes a Vercel target, the running app could read it. Cleanup (Phase 5) removes it from Vercel. Before that: `vercel.json`'s `buildCommand` must not contain `convex deploy` (it should be `node scripts/vercel-prebuild.mjs && npm run build`; Convex is deployed from this machine), or the next Vercel build fails without the key. And treat that key as exposed: generate a new production key in the Convex dashboard (Production → Settings → Deploy Keys), revoke the old one, and save the new one in `.env.local` as `CONVEX_PROD_DEPLOY_KEY`.
- Check whether an earlier migration already put a deploy key in Doppler, names only, for both `CONVEX_DEPLOY_KEY` and `CONVEX_PROD_DEPLOY_KEY`: `doppler secrets get <NAME> --config prd --plain >/dev/null 2>&1 && echo present || echo absent` (and the same for `--config dev`). If present, tell the user to delete it (`doppler secrets delete <NAME> --config <config>`) and rotate the key as above. Do not delete it yourself.

## Phase 2: Confirm migration

Use AskUserQuestion:

- Question: "Push these <total-key-count> keys into Doppler? (Doppler dev gets the union of .env.local + Convex + Vercel-Development + Vercel-Preview. Doppler prd gets Vercel-Production. Convex deploy keys are never pushed; they stay on this machine.) This step is non-destructive — sources are NOT removed yet."
- Header: "Migrate to Doppler"
- Options:
  - "Yes — push to Doppler" (description: "Idempotent. Cleanup is a separate step.")
  - "Cancel" (description: "Stop here. The inventory file is preserved at /tmp/doppler-migration-inventory.json for review.")

If the user cancels, STOP. Show them the inventory path so they can inspect it.

## Phase 3: Migrate

```bash
node scripts/setup.mjs migrate-to-doppler --phase=migrate
```

This pushes the values to Doppler. It's idempotent — re-running it just overwrites the same keys.

Parse output and report:

```
Pushed to Doppler dev: <count> keys
Pushed to Doppler prd: <count> keys (or "0 — no Vercel Production values found")
```

Verify with the user that Doppler now has the values:

```bash
doppler secrets --config dev --only-names
```

## Phase 4: Confirm cleanup (HARD STOP)

The next step removes the migrated keys from `.env.local`, Convex env, and Vercel env. **This is destructive and visible to the team if production-bound.**

Use AskUserQuestion:

- Question: "Cleanup will: (1) `npx convex env unset` for migrated Convex keys EXCEPT the Convex-runtime allowlist (CLERK_WEBHOOK_SECRET, NEXT_PUBLIC_CLERK_FRONTEND_API_URL, ADMIN_EMAIL, SECURITY_LOG_KEY stay because Convex functions read them at runtime). (2) Strip migrated keys from .env.local (delete the file if it ends up empty; CONVEX_PROD_DEPLOY_KEY and CONVEX_DEPLOY_KEY stay there). (3) `vercel env rm` for migrated Vercel keys in production / preview / development, and for CONVEX_DEPLOY_KEY and CONVEX_PROD_DEPLOY_KEY wherever Vercel has them (the app must not hold a deploy key; check vercel.json has no `convex deploy` first). After cleanup, only DOPPLER_TOKEN should remain in Vercel. Proceed?"
- Header: "Cleanup sources"
- Options:
  - "Yes — remove from sources" (description: "Doppler now has everything; this removes the duplicates.")
  - "No — keep sources for now" (description: "You can run cleanup later with: node scripts/setup.mjs migrate-to-doppler --phase=cleanup --yes")

If the user picks "No", STOP and show them the resume command.

If the user is migrating production secrets (Vercel Production had any keys), ask a second confirmation:

- Question: "About to remove <N> keys from Vercel **Production**. After this, the production app will need DOPPLER_TOKEN set in Vercel + a redeploy to fetch secrets at runtime. Proceed?"
- Header: "Touch production?"
- Options:
  - "Yes — clean Vercel Production too"
  - "No — clean dev/preview/Convex only, leave Production alone"

If "No", note this and you'll skip the Vercel Production cleanup. (We don't currently have a flag for that — instead, after cleanup runs, manually re-add any Vercel Production keys via `vercel env add` if they got removed. Better path: ask before running cleanup if production should be excluded, and if so, *remove* the production entries from `inventory.vercel.byTarget.production` in the inventory JSON before running cleanup, so the script never touches them. Use Read+Edit to do that.)

## Phase 5: Cleanup

```bash
node scripts/setup.mjs migrate-to-doppler --phase=cleanup --yes
```

If the output has `deployKeyNotRemovedFromVercel`, the migration is not complete: show its `warnings` entry verbatim, and do not tell the user the deploy key is local-only until they confirm it is gone from Vercel and rotated.

Parse the output and show:

```
Removed from .env.local: <count> keys (file <deleted | preserved>)
Removed from Convex env: <count> keys
Removed from Vercel Production: <count> keys
Removed from Vercel Preview: <count> keys
Removed from Vercel Development: <count> keys
Skipped: <list> (e.g. convex:CLERK_WEBHOOK_SECRET kept — Convex runtime needs it)
Kept on this machine (never migrated): CONVEX_PROD_DEPLOY_KEY / CONVEX_DEPLOY_KEY in .env.local
```

## Phase 6: Add DOPPLER_TOKEN to Vercel and GitHub

If Vercel is resolvable (`vercel`), check whether `DOPPLER_TOKEN` is already in Vercel env:

```bash
vercel env ls 2>&1 | grep -i DOPPLER_TOKEN || echo "MISSING"
```

Decide which scope to use for the **production** Vercel target. The rule mirrors `/deploy-to-dev`:

- **Production NOT promoted yet** (no `_PROD_PROMOTED_AT` marker in either Doppler `dev` secrets or Vercel Production env): push the **dev**-scoped token to all three Vercel targets. Doppler `prd` is empty at this point, so a prd-scoped token would make the runtime fetch return nothing and the production deploy would 500. The first run of `/deploy-to-prod` will overwrite Production's token with a prd-scoped one once real prod keys are populated.
- **Production already promoted**: dev-scoped token to development+preview, prd-scoped token to production (the original design).

Detect promotion state:

```bash
PROD_PROMOTED=$(doppler secrets get _PROD_PROMOTED_AT --config dev --plain >/dev/null 2>&1 && echo "yes" || echo "no")
```

If MISSING, create a dev-scoped token. Pass the token value on standard input (not `--value`) for all three targets. `--force` overwrites an existing value in place and `--yes` accepts the default of all preview branches (the same form `scripts/deploy.mjs` uses):

```bash
DEV_TOKEN=$(doppler configs tokens create vercel-runtime-dev --plain --config dev)
printf '%s' "$DEV_TOKEN" | vercel env add DOPPLER_TOKEN --environment development --force --yes
printf '%s' "$DEV_TOKEN" | vercel env add DOPPLER_TOKEN --environment preview --force --yes
```

Production target — branch on the promotion state. Run this for promoted production even if `DOPPLER_TOKEN` is already set: the existing token may be a leftover dev-scoped one, and its scope can't be read back from Vercel. When production is not promoted, an existing token is left alone:

```bash
if [ "$PROD_PROMOTED" = "yes" ]; then
  PRD_TOKEN=$(doppler configs tokens create vercel-runtime-prd --plain --config prd)
  printf '%s' "$PRD_TOKEN" | vercel env add DOPPLER_TOKEN --environment production --force --yes
elif [ -n "$DEV_TOKEN" ]; then
  # Use the same dev-scoped token; /deploy-to-prod will replace it later.
  printf '%s' "$DEV_TOKEN" | vercel env add DOPPLER_TOKEN --environment production --force --yes
fi
```

(The token value is passed on standard input so it does not appear on the command line.)

If `gh` is available and the GitHub Actions secret isn't set, run the existing helper:

```bash
node scripts/setup.mjs doppler-create-ci-token
```

## Phase 6.5: Sync Convex mirror

After cleanup, run the Convex sync once to guarantee the Convex-mirrored runtime values match what's in Doppler `dev` (idempotent — reports "already in sync" if everything matches):

```bash
npm run sync:convex
```

Why: Convex functions run on Convex's cloud, not Vercel. They can't fetch from Doppler at runtime — they read `process.env` from Convex's own env store. The cleanup phase intentionally keeps `CLERK_WEBHOOK_SECRET`, `NEXT_PUBLIC_CLERK_FRONTEND_API_URL`, `ADMIN_EMAIL`, and `SECURITY_LOG_KEY` in Convex; `sync:convex` keeps those values in lock-step with Doppler going forward.

If a tester accidentally unset those Convex keys before this fix shipped, `npm run sync:convex` is the recovery command — it pulls the values from Doppler and re-applies them.

## Phase 7: Verify

Show the user the post-migration state:

```bash
echo "Doppler dev secrets:"
doppler secrets --config dev --only-names
echo ""
echo "Doppler prd secrets:"
doppler secrets --config prd --only-names
echo ""
echo "Vercel env (should show only DOPPLER_TOKEN):"
vercel env ls 2>&1 || echo "(skipped — vercel CLI not installed)"
echo ""
echo "Convex env (should contain only the allowlist: ADMIN_EMAIL, CLERK_WEBHOOK_SECRET, NEXT_PUBLIC_CLERK_FRONTEND_API_URL, SECURITY_LOG_KEY):"
# Wrap in `doppler run` because the Convex CLI needs CONVEX_DEPLOYMENT injected — it's no longer in .env.local after migration.
doppler run -- npx convex env list 2>&1 || echo "(skipped — Convex not configured)"
echo ""
echo ".env.local presence:"
ls -la .env.local 2>&1 || echo "(deleted — fully migrated)"
```

## Final summary

```
## Migration Complete

- Doppler dev: <N> keys (was: .env.local + Convex + Vercel-Dev + Vercel-Preview)
- Doppler prd: <N> keys (was: Vercel-Production)
- Vercel env: cleaned (only DOPPLER_TOKEN remains for preview/development/production)
- Convex env: cleaned (kept: the Convex-runtime allowlist)
- Convex deploy key: on this machine only (`CONVEX_PROD_DEPLOY_KEY` in .env.local), not in Doppler or Vercel
- .env.local: <deleted | preserved with non-migrated entries>
- GitHub Actions: DOPPLER_TOKEN secret set

### Next steps

- Local dev: `npm run dev:doppler` and `npm run convex:doppler`
- Deploy: `/deploy-to-dev` (preview) or `/deploy-to-prod` (production)
- Incident response: `/rotate`
```

## Notes

- The inventory JSON is at `/tmp/doppler-migration-inventory.json`. Keep it until you're confident the migration succeeded; delete it afterward (it contains plaintext secrets):
  ```bash
  rm /tmp/doppler-migration-inventory.json
  ```
- If anything goes wrong mid-flight, the original sources are still intact until cleanup runs. The migrate phase is idempotent — re-run it freely.
- Convex deploy keys are not Doppler-managed secrets. The production key stays on the operator's machine (`CONVEX_PROD_DEPLOY_KEY` in `.env.local` or the shell); the deploy scripts pass it to Convex only for their own production calls. It must never be in Doppler or Vercel, where the running app can read it.
- This command does not touch `.gitignore` or commit anything. Local file changes are uncommitted; review with `git status` and commit when satisfied.
