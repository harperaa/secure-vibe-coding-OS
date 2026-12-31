#!/usr/bin/env node

/**
 * Automated Setup Script for Secure Vibe Coding OS
 *
 * Subcommands:
 *   init                - Create Clerk app, generate secrets, write .env.local
 *   convex-setup        - Login check, team selection, project creation (non-interactive)
 *   configure           - Set up webhook + Convex env vars (run after Convex setup)
 *   detect-port         - Find an available port starting from 3000
 *   write-install-summary - Write installation summary to docs/INSTALL.md
 *
 * All input comes from CLI arguments (no interactive prompts).
 * Designed to be called by the /install Claude Code command.
 *
 * Usage:
 *   node scripts/setup.mjs init --site-name="My App" --admin-email="me@example.com"
 *     (Clerk keys from the NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY / CLERK_SECRET_KEY env
 *      vars, else the keys already in Doppler dev / .env.local, else a new
 *      accountless app; --clerk-pk / --clerk-sk are optional overrides)
 *   node scripts/setup.mjs convex-setup --project-name="My App" [--team=team-slug]
 *   node scripts/setup.mjs configure --admin-email="me@example.com"
 *     (Clerk secret key resolved from CLERK_SECRET_KEY env var, Doppler dev
 *      config, or .env.local — pass --clerk-sk only as a last resort)
 *   node scripts/setup.mjs write-install-summary [--claim-url=...] [--accountless=true] [--completed-steps=...] [--manual-steps=...] [--modules-installed=...] [--modules-skipped=...]
 */

import { createClerkClient } from '@clerk/backend';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import {
  ensureCliInstalled as dopplerEnsureCli,
  ensureLoggedIn as dopplerEnsureLoggedIn,
  ensureProject as dopplerEnsureProject,
  setupRepoForConfig as dopplerSetupRepoForConfig,
  setSecrets as dopplerSetSecrets,
  downloadSecrets as dopplerDownloadSecrets,
  createServiceToken as dopplerCreateServiceToken,
  pushTokenToGithub as dopplerPushTokenToGithub,
  isDopplerEnabled as dopplerIsEnabled,
  getProjectName as dopplerGetProjectName,
  MIGRATED_MARKER_SUFFIX,
} from './lib/doppler.mjs';
import { resolveGithubRepo, isTemplateRepo } from './lib/github-repo.mjs';
import { convexEnvListWithValues } from './lib/convex-env-list.mjs';
import { devConvexEnv, envLocalProdKeyWarning } from './lib/convex-prod-key.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');
const ENV_FILE = path.join(ROOT_DIR, '.env.local');
const ENV_EXAMPLE = path.join(ROOT_DIR, '.env.example');

// ---------------------------------------------------------------------------
// Argument Parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {};
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--')) {
      const eqIndex = arg.indexOf('=');
      if (eqIndex !== -1) {
        args[arg.slice(2, eqIndex)] = arg.slice(eqIndex + 1);
      } else {
        args[arg.slice(2)] = 'true';
      }
    } else if (!args._cmd) {
      args._cmd = arg;
    }
  }
  return args;
}

/**
 * Split a comma-separated list where `\,` is an escaped literal comma.
 * Used by write-install-summary so items like "CSRF\, Session and …" stay intact.
 */
function splitEscapedCommaList(value) {
  if (!value) return [];
  const items = [];
  let current = '';
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\' && i + 1 < value.length && value[i + 1] === ',') {
      current += ',';
      i += 1;
      continue;
    }
    if (value[i] === ',') {
      if (current) items.push(current);
      current = '';
      continue;
    }
    current += value[i];
  }
  if (current) items.push(current);
  return items;
}

// ---------------------------------------------------------------------------
// .env.local Helpers
// ---------------------------------------------------------------------------

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return '';
  return fs.readFileSync(filePath, 'utf-8');
}

function getEnvValue(content, key) {
  const regex = new RegExp(`^${key}=(.*)$`, 'm');
  const match = content.match(regex);
  return match ? match[1] : null;
}

function writeEnvVar(filePath, key, value) {
  let content = readEnvFile(filePath);
  const regex = new RegExp(`^${key}=.*$`, 'm');
  const line = `${key}=${value}`;

  if (regex.test(content)) {
    content = content.replace(regex, line);
  } else {
    content = content.trimEnd() + '\n' + line + '\n';
  }
  fs.writeFileSync(filePath, content, 'utf-8');
}

function ensureEnvFile() {
  if (!fs.existsSync(ENV_FILE)) {
    if (fs.existsSync(ENV_EXAMPLE)) {
      fs.copyFileSync(ENV_EXAMPLE, ENV_FILE);
      console.log('Created .env.local from .env.example');
    } else {
      fs.writeFileSync(ENV_FILE, '', 'utf-8');
      console.log('Created empty .env.local');
    }
  }
}

// ---------------------------------------------------------------------------
// Secret Generation
// ---------------------------------------------------------------------------

function generateSecret() {
  return crypto.randomBytes(32).toString('base64url');
}

// Reject obviously-bad admin emails. We only block what's clearly wrong
// (empty, malformed, or known placeholder strings) — actual deliverability
// is verified later when Clerk sends the sign-in email.
function isValidAdminEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
  const blocked = ['example@example.com', 'admin@example.com', 'user@example.com', 'test@example.com'];
  return !blocked.includes(trimmed.toLowerCase());
}

// ---------------------------------------------------------------------------
// init Subcommand
// ---------------------------------------------------------------------------

async function runInit(args) {
  const siteName = args['site-name'];
  const adminEmail = args['admin-email'];
  // Clerk keys: flag, then env var; Step 4 below then falls back to the keys
  // already stored (Doppler dev in Doppler mode, .env.local otherwise).
  let clerkPk = args['clerk-pk'] || process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  let clerkSk = args['clerk-sk'] || process.env.CLERK_SECRET_KEY;

  if (!siteName || !adminEmail) {
    console.error(JSON.stringify({
      success: false,
      error: 'Missing required arguments: --site-name and --admin-email',
    }));
    process.exit(1);
  }

  if (!isValidAdminEmail(adminEmail)) {
    console.error(JSON.stringify({
      success: false,
      error: `Invalid --admin-email "${adminEmail}". Must be a real email; placeholders like example@example.com are not allowed.`,
    }));
    process.exit(1);
  }

  // Doppler mode is detected once at the start of init. If enabled, every value
  // we'd otherwise write to .env.local is collected into pendingDopplerValues
  // and pushed to Doppler `dev` in a single batch at the end of init. We never
  // touch .env.local in Doppler mode — its own header tells the user secrets
  // live in Doppler, and writing them locally would contradict that.
  const dopplerMode = dopplerIsEnabled();
  const pendingDopplerValues = {};

  function persistEnvVar(key, value) {
    if (dopplerMode) {
      pendingDopplerValues[key] = value;
    } else {
      writeEnvVar(ENV_FILE, key, value);
    }
  }

  const result = {
    success: true,
    steps: [],
    claimUrl: null,
    apiKeysUrl: null,
    envVarsSet: [],
    nextSteps: [],
  };

  // Re-running init must not replace a working setup: values already stored
  // (Doppler `dev` in Doppler mode, .env.local otherwise) are reused. A fresh
  // install has none, so everything is generated as before.
  let storedValues = {};
  if (dopplerMode) {
    // A failed read is NOT an empty config. Generating a new Clerk app and new
    // secrets on a transient Doppler error would overwrite the working ones
    // as soon as Doppler recovers, so stop instead. (A fresh, empty config
    // downloads fine and yields no app values.)
    try {
      storedValues = dopplerDownloadSecrets('dev');
    } catch (err) {
      console.error(JSON.stringify({
        success: false,
        step: 'read-existing',
        error: `Could not read the Doppler dev config, so existing values cannot be checked: ${err.message}`,
        hint: 'Nothing was changed. Check `doppler me` and your network, then re-run.',
      }));
      process.exit(1);
    }
  }
  function existingValue(key) {
    const val = dopplerMode ? storedValues[key] : getEnvValue(readEnvFile(ENV_FILE), key);
    return val && !val.includes('<') && !val.includes('your_') ? val : null;
  }

  // Step 1: Ensure .env.local exists (legacy mode only — Doppler mode never
  // writes secrets to .env.local; Convex CLI may create the file later for its
  // own deployment IDs, which is fine since those aren't secrets).
  if (!dopplerMode) {
    ensureEnvFile();
    result.steps.push('Ensured .env.local exists');

    // Step 1b: Clear Convex placeholder values so `npx convex dev` will prompt for fresh setup
    const placeholders = [
      { key: 'CONVEX_DEPLOYMENT', patterns: ['your_convex_deployment'] },
      { key: 'NEXT_PUBLIC_CONVEX_URL', patterns: ['your-convex-url', 'your_convex'] },
    ];
    for (const { key, patterns } of placeholders) {
      const val = getEnvValue(readEnvFile(ENV_FILE), key);
      if (val && patterns.some(p => val.includes(p))) {
        writeEnvVar(ENV_FILE, key, '');
        result.steps.push(`Cleared placeholder for ${key}`);
      }
    }
  }

  // Step 2: CSRF and Session secrets. Reuse existing ones in either mode so
  // re-running init is idempotent; generate only what is missing.
  const reusedSecrets = Boolean(existingValue('CSRF_SECRET') && existingValue('SESSION_SECRET'));
  const csrfSecret = existingValue('CSRF_SECRET') || generateSecret();
  const sessionSecret = existingValue('SESSION_SECRET') || generateSecret();

  persistEnvVar('CSRF_SECRET', csrfSecret);
  persistEnvVar('SESSION_SECRET', sessionSecret);
  result.steps.push(reusedSecrets ? 'Reused existing CSRF_SECRET and SESSION_SECRET' : 'Generated CSRF_SECRET and SESSION_SECRET');
  result.envVarsSet.push('CSRF_SECRET', 'SESSION_SECRET');

  // SECURITY_LOG_KEY gates convex/security.ts:logSecurityViolation. The Next.js
  // server sends it with every security-log write and Convex rejects anything
  // else, so it has to be the SAME value on both sides: persisted here for the
  // app, and mirrored into Convex env in Step 5 below.
  const existingLogKey = existingValue('SECURITY_LOG_KEY');
  const securityLogKey = existingLogKey || generateSecret();
  persistEnvVar('SECURITY_LOG_KEY', securityLogKey);
  result.steps.push(existingLogKey ? 'Reused existing SECURITY_LOG_KEY' : 'Generated SECURITY_LOG_KEY');
  result.envVarsSet.push('SECURITY_LOG_KEY');

  // Step 3: Site name
  persistEnvVar('NEXT_PUBLIC_SITE_NAME', siteName);
  result.steps.push(`Set NEXT_PUBLIC_SITE_NAME=${siteName}`);
  result.envVarsSet.push('NEXT_PUBLIC_SITE_NAME');

  // Step 4: Clerk keys - use provided, else reuse the app already configured,
  // else create an accountless app. Creating a new app on every re-run would
  // orphan the existing users, JWT template and webhook. To force a new app,
  // remove NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY first.
  let accountless = false;
  let reusedClerk = false;
  if ((!clerkPk || !clerkSk) && existingValue('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY') && existingValue('CLERK_SECRET_KEY')) {
    clerkPk = existingValue('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY');
    clerkSk = existingValue('CLERK_SECRET_KEY');
    reusedClerk = true;
    result.reusedClerk = true;
    result.steps.push('Reused existing Clerk application (keys already configured)');
    // Reusing the keys doesn't mean the app was claimed. Carry the claim link
    // from the previous install summary forward so a re-run can't lose it.
    const summaryPath = path.join(ROOT_DIR, 'docs', 'INSTALL.md');
    if (fs.existsSync(summaryPath)) {
      const prior = fs.readFileSync(summaryPath, 'utf-8').match(/^Visit: (https:\/\/\S+)$/m);
      if (prior) result.claimUrl = prior[1];
    }
  }
  if (!clerkPk || !clerkSk) {
    console.log('No Clerk keys provided, creating accountless application...');
    try {
      const clerkClient = createClerkClient({ secretKey: '' });
      const app = await clerkClient.__experimental_accountlessApplications.createAccountlessApplication();
      clerkPk = app.publishableKey;
      clerkSk = app.secretKey;
      result.claimUrl = app.claimUrl;
      result.apiKeysUrl = app.apiKeysUrl;
      accountless = true;
      result.steps.push('Created Clerk accountless application');
    } catch (err) {
      console.error(JSON.stringify({
        success: false,
        error: `Failed to create accountless application: ${err.message}`,
        hint: 'You may need to set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY (env, Doppler dev or .env.local), or pass --clerk-pk and --clerk-sk, instead',
      }));
      process.exit(1);
    }
  } else if (!reusedClerk) {
    result.steps.push('Using provided Clerk API keys');
  }

  persistEnvVar('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', clerkPk);
  persistEnvVar('CLERK_SECRET_KEY', clerkSk);
  result.envVarsSet.push('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY');

  // Step 5: Get Frontend API URL and create JWT template
  const clerk = createClerkClient({ secretKey: clerkSk });

  // Get the frontend API URL from domains
  let frontendApiUrl;
  try {
    // Clerk's publishable key contains the frontend API as base64
    // Format: pk_test_<base64-encoded-frontend-api-minus-.accounts.dev>
    const pkParts = clerkPk.split('_');
    const encoded = pkParts[pkParts.length - 1];
    // Remove any trailing characters and decode
    const decoded = Buffer.from(encoded, 'base64').toString('utf-8');
    // The decoded value ends with '$' - remove it, then append .accounts.dev if needed
    const cleanDomain = decoded.replace(/\$$/, '');
    if (cleanDomain.includes('.clerk.accounts.')) {
      frontendApiUrl = `https://${cleanDomain}`;
    } else {
      frontendApiUrl = `https://${cleanDomain}.clerk.accounts.dev`;
    }
    result.steps.push(`Derived Frontend API URL: ${frontendApiUrl}`);
  } catch (err) {
    // Fallback: try domains.list()
    try {
      const domains = await clerk.domains.list();
      const primary = domains.data?.find(d => d.isPrimary) || domains.data?.[0];
      if (primary) {
        frontendApiUrl = `https://${primary.name}`;
        result.steps.push(`Got Frontend API URL from domains: ${frontendApiUrl}`);
      }
    } catch (domainErr) {
      result.steps.push(`Warning: Could not determine Frontend API URL: ${err.message}`);
    }
  }

  if (frontendApiUrl) {
    persistEnvVar('NEXT_PUBLIC_CLERK_FRONTEND_API_URL', frontendApiUrl);
    result.envVarsSet.push('NEXT_PUBLIC_CLERK_FRONTEND_API_URL');
    // Official Convex/Clerk issuer env name — same value as Frontend API URL.
    // auth.config.ts prefers this, with FRONTEND_API_URL as fallback.
    persistEnvVar('CLERK_JWT_ISSUER_DOMAIN', frontendApiUrl);
    result.envVarsSet.push('CLERK_JWT_ISSUER_DOMAIN');
  }

  // Step 6: Create JWT template for Convex (idempotent).
  // Lifetime 300s (5m): long enough that a client is never left without a valid
  // template token mid-request (the failure mode of Clerk's 60s default, which
  // surfaced as intermittent "User is not authenticated" on Convex mutations),
  // while keeping the window in which a stolen token stays usable short. Convex
  // refreshes well before expiry, so raising this further buys nothing and only
  // widens that window.
  const CONVEX_JWT_LIFETIME_SEC = 300;
  try {
    const existingTemplates = await clerk.jwtTemplates.list();
    const convexTemplate = existingTemplates.data?.find(
      t => t.name?.toLowerCase() === 'convex'
    );

    if (convexTemplate) {
      // Converge to the configured lifetime in BOTH directions. A `<` test here
      // would only ever raise it, so lowering the constant would silently skip
      // every template already provisioned at the older, longer value.
      const needsUpdate =
        Number(convexTemplate.lifetime) !== CONVEX_JWT_LIFETIME_SEC ||
        convexTemplate.claims?.aud !== 'convex';
      if (needsUpdate) {
        await clerk.jwtTemplates.update({
          templateId: convexTemplate.id,
          name: 'convex',
          claims: { aud: 'convex' },
          lifetime: CONVEX_JWT_LIFETIME_SEC,
        });
        result.steps.push(
          `Updated JWT template "convex" (lifetime ${CONVEX_JWT_LIFETIME_SEC}s)`
        );
      } else {
        result.steps.push('JWT template "convex" already exists, skipping');
      }
    } else {
      await clerk.jwtTemplates.create({
        name: 'convex',
        claims: { aud: 'convex' },
        lifetime: CONVEX_JWT_LIFETIME_SEC,
      });
      result.steps.push(
        `Created JWT template "convex" (lifetime ${CONVEX_JWT_LIFETIME_SEC}s)`
      );
    }
  } catch (err) {
    result.steps.push(`Warning: JWT template creation failed: ${err.message}. You may need to create it manually in Clerk Dashboard > JWT Templates > convex`);
  }

  // Step 7: Set redirect URLs
  const redirectVars = {
    'NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL': '/dashboard',
    'NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL': '/dashboard',
    'NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL': '/dashboard',
    'NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL': '/dashboard',
  };
  for (const [key, value] of Object.entries(redirectVars)) {
    persistEnvVar(key, value);
    result.envVarsSet.push(key);
  }
  result.steps.push('Set Clerk redirect URLs');

  // Step 8 (Doppler mode only): flush all collected values to Doppler `dev`.
  // No values were written to .env.local above — Doppler is the only store.
  // Convex outputs (CONVEX_DEPLOYMENT, NEXT_PUBLIC_CONVEX_URL) come later from
  // `npx convex dev` and are synced via `doppler-sync-env-local`.
  if (dopplerMode) {
    try {
      dopplerSetSecrets(pendingDopplerValues, 'dev');
      result.steps.push(`Pushed ${Object.keys(pendingDopplerValues).length} secrets to Doppler dev config (no .env.local written)`);
    } catch (err) {
      result.steps.push(`Warning: Doppler push failed: ${err.message}`);
    }
  }

  // Build next steps
  if (accountless) {
    result.nextSteps.push(`Claim your Clerk app at: ${result.claimUrl}`);
  }
  result.nextSteps.push('Run: npx convex dev --once (to set up Convex project)');
  if (dopplerIsEnabled()) {
    result.nextSteps.push('Run: node scripts/setup.mjs doppler-sync-env-local (push Convex outputs to Doppler)');
  }
  result.nextSteps.push('Run: node scripts/setup.mjs configure --admin-email=<email> (Clerk secret key is picked up from Doppler/.env.local automatically)');

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// Convex push helpers
// ---------------------------------------------------------------------------

/**
 * Is the Convex deployment actually serving our functions?
 *
 * `npx convex dev --once` can exit non-zero (or even zero) without the
 * functions landing, so exit codes are not evidence. This asks the deployment
 * what it is actually serving and looks for a module we know we ship.
 *
 * Returns true only on a positive answer — any error means "cannot confirm",
 * which callers must treat as not-deployed.
 */
function convexFunctionsLive({ prod = false } = {}) {
  try {
    const out = execSync(`npx convex function-spec${prod ? ' --prod' : ''}`, {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 60000,
      // Check the same (development) deployment the dev push used.
      ...(prod ? {} : { env: devConvexEnv() }),
    });
    const spec = JSON.parse(out);
    return (
      Array.isArray(spec.functions) &&
      spec.functions.some(
        (f) => typeof f?.identifier === 'string' && f.identifier.startsWith('users.js:')
      )
    );
  } catch {
    return false;
  }
}

/**
 * Push functions + auth.config.ts to Convex, then PROVE it worked.
 *
 * Why this exists: convex/auth.config.ts reads CLERK_JWT_ISSUER_DOMAIN (preferred)
 * or NEXT_PUBLIC_CLERK_FRONTEND_API_URL from Convex's env store, and Convex
 * evaluates that file at PUSH time — not per request. Convex's docs are
 * explicit: "You must run `npx convex dev` or `npx convex deploy` after adding
 * a new provider to sync the configuration to your backend." So setting the
 * env var alone never activates Clerk; something has to push afterwards.
 *
 * Returns { ok, step, detail }. Callers decide how loudly to fail.
 */
function pushConvexAndVerify({ prod = false } = {}) {
  const cmd = prod ? 'npx convex deploy' : 'npx convex dev --once';
  // A production deploy key in .env.local would turn this dev push into a
  // production push (the Convex CLI loads .env.local). Refuse; never move it.
  const prodKeyWarning = prod ? null : envLocalProdKeyWarning(ROOT_DIR);
  if (prodKeyWarning) return { ok: false, detail: prodKeyWarning };
  let detail = '';
  try {
    execSync(cmd, {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 180000,
      ...(prod ? {} : { env: devConvexEnv() }),
    });
  } catch (err) {
    detail = ((err.stdout || '') + (err.stderr || '') + (err.message || ''))
      .trim()
      .substring(0, 800);
  }
  // Verify regardless of exit code — a non-zero exit with a successful push is
  // common (typecheck warnings), and so is a zero exit with nothing deployed.
  if (convexFunctionsLive({ prod })) {
    return { ok: true, step: `Pushed Convex functions and auth.config.ts via \`${cmd}\` (verified live)` };
  }
  return {
    ok: false,
    detail: detail || `\`${cmd}\` reported success but no functions are being served.`,
  };
}

// ---------------------------------------------------------------------------
// configure Subcommand
// ---------------------------------------------------------------------------

async function runConfigure(args) {
  const adminEmail = args['admin-email'];
  const envContent = readEnvFile(ENV_FILE);

  // Resolve the Clerk secret key without requiring it on the command line
  // (passing secrets as CLI arguments leaks them into process args / shell
  // history): --clerk-sk flag → CLERK_SECRET_KEY env var (e.g. `doppler run --`)
  // → Doppler `dev` config → .env.local (legacy mode).
  let clerkSk = args['clerk-sk'] || process.env.CLERK_SECRET_KEY;
  let dopplerSecrets = null;
  let dopplerReadError = null;
  if (dopplerIsEnabled()) {
    try {
      dopplerSecrets = dopplerDownloadSecrets('dev');
      if (!clerkSk) clerkSk = dopplerSecrets?.CLERK_SECRET_KEY;
    } catch (err) {
      dopplerReadError = err.message;
    }
  }
  if (!clerkSk) clerkSk = getEnvValue(envContent, 'CLERK_SECRET_KEY');

  if (!clerkSk || !adminEmail) {
    console.error(JSON.stringify({
      success: false,
      error: 'Missing required arguments: --admin-email, and a Clerk secret key (from the CLERK_SECRET_KEY env var, Doppler dev config, .env.local, or --clerk-sk)',
    }));
    process.exit(1);
  }

  if (!isValidAdminEmail(adminEmail)) {
    console.error(JSON.stringify({
      success: false,
      error: `Invalid --admin-email "${adminEmail}". Must be a real email; placeholders like example@example.com are not allowed.`,
    }));
    process.exit(1);
  }

  const result = {
    success: true,
    steps: [],
    convexEnvVarsSet: [],
    manualSteps: [],
  };

  // Step 1: Read NEXT_PUBLIC_CONVEX_URL. Convex CLI always writes this to
  // .env.local, even in Doppler mode, so .env.local is authoritative for it.
  const convexUrl = getEnvValue(envContent, 'NEXT_PUBLIC_CONVEX_URL');

  if (!convexUrl || convexUrl.includes('your-convex')) {
    console.error(JSON.stringify({
      success: false,
      error: 'NEXT_PUBLIC_CONVEX_URL not found in .env.local. Run "npx convex dev --once" first.',
    }));
    process.exit(1);
  }

  // Step 2: Derive HTTP Actions URL
  const httpActionsUrl = convexUrl.replace('.convex.cloud', '.convex.site');
  const webhookEndpointUrl = `${httpActionsUrl}/clerk-users-webhook`;
  result.steps.push(`Derived webhook endpoint URL: ${webhookEndpointUrl}`);

  // Step 3: Get Frontend API URL. In Doppler mode this lives in Doppler, not
  // .env.local (init pushed it straight to Doppler `dev`). Fall back to .env.local
  // for legacy mode. Reuses the secrets already downloaded during key resolution.
  let frontendApiUrl;
  if (dopplerIsEnabled()) {
    frontendApiUrl = dopplerSecrets?.NEXT_PUBLIC_CLERK_FRONTEND_API_URL;
    if (dopplerReadError) {
      result.steps.push(`Warning: could not read NEXT_PUBLIC_CLERK_FRONTEND_API_URL from Doppler: ${dopplerReadError}`);
    }
  } else {
    frontendApiUrl = getEnvValue(envContent, 'NEXT_PUBLIC_CLERK_FRONTEND_API_URL');
  }

  // Step 4: Create webhook endpoint via Svix
  const clerk = createClerkClient({ secretKey: clerkSk });
  let webhookSecret = null;

  // The full Svix flow, restartable. Clerk's Svix one-time tokens are single-use,
  // so every retry must begin again at generateSvixAuthURL() for a fresh token.
  async function createWebhookViaSvix(steps) {
    // Get one-time token from Clerk's Svix auth URL
    const svixAuth = await clerk.webhooks.generateSvixAuthURL();
    const svixUrl = svixAuth.svix_url;
    const keyMatch = svixUrl.match(/key=([^&]+)/);
    if (!keyMatch) throw new Error('Could not extract key from Svix auth URL');

    const decoded = JSON.parse(Buffer.from(keyMatch[1], 'base64').toString('utf-8'));
    const { appId, oneTimeToken, region } = decoded;
    const svixBaseUrl = region === 'eu' ? 'https://api.eu.svix.com' : 'https://api.svix.com';

    // Exchange one-time token for a real Svix API token
    const tokenResp = await fetch(`${svixBaseUrl}/api/v1/auth/one-time-token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oneTimeToken, appId }),
    });
    if (!tokenResp.ok) {
      throw new Error(`Svix token exchange failed: ${tokenResp.status} ${await tokenResp.text()}`);
    }
    const { token: svixToken } = await tokenResp.json();
    steps.push('Exchanged Svix one-time token for API token');

    // Create Svix client with the real API token
    const { Svix } = await import('svix');
    const svix = new Svix(svixToken, { serverUrl: svixBaseUrl });

    // Check for existing endpoint with same URL (idempotent)
    const existing = await svix.endpoint.list(appId);
    const existingEp = existing.data?.find(ep => ep.url === webhookEndpointUrl);

    let endpointId;
    if (existingEp) {
      endpointId = existingEp.id;
      steps.push('Webhook endpoint already exists, reusing');
    } else {
      const endpoint = await svix.endpoint.create(appId, {
        url: webhookEndpointUrl,
        description: 'Convex clerk-users-webhook',
        // svix 2 renamed filterTypes to eventTypes and silently drops the old key.
        eventTypes: [
          'user.created',
          'user.updated',
          'user.deleted',
          'paymentAttempt.updated',
        ],
      });
      endpointId = endpoint.id;
      steps.push('Created webhook endpoint via Svix');
    }

    // Get the webhook signing secret
    const secret = await svix.endpoint.getSecret(appId, endpointId);
    return secret.key;
  }

  // When the Svix app was created a moment ago (fresh install), Clerk can
  // reject generateSvixAuthURL() with 400 Bad Request until the app has
  // propagated. Observed in the field; the identical call succeeds seconds
  // later. Retry with increasing delays before falling back to manual steps.
  const retryDelaysMs = [0, 2000, 5000, 10000];

  try {
    // Ensure Svix app exists for this Clerk instance
    try {
      await clerk.webhooks.createSvixApp();
      result.steps.push('Created Svix app for Clerk webhooks');
    } catch {
      // Already exists is expected — continue
      result.steps.push('Svix app already configured');
    }

    let lastErr = null;
    for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
      if (retryDelaysMs[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
        result.steps.push(`Retrying webhook creation (attempt ${attempt + 1}/${retryDelaysMs.length})...`);
      }
      // Collect per-attempt progress separately so a failed attempt doesn't
      // leave misleading half-done entries in the final step list.
      const attemptSteps = [];
      try {
        webhookSecret = await createWebhookViaSvix(attemptSteps);
        result.steps.push(...attemptSteps);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastErr) throw lastErr;

    result.steps.push('Retrieved webhook signing secret');
  } catch (err) {
    result.steps.push(`Webhook creation failed after ${retryDelaysMs.length} attempts: ${err.message}`);
    result.manualSteps.push(
      'Create webhook manually in Clerk Dashboard:',
      `  1. Go to Clerk Dashboard > Configure > Webhooks > Add Endpoint`,
      `  2. Endpoint URL: ${webhookEndpointUrl}`,
      `  3. Subscribe to events: user.created, user.updated, user.deleted, paymentAttempt.updated`,
      `  4. Click Create, copy the Signing Secret (whsec_...)`,
      `  5. Run: npx convex env set CLERK_WEBHOOK_SECRET`,
      `     and paste the signing secret (whsec_...) when it asks for the value`,
    );
  }

  // Step 5: Set Convex env vars
  const convexVarsToSet = {};

  if (webhookSecret) {
    convexVarsToSet['CLERK_WEBHOOK_SECRET'] = webhookSecret;
  }
  if (frontendApiUrl && !frontendApiUrl.includes('your-clerk')) {
    convexVarsToSet['NEXT_PUBLIC_CLERK_FRONTEND_API_URL'] = frontendApiUrl;
    // Mirror under the official Convex/Clerk docs name as well so auth.config.ts
    // has a reliable issuer even if only one of the names is read at push time.
    convexVarsToSet['CLERK_JWT_ISSUER_DOMAIN'] = frontendApiUrl;
  }
  convexVarsToSet['ADMIN_EMAIL'] = adminEmail;

  // SECURITY_LOG_KEY was minted by `init` and persisted to Doppler dev or
  // .env.local. Mirror that exact value into Convex; never mint a new one here,
  // or the app and Convex would hold different keys and every security-log
  // write would be rejected.
  const securityLogKey =
    dopplerSecrets?.SECURITY_LOG_KEY || getEnvValue(envContent, 'SECURITY_LOG_KEY');
  if (securityLogKey && !securityLogKey.includes('<')) {
    convexVarsToSet['SECURITY_LOG_KEY'] = securityLogKey;
  } else {
    result.manualSteps.push(
      'SECURITY_LOG_KEY was not found (run `node scripts/setup.mjs init` first). Generate one with `node -p "require(\'crypto\').randomBytes(32).toString(\'base64url\')"`, store it where the app reads secrets (Doppler dev or .env.local), then `npx convex env set SECURITY_LOG_KEY <value>`.'
    );
  }

  // In Doppler mode: push the values to Doppler dev first, then run the sync
  // script so Doppler is the source of truth and Convex's env mirrors it.
  if (dopplerIsEnabled()) {
    let dopplerPushed = false;
    try {
      dopplerSetSecrets(convexVarsToSet, 'dev');
      result.steps.push(`Mirrored Convex-bound secrets to Doppler dev config`);
      dopplerPushed = true;
    } catch (err) {
      // Surface this as a hard failure rather than a Warning. If Doppler did
      // not receive the values, the downstream sync to Convex will silently
      // see "nothing to do" and the install would otherwise complete looking
      // healthy while Convex env stays empty.
      result.steps.push(`Doppler mirror failed: ${err.message}`);
      result.manualSteps.push(
        `Push the Convex-bound secrets to Doppler dev manually, then run \`node scripts/sync-convex-env.mjs --config=dev\`. Keys: ${Object.keys(convexVarsToSet).join(', ')}`
      );
    }
    if (dopplerPushed) {
      const sync = spawnSync('node', ['scripts/sync-convex-env.mjs', '--config=dev'], {
        cwd: ROOT_DIR,
        encoding: 'utf-8',
        stdio: 'pipe',
      });
      if (sync.status === 0) {
        const last = (sync.stdout || '').trim().split('\n').pop();
        result.steps.push(`Synced Convex env via Doppler: ${last}`);
        // sync-convex-env.mjs verifies its own work and exits non-zero on
        // mismatch, so a 0 exit means every key in `desired` now lives in
        // Convex with the right value.
        result.convexEnvVarsSet = Object.keys(convexVarsToSet);
      } else {
        result.steps.push(`Convex sync failed: ${(sync.stderr || sync.stdout || '').trim()}`);
        result.manualSteps.push(
          'Run `node scripts/sync-convex-env.mjs --config=dev` after fixing the error.'
        );
      }
    }
  } else {
    for (const [key, value] of Object.entries(convexVarsToSet)) {
      try {
        execFileSync('npx', ['convex', 'env', 'set', key], {
          cwd: ROOT_DIR,
          input: String(value),
          stdio: 'pipe',
          timeout: 30000,
        });
        result.convexEnvVarsSet.push(key);
        result.steps.push(`Set Convex env var: ${key}`);
      } catch (err) {
        result.steps.push(`Failed to set Convex env var ${key}: ${err.message}`);
        result.manualSteps.push(
          `Set ${key} in Convex Dashboard > Settings > Environment Variables`
        );
      }
    }
  }

  // Build remaining manual steps
  if (result.manualSteps.length === 0) {
    result.steps.push('All Convex environment variables set successfully');
  }

  // Re-push Convex AFTER the env vars above are set.
  //
  // Install order is: convex-setup (pushes functions) -> configure (sets
  // CLERK_JWT_ISSUER_DOMAIN / NEXT_PUBLIC_CLERK_FRONTEND_API_URL on the
  // deployment). auth.config.ts reads those for the Clerk JWT issuer domain,
  // and Convex evaluates auth.config at PUSH time, so the earlier push baked
  // `domain: undefined` and registered zero providers. Setting the env var
  // alone does not fix that.
  //
  // Without this re-push, a user who installs and deploys to Vercel without
  // ever running local `convex dev` gets, on first login / first authenticated
  // mutation:
  //   "No auth provider found matching the given token (no providers configured)"
  //   or Convex identity null → "User is not authenticated"
  // and it only "fixes itself" once they start the local Convex dev server,
  // because that is what finally pushes.
  //
  // This also doubles as a retry: if convex-setup's initial push failed, this
  // is the second chance, now with the env vars in place.
  if (result.convexEnvVarsSet.length > 0) {
    const push = pushConvexAndVerify();
    if (push.ok) {
      result.steps.push(push.step);
    } else {
      result.success = false;
      result.error = 'convex_push_failed';
      result.detail = push.detail;
      result.steps.push(`Convex re-push after env set failed: ${push.detail}`);
      result.manualSteps.push(
        'Run `npx convex dev --once` (or `npm run convex:doppler`) so auth.config.ts ' +
          'picks up CLERK_JWT_ISSUER_DOMAIN / NEXT_PUBLIC_CLERK_FRONTEND_API_URL. ' +
          'Until this succeeds, login and authenticated mutations fail ' +
          '("no auth provider" or "User is not authenticated").'
      );
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// convex-setup helpers
// ---------------------------------------------------------------------------

/**
 * The Clerk issuer `init` stored, wherever this install keeps its values.
 * Same order `configure` uses for the Clerk secret key: env var (e.g.
 * `doppler run --`), then Doppler dev, then .env.local. In Doppler mode
 * .env.local holds no Clerk values, so reading only the file finds nothing.
 */
function resolveClerkIssuer(envContent, steps) {
  const keys = ['CLERK_JWT_ISSUER_DOMAIN', 'NEXT_PUBLIC_CLERK_FRONTEND_API_URL'];
  const pick = (get) => keys.map(get).find((v) => v && !v.includes('your-clerk'));

  let issuer = pick((key) => process.env[key]);
  if (!issuer && dopplerIsEnabled()) {
    try {
      const secrets = dopplerDownloadSecrets('dev');
      issuer = pick((key) => secrets?.[key]);
    } catch (err) {
      steps.push(`Warning: could not read the Clerk issuer from Doppler: ${err.message}`);
    }
  }
  return issuer || pick((key) => getEnvValue(envContent, key));
}

/**
 * Set the local site URL if nothing is there yet. In Doppler mode this goes
 * straight to Doppler; in legacy mode it lands in .env.local like the other
 * values.
 */
function ensureLocalSiteUrl(steps) {
  const isSet = (value) => Boolean(value) && !value.includes('your_');
  if (isSet(getEnvValue(readEnvFile(ENV_FILE), 'NEXT_PUBLIC_SITE_URL'))) return;

  if (dopplerIsEnabled()) {
    try {
      if (isSet(dopplerDownloadSecrets('dev')?.NEXT_PUBLIC_SITE_URL)) return;
      dopplerSetSecrets({ NEXT_PUBLIC_SITE_URL: 'http://localhost:3000' }, 'dev');
      steps.push('Pushed NEXT_PUBLIC_SITE_URL=http://localhost:3000 to Doppler dev');
    } catch (err) {
      steps.push(`Warning: Doppler push for NEXT_PUBLIC_SITE_URL failed: ${err.message}`);
    }
  } else {
    writeEnvVar(ENV_FILE, 'NEXT_PUBLIC_SITE_URL', 'http://localhost:3000');
    steps.push('Set NEXT_PUBLIC_SITE_URL=http://localhost:3000');
  }
}

// ---------------------------------------------------------------------------
// convex-setup Subcommand
// ---------------------------------------------------------------------------

async function runConvexSetup(args) {
  const projectName = args['project-name'];
  const teamSlug = args['team'];

  if (!projectName) {
    console.error(JSON.stringify({
      success: false,
      error: 'Missing required argument: --project-name',
    }));
    process.exit(1);
  }

  const result = {
    success: false,
    steps: [],
  };

  // Step 1: Check if already configured with valid deployment
  const envContent = readEnvFile(ENV_FILE);
  const deployment = getEnvValue(envContent, 'CONVEX_DEPLOYMENT');
  const convexUrl = getEnvValue(envContent, 'NEXT_PUBLIC_CONVEX_URL');

  if (deployment && !deployment.includes('your_') && deployment !== '' &&
      convexUrl && !convexUrl.includes('your_') && convexUrl !== '') {
    // Already configured — try syncing
    try {
      execSync('npx convex dev --once', {
        cwd: ROOT_DIR,
        stdio: 'pipe',
        timeout: 120000,
      });
      result.success = true;
      result.alreadyConfigured = true;
      result.steps.push('Convex already configured, synced successfully');
      result.deployment = deployment;
      result.url = convexUrl;
      // Doppler dev still needs the site URL when a re-run lands here.
      if (dopplerIsEnabled()) ensureLocalSiteUrl(result.steps);
      console.log(JSON.stringify(result, null, 2));
      return;
    } catch {
      // Config exists but sync failed — fall through to fresh setup
      result.steps.push('Existing configuration found but sync failed, proceeding with setup');
    }
  }

  // Step 2: Check login status
  let loginOutput = '';
  try {
    loginOutput = execSync('npx convex login status 2>&1', {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      timeout: 15000,
    });
  } catch (err) {
    loginOutput = (err.stdout || '') + (err.stderr || '');
  }

  const isLoggedIn = loginOutput.includes('Logged in');

  if (!isLoggedIn) {
    console.log(JSON.stringify({
      success: false,
      needsLogin: true,
      message: 'Not logged in to Convex. Run the login command first.',
    }));
    return;
  }

  result.steps.push('Convex login verified');

  // Step 3: Parse teams from login status output
  const teams = [];
  const teamRegex = /^\s+-\s+(.+?)\s+\(([^)]+)\)\s*$/gm;
  let match;
  while ((match = teamRegex.exec(loginOutput)) !== null) {
    teams.push({ name: match[1], slug: match[2] });
  }

  if (teams.length === 0) {
    console.log(JSON.stringify({
      success: false,
      error: 'No Convex teams found. Create a team at https://dashboard.convex.dev first.',
    }));
    return;
  }

  // Step 4: Select team
  const selectedTeam = teamSlug || (teams.length === 1 ? teams[0].slug : null);

  if (!selectedTeam) {
    console.log(JSON.stringify({
      success: false,
      needsTeamSelection: true,
      teams,
      message: 'Multiple teams found. Specify which team with --team=SLUG.',
    }));
    return;
  }

  result.steps.push(`Selected team: ${selectedTeam}`);

  // Step 5: Derive project slug from project name
  const projectSlug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 40);

  result.steps.push(`Project slug: ${projectSlug}`);

  // Step 6: Clear any stale/empty Convex values before configure=new
  for (const key of ['CONVEX_DEPLOYMENT', 'NEXT_PUBLIC_CONVEX_URL']) {
    const val = getEnvValue(readEnvFile(ENV_FILE), key);
    if (val === '' || (val && val.includes('your_'))) {
      writeEnvVar(ENV_FILE, key, '');
    }
  }

  // Step 7: Create project via Convex CLI (non-interactive)
  try {
    const cmd = [
      'npx convex dev --once',
      `--configure=new`,
      `--team="${selectedTeam}"`,
      `--project="${projectSlug}"`,
      `--dev-deployment=cloud`,
    ].join(' ');

    const output = execSync(cmd, {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 120000,
    });
    result.steps.push('Convex project created and functions deployed');

    if (output) {
      // Capture any useful info from output
      const lines = output.split('\n').filter(l => l.trim());
      if (lines.length > 0) {
        result.steps.push(`CLI output: ${lines.slice(-3).join(' | ')}`);
      }
    }
  } catch (err) {
    // The Convex CLI may exit non-zero but still succeed in creating the project
    // and writing to .env.local (e.g. due to warnings or typecheck issues).
    // Check .env.local before reporting failure.
    const errOutput = ((err.stdout || '') + (err.stderr || '')).trim();
    const fallbackEnv = readEnvFile(ENV_FILE);
    const fallbackDeployment = getEnvValue(fallbackEnv, 'CONVEX_DEPLOYMENT');
    const fallbackUrl = getEnvValue(fallbackEnv, 'NEXT_PUBLIC_CONVEX_URL');

    if (fallbackDeployment && fallbackDeployment !== '' && !fallbackDeployment.includes('your_') &&
        fallbackUrl && fallbackUrl !== '' && !fallbackUrl.includes('your_')) {
      // The project exists and .env.local was written — but that only proves the
      // project was CREATED, not that functions were PUSHED. Those are separate
      // things, and treating the first as proof of the second is how a install
      // ends with a Vercel site talking to an empty Convex backend.
      // Ask the deployment what it is actually serving.
      if (convexFunctionsLive()) {
        result.steps.push('Convex CLI exited with warnings but project was created and functions verified live');
      } else {
        // On a brand-new project the first push always fails: auth.config.ts
        // reads CLERK_JWT_ISSUER_DOMAIN from the deployment's env, which is
        // empty until `configure` runs. init already stored the issuer (in
        // Doppler dev or .env.local), so mirror it now and the retry below
        // succeeds instead of reporting an error that Phase 5 would have
        // healed anyway.
        const issuer = resolveClerkIssuer(fallbackEnv, result.steps);
        if (issuer) {
          for (const key of ['CLERK_JWT_ISSUER_DOMAIN', 'NEXT_PUBLIC_CLERK_FRONTEND_API_URL']) {
            try {
              execFileSync('npx', ['convex', 'env', 'set', key], {
                cwd: ROOT_DIR,
                input: String(issuer),
                stdio: 'pipe',
                timeout: 30000,
              });
              result.steps.push(`Set Convex env var ${key} so auth.config.ts can be pushed`);
            } catch (envErr) {
              result.steps.push(`Could not set ${key} before retry: ${envErr.message}`);
            }
          }
        }
        result.steps.push('Convex project created, but no functions are being served — retrying push');
        const retry = pushConvexAndVerify();
        if (retry.ok) {
          result.steps.push(retry.step);
        } else {
          console.log(JSON.stringify({
            success: false,
            error: 'convex_functions_not_deployed',
            detail: (errOutput || retry.detail).substring(0, 1000),
            hint: 'The Convex project exists but its functions were never pushed. Run: npx convex dev --once',
            steps: result.steps,
          }));
          return;
        }
      }
    } else {
      console.log(JSON.stringify({
        success: false,
        error: `Convex project creation failed`,
        detail: errOutput.substring(0, 1000),
        hint: 'Try running manually: npx convex dev --once',
        steps: result.steps,
      }));
      return;
    }
  }

  // Step 8: Verify .env.local was updated
  const updatedEnv = readEnvFile(ENV_FILE);
  const newDeployment = getEnvValue(updatedEnv, 'CONVEX_DEPLOYMENT');
  const newUrl = getEnvValue(updatedEnv, 'NEXT_PUBLIC_CONVEX_URL');

  if (!newDeployment || newDeployment === '' || !newUrl || newUrl === '') {
    console.log(JSON.stringify({
      success: false,
      error: 'Convex CLI ran but .env.local was not updated with deployment info',
      hint: 'Check .env.local manually or re-run: npx convex dev --once',
      steps: result.steps,
    }));
    return;
  }

  result.success = true;
  result.deployment = newDeployment;
  result.url = newUrl;
  result.steps.push(`Deployment: ${newDeployment}`);
  result.steps.push(`URL: ${newUrl}`);

  ensureLocalSiteUrl(result.steps);

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// detect-port Subcommand
// ---------------------------------------------------------------------------

import net from 'node:net';

function checkPort(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close();
      resolve(true);
    });
    server.listen(port, '127.0.0.1');
  });
}

async function runDetectPort() {
  let port = 3000;
  while (!(await checkPort(port))) {
    port++;
  }
  console.log(JSON.stringify({ port, url: `http://localhost:${port}` }));
}

// ---------------------------------------------------------------------------
// write-install-summary Subcommand
// ---------------------------------------------------------------------------

async function runWriteInstallSummary(args) {
  const claimUrl = args['claim-url'] || '';
  const accountless = args['accountless'] === 'true';

  const completedSteps = splitEscapedCommaList(args['completed-steps'] || '');
  const manualSteps = splitEscapedCommaList(args['manual-steps'] || '');
  const modulesInstalled = splitEscapedCommaList(args['modules-installed'] || '');
  const modulesSkipped = splitEscapedCommaList(args['modules-skipped'] || '');

  const lines = [
    `# Installation Complete!`,
    ``,
    `## Automated Steps`,
    ``,
  ];

  for (const step of completedSteps) {
    lines.push(`- ${step}`);
  }

  if (claimUrl && accountless) {
    lines.push(``);
    lines.push(`## Claim Your Clerk App`);
    lines.push(``);
    lines.push(`Visit: ${claimUrl}`);
    lines.push(``);
    lines.push(`Click the **Claim** button to create your Clerk account — then skip the remaining`);
    lines.push(`setup steps on that page, as the installer has already configured everything for you.`);
    lines.push(`Refresh the page after claiming to access your Clerk dashboard.`);
  }

  if (manualSteps.length > 0) {
    lines.push(``);
    lines.push(`## Remaining Manual Steps`);
    lines.push(``);
    for (const step of manualSteps) {
      lines.push(`- [ ] ${step}`);
    }
  }

  if (modulesInstalled.length > 0 || modulesSkipped.length > 0) {
    lines.push(``);
    lines.push(`## Content Modules`);
    lines.push(``);
    for (const name of modulesInstalled) {
      lines.push(`- [x] ${name}`);
    }
    for (const name of modulesSkipped) {
      lines.push(`- [ ] ${name} — install anytime with \`/add-module ${name}\``);
    }
    if (modulesInstalled.length === 0) {
      lines.push(``);
      lines.push(`Minimal site installed — login homepage + blank dashboard. The secure`);
      lines.push(`backend (auth, rate limiting, CSRF, security monitoring) is fully active`);
      lines.push(`either way; modules only add pages and content.`);
    }
  }

  lines.push(``);
  lines.push(`## Optional Steps (can be done later)`);
  lines.push(``);
  lines.push(`These are only needed when you're ready to enable paid subscriptions:`);
  lines.push(``);
  lines.push(`1. **Enable Billing** in Clerk Dashboard:`);
  lines.push(`   - Go to Clerk Dashboard > Billing > Settings > Enable Billing`);
  lines.push(`2. **Create a Subscription Plan**:`);
  lines.push(`   - Clerk Dashboard > Billing > Plans > Create Plan`);
  lines.push(`   - Name it, set monthly price, save`);
  lines.push(``);
  lines.push(`Claude review workflows on pull requests need the \`CLAUDE_CODE_OAUTH_TOKEN\` repository secret (or an organization secret that provides it); until it is set they are skipped. See the GitHub Actions secrets section of [DEPLOYMENT.md](../DEPLOYMENT.md).`);
  lines.push(``);

  lines.push(`## Start Development`);
  lines.push(``);
  if (dopplerIsEnabled()) {
    lines.push(`Doppler mode is active — env vars come from your Doppler \`dev\` config.`);
    lines.push(``);
    lines.push(`Terminal 1: \`npm run convex:doppler\``);
    lines.push(`Terminal 2: \`npm run dev:doppler\``);
  } else {
    lines.push(`Terminal 1: \`npm run convex\``);
    lines.push(`Terminal 2: \`npm run dev\``);
  }
  lines.push(``);
  lines.push(`The URL to access your app will be shown in Terminal 2 output.`);
  lines.push(``);

  const content = lines.join('\n');
  const docsDir = path.join(ROOT_DIR, 'docs');
  if (!fs.existsSync(docsDir)) {
    fs.mkdirSync(docsDir, { recursive: true });
  }

  const summaryPath = path.join(docsDir, 'INSTALL.md');
  fs.writeFileSync(summaryPath, content, 'utf-8');

  console.log(JSON.stringify({
    success: true,
    path: 'docs/INSTALL.md',
    absolutePath: summaryPath,
  }));
}

// ---------------------------------------------------------------------------
// doppler-bootstrap Subcommand (Doppler mode opt-in)
// ---------------------------------------------------------------------------
//
// Auto-installs Doppler CLI, drives `doppler login`, creates the project
// with `dev` and `prd` configs, and pins the repo to `dev` via .doppler.yaml.
// Idempotent — safe to re-run.

async function runDopplerBootstrap(args = {}) {
  const result = { success: true, steps: [], project: null };

  try {
    dopplerEnsureCli();
    result.steps.push('Doppler CLI present');
  } catch (err) {
    console.error(JSON.stringify({ success: false, step: 'install', error: err.message }));
    process.exit(1);
  }

  try {
    dopplerEnsureLoggedIn();
    result.steps.push('Doppler login confirmed');
  } catch (err) {
    console.error(JSON.stringify({ success: false, step: 'login', error: err.message }));
    process.exit(1);
  }

  // Project name: prefer --project-name from /install (the user's chosen site
  // name), slugified to Doppler's required shape (lowercase, alphanumeric +
  // dashes). Without this, every install creates a Doppler project named after
  // the template (package.json `name`), which is wrong for the user's app.
  let projectName;
  if (args['project-name']) {
    projectName = args['project-name']
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 40);
    if (!projectName) {
      console.error(JSON.stringify({
        success: false,
        step: 'project-name',
        error: `--project-name="${args['project-name']}" slugified to an empty string. Provide a name with at least one alphanumeric character.`,
      }));
      process.exit(1);
    }
    result.projectNameSource = 'argument';
  } else {
    try {
      projectName = dopplerGetProjectName();
    } catch (err) {
      console.error(JSON.stringify({ success: false, step: 'project-name', error: err.message }));
      process.exit(1);
    }
    result.projectNameSource = 'package.json';
  }
  result.project = projectName;

  try {
    const projectInfo = dopplerEnsureProject(projectName);
    result.steps.push(`Doppler project "${projectName}" ready (configs: dev, prd)`);
    if (projectInfo.created) {
      result.steps.push(
        projectInfo.stgRemoved
          ? 'Removed unused Doppler stg environment'
          : 'Could not remove the unused Doppler stg environment (it may already be gone); it is harmless and can be deleted in the Doppler dashboard'
      );
      result.stgRemoved = projectInfo.stgRemoved;
    } else {
      result.steps.push('Existing Doppler project reused — environments left untouched');
      result.stgRemoved = false;
    }
  } catch (err) {
    console.error(JSON.stringify({ success: false, step: 'project', error: err.message }));
    process.exit(1);
  }

  try {
    dopplerSetupRepoForConfig('dev', projectName);
    result.steps.push('Repo pinned to project/config dev (.doppler.yaml written)');
  } catch (err) {
    console.error(JSON.stringify({ success: false, step: 'setup-repo', error: err.message }));
    process.exit(1);
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// doppler-sync-env-local Subcommand
// ---------------------------------------------------------------------------
//
// Reads non-empty, non-placeholder values from .env.local and pushes them to
// the Doppler `dev` config. Used after `npx convex dev` writes
// CONVEX_DEPLOYMENT and NEXT_PUBLIC_CONVEX_URL — those then need to land in
// Doppler so it remains the source of truth.

async function runDopplerSyncEnvLocal() {
  if (!dopplerIsEnabled()) {
    console.error(JSON.stringify({
      success: false,
      error: 'Doppler is not enabled for this repo (.doppler.yaml not found). Run `node scripts/setup.mjs doppler-bootstrap` first.',
    }));
    process.exit(1);
  }

  const result = { success: true, pushed: [], skipped: [] };

  if (!fs.existsSync(ENV_FILE)) {
    console.error(JSON.stringify({ success: false, error: '.env.local not found' }));
    process.exit(1);
  }

  const content = readEnvFile(ENV_FILE);
  const lines = content.split('\n');
  const payload = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    const isQuoted =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith(`'`) && value.endsWith(`'`));
    if (isQuoted) {
      value = value.slice(1, -1);
    } else {
      // Strip inline comments. Convex CLI writes CONVEX_DEPLOYMENT with a
      // trailing `# team: ..., project: ...` on the same line; without this
      // strip, the comment ends up baked into the value pushed to Doppler,
      // which then breaks `doppler run -- npx convex dev` later.
      const hashIdx = value.indexOf(' #');
      if (hashIdx !== -1) value = value.slice(0, hashIdx).trimEnd();
    }
    if (!key) continue;
    // VERCEL_* (e.g. VERCEL_OIDC_TOKEN) is written into .env.local by the Vercel
    // CLI on `vercel link` / `env pull`. Those are short-lived Vercel credentials,
    // not app config: never copy them into Doppler.
    // CONVEX_DEPLOY_KEY stays on this machine: Doppler configs are downloaded
    // by the running app, and a deploy key there lets anyone who reads the
    // app's env push functions to Convex.
    if (key.startsWith('VERCEL_') || OPERATOR_ONLY_KEYS.has(key) || !value || value.includes('your_') || value.includes('<')) {
      result.skipped.push(key);
      continue;
    }
    payload[key] = value;
  }

  try {
    dopplerSetSecrets(payload, 'dev');
    result.pushed = Object.keys(payload);
  } catch (err) {
    console.error(JSON.stringify({ success: false, error: err.message }));
    process.exit(1);
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// doppler-create-ci-token Subcommand
// ---------------------------------------------------------------------------
//
// Creates a read-only Doppler service token for the `dev` config and stores
// it as the GitHub Actions secret DOPPLER_TOKEN, so CI can run
// `doppler run -- npm run build` for branches that need NEXT_PUBLIC_* baked in.

async function runDopplerCreateCiToken() {
  const tokenName = 'github-actions-ci';
  const result = { success: true, steps: [] };

  // On a fresh clone origin is still the template (or missing): the product
  // repo doesn't exist until /deploy-to-dev creates it. Defer instead of
  // minting a Doppler token that has nowhere to go.
  const repo = resolveGithubRepo();
  if (!repo || isTemplateRepo(repo)) {
    console.log(JSON.stringify({
      success: true,
      deferred: true,
      reason: repo
        ? `origin is the template repo (${repo}), not your product repo`
        : 'origin is not a GitHub repository',
      hint: '/deploy-to-dev sets DOPPLER_TOKEN once your GitHub repo exists.',
    }, null, 2));
    return;
  }

  // Idempotent: if the repo already has DOPPLER_TOKEN, leave it. Minting a new
  // token on every run piled up credentials; nothing here revokes one (that is
  // /rotate's job). A failed lookup is not "missing": stop rather than guess.
  const listed = spawnSync('gh', ['secret', 'list', '-R', repo, '--json', 'name', '-q', '.[].name'], { encoding: 'utf-8' });
  if (listed.status !== 0) {
    console.error(JSON.stringify({
      success: false,
      step: 'gh-secret-list',
      error: `Could not list GitHub secrets for ${repo}: ${(listed.stderr || '').trim().slice(0, 200)}`,
      hint: 'Nothing was changed. Check `gh auth status`, then re-run.',
    }));
    process.exit(1);
  }
  if (listed.stdout.split('\n').includes('DOPPLER_TOKEN')) {
    console.log(JSON.stringify({
      success: true,
      alreadySet: true,
      steps: [`DOPPLER_TOKEN already set on ${repo}; left unchanged`],
    }, null, 2));
    return;
  }
  let token;
  try {
    token = dopplerCreateServiceToken('dev', tokenName);
    result.steps.push(`Created Doppler service token "${tokenName}" (config=dev)`);
  } catch (err) {
    console.error(JSON.stringify({ success: false, step: 'create-token', error: err.message }));
    process.exit(1);
  }

  try {
    dopplerPushTokenToGithub(token, 'DOPPLER_TOKEN', repo);
    result.steps.push('Pushed DOPPLER_TOKEN to GitHub repo secrets via gh');
  } catch (err) {
    console.error(JSON.stringify({ success: false, step: 'gh-secret-set', error: err.message }));
    process.exit(1);
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// migrate-to-doppler Subcommand
// ---------------------------------------------------------------------------
//
// Walks an existing repo through migration to Doppler mode in three phases:
//   --phase=inventory   read-only: list what's in .env.local, Convex env, and
//                       Vercel env (per environment). Outputs JSON.
//   --phase=migrate     push the discovered values into Doppler (dev for the
//                       union of .env.local + Convex + Vercel-Development +
//                       Vercel-Preview, prd for Vercel-Production). Idempotent.
//   --phase=cleanup     destructive: remove the migrated keys from .env.local,
//                       Convex env, and Vercel env. Adds DOPPLER_TOKEN to
//                       Vercel as the only remaining env var. Requires --yes.
//
// Each phase is its own invocation so the slash command can prompt the user
// between them. The data flow uses --inventory-file=<path> to pass discovered
// values from `inventory` into `migrate` and `cleanup` without re-reading.

const PROTECTED_KEYS = new Set([
  // Bootstrap credential — never migrate this; we add it back at the end.
  'DOPPLER_TOKEN',
  // Vercel system vars — owned by the platform, never migrate.
  'VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'VERCEL_REGION', 'VERCEL_GIT_COMMIT_SHA',
  'VERCEL_GIT_COMMIT_REF', 'VERCEL_GIT_COMMIT_MESSAGE', 'VERCEL_GIT_COMMIT_AUTHOR_LOGIN',
  'VERCEL_GIT_COMMIT_AUTHOR_NAME', 'VERCEL_GIT_PROVIDER', 'VERCEL_GIT_REPO_OWNER',
  'VERCEL_GIT_REPO_SLUG', 'VERCEL_GIT_REPO_ID', 'VERCEL_GIT_PULL_REQUEST_ID',
  'VERCEL_DEPLOYMENT_ID', 'VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_BRANCH_URL',
  'VERCEL_TARGET_ENV', 'VERCEL_OIDC_TOKEN',
  // Turborepo/Nx integration vars — set by Vercel's build integrations, not user secrets.
  // Cleanup-then-rm would just be re-set on next deploy, so skip them entirely.
  'NX_DAEMON', 'TURBO_CACHE', 'TURBO_DOWNLOAD_LOCAL_ENABLED',
  'TURBO_REMOTE_ONLY', 'TURBO_RUN_SUMMARY',
]);

// Operator-only credentials: never copied into Doppler (the running app
// downloads its Doppler config) and never left in Vercel. They stay on the
// operator's machine, in the shell env or .env.local: the production Convex
// deploy key as CONVEX_PROD_DEPLOY_KEY (see scripts/lib/convex-prod-key.mjs),
// a dev deploy key as CONVEX_DEPLOY_KEY.
const OPERATOR_ONLY_KEYS = new Set(['CONVEX_DEPLOY_KEY', 'CONVEX_PROD_DEPLOY_KEY']);

// Keys that must stay in Convex env after migration (Convex-mirrored): the
// source of truth lives in Doppler, but Convex functions run in Convex's
// runtime — they read process.env from Convex's env store, not Doppler. So
// these have to be in BOTH places (Doppler upstream, Convex mirror).
// `scripts/sync-convex-env.mjs` keeps the mirror current. Keep this list in
// sync with sync-convex-env.mjs's CONVEX_ALLOWLIST.
const KEEP_IN_CONVEX = new Set([
  'CLERK_WEBHOOK_SECRET',                 // Convex-mirrored (used by convex/http.ts)
  'NEXT_PUBLIC_CLERK_FRONTEND_API_URL',   // Convex-mirrored (used by convex/auth.config.ts)
  'CLERK_JWT_ISSUER_DOMAIN',              // Convex-mirrored (preferred issuer name in auth.config.ts)
  'ADMIN_EMAIL',                          // Convex-mirrored (used by admin queries)
  'SECURITY_LOG_KEY',                     // Convex-mirrored (gates logSecurityViolation)
]);

// The Vercel CLI is a one-time global install (`npm i -g vercel`, run outside
// the repo). It is not fetched with npx: the repo's strict-allow-scripts would
// block the CLI's esbuild/fsevents install scripts, and pinning it as a
// devDependency pulls in high-severity advisories that fail the audit gate.
function vercelAvailable() {
  const r = spawnSync('vercel', ['--version'], { stdio: 'ignore' });
  return r.status === 0;
}

function readEnvFileAsMap(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const map = {};
  const content = fs.readFileSync(filePath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    const isQuoted =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith(`'`) && value.endsWith(`'`));
    if (isQuoted) {
      value = value.slice(1, -1);
    } else {
      // Strip inline comments. Convex CLI in particular writes lines like
      //   CONVEX_DEPLOYMENT=dev:foo-bar-1 # team: allen, project: x
      // and we don't want the comment baked into the value when we push to
      // Doppler. Convention (matches dotenv): a SPACE then `#` introduces a
      // comment on an unquoted value. Values that legitimately contain `#`
      // (URL fragments, cron schedules, hex colors) won't have a leading
      // space, so they survive.
      const hashIdx = value.indexOf(' #');
      if (hashIdx !== -1) value = value.slice(0, hashIdx).trimEnd();
    }
    if (!key) continue;
    if (!value || value.includes('your_') || value.includes('<')) continue;
    map[key] = value;
  }
  return map;
}

function readConvexEnvList() {
  // With values: an agent-detected CLI lists names only, which left the inventory without
  // Convex values and hid conflicts with the other sources.
  const result = convexEnvListWithValues({ encoding: 'utf-8' });
  if (result.status !== 0) {
    return { ok: false, error: (result.stderr || result.stdout || '').trim() };
  }
  const map = {};
  for (const line of (result.stdout || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (key && value) map[key] = value;
  }
  return { ok: true, map };
}

// Returns { ok, byTarget: { production: {KEY:VAL}, preview: {...}, development: {...} } }
function readVercelEnv() {
  if (!vercelAvailable()) {
    return { ok: false, error: 'vercel CLI not installed — run `npm i -g vercel` outside this repo (skipping Vercel migration)' };
  }
  const byTarget = { production: {}, preview: {}, development: {} };
  let pulledTargets = 0;
  for (const target of Object.keys(byTarget)) {
    const tmp = path.join(os.tmpdir(), `vercel-env-${target}-${Date.now()}.txt`);
    const result = spawnSync(
      'vercel',
      ['env', 'pull', tmp, '--environment', target, '--yes'],
      { encoding: 'utf-8' }
    );
    if (result.status !== 0) {
      // Project may not be linked yet, or no values for that target.
      continue;
    }
    pulledTargets += 1;
    if (fs.existsSync(tmp)) {
      byTarget[target] = readEnvFileAsMap(tmp);
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
  return { ok: true, byTarget, pulledTargets };
}

/**
 * Writes a file containing secrets with owner-only permissions (0600).
 *
 * fs.writeFileSync defaults to 0644 — world-readable. The Doppler migration
 * inventory holds every secret in the project in cleartext at a fixed,
 * guessable path under os.tmpdir(), so default perms meant any local account
 * could read the entire secret store.
 *
 * The mode argument only applies when the file is CREATED, so an existing
 * file's permissions are tightened explicitly afterwards.
 */
function writeSecretFile(filePath, contents) {
  fs.writeFileSync(filePath, contents, { encoding: 'utf-8', mode: 0o600 });
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Non-POSIX filesystem; the write above is the best available guarantee.
  }
}

/**
 * Removes the cleartext secret inventory once migration is complete.
 *
 * This did not previously exist anywhere in this file: the inventory was
 * written, read by --phase=cleanup, and then left on disk indefinitely. The
 * sibling temp files in this script are all unlinked; this one was missed.
 */
function shredInventory(inventoryPath) {
  try {
    if (!fs.existsSync(inventoryPath)) return { removed: false };
    // Overwrite before unlinking so the bytes are less trivially recoverable
    // from a simple undelete. Not a secure-erase guarantee on modern
    // copy-on-write filesystems — rotation is the real remedy if this leaked.
    const size = fs.statSync(inventoryPath).size;
    fs.writeFileSync(inventoryPath, '0'.repeat(size), { encoding: 'utf-8', mode: 0o600 });
    fs.unlinkSync(inventoryPath);
    return { removed: true };
  } catch (err) {
    return { removed: false, error: err.message };
  }
}

// Keys that two or more migration sources define with DIFFERENT values, per
// Doppler config they would be merged into. The migrate phase merges sources
// key by key ("first writer wins"), which is only safe when every source
// describes the same stack. If .env.local, Convex and the Vercel targets hold
// different Clerk apps or Convex deployments, a per-key merge produces a mix
// (one app's publishable key with another app's secret key) that breaks
// sign-in everywhere it is used. Names only; values never leave the file.
function findMigrationConflicts(inventory) {
  const vercel = inventory.vercel?.byTarget || {};
  const prodPromoted = !!vercel.production?.['_PROD_PROMOTED_AT'];
  const devSources = [
    ['.env.local', inventory.envLocal],
    ['Convex env', inventory.convex?.map],
    ['Vercel development', vercel.development],
    ['Vercel preview', vercel.preview],
    ...(prodPromoted ? [] : [['Vercel production', vercel.production]]),
  ];
  const seen = new Map(); // key -> Map(value -> [source names])
  for (const [name, map] of devSources) {
    for (const [k, v] of Object.entries(map || {})) {
      if (PROTECTED_KEYS.has(k) || OPERATOR_ONLY_KEYS.has(k) || /^(VERCEL_|TURBO_|NX_)/.test(k) || typeof v !== 'string' || v === '') continue;
      if (!seen.has(k)) seen.set(k, new Map());
      const byValue = seen.get(k);
      if (!byValue.has(v)) byValue.set(v, []);
      byValue.get(v).push(name);
    }
  }
  const conflicts = [];
  for (const [key, byValue] of seen) {
    if (byValue.size > 1) conflicts.push({ key, config: 'dev', sources: [...byValue.values()].map(names => names.join(' + ')) });
  }
  return conflicts.sort((a, b) => a.key.localeCompare(b.key));
}

async function runMigrateToDoppler(args) {
  const phase = args.phase || 'inventory';
  const inventoryPath = args['inventory-file'] || path.join(os.tmpdir(), 'doppler-migration-inventory.json');
  const yes = args.yes === 'true' || args.yes === true;

  if (!dopplerIsEnabled() && phase !== 'inventory') {
    console.error(JSON.stringify({
      success: false,
      error: 'Doppler is not enabled (.doppler.yaml missing). Run `node scripts/setup.mjs doppler-bootstrap` first.',
    }));
    process.exit(1);
  }

  if (phase === 'inventory') {
    const inventory = {
      envLocal: readEnvFileAsMap(ENV_FILE),
      convex: { ok: false, map: {} },
      vercel: { ok: false, byTarget: { production: {}, preview: {}, development: {} } },
    };

    const convex = readConvexEnvList();
    inventory.convex = convex.ok ? { ok: true, map: convex.map } : { ok: false, error: convex.error, map: {} };

    const vercel = readVercelEnv();
    inventory.vercel = vercel.ok ? { ok: true, byTarget: vercel.byTarget } : { ok: false, error: vercel.error, byTarget: { production: {}, preview: {}, development: {} } };

    // mode 0o600 — this file contains EVERY secret in the project in cleartext.
    // writeFileSync's default is 0o644, i.e. readable by any local user, at a
    // fixed and guessable path under os.tmpdir(). Owner-only is the minimum.
    writeSecretFile(inventoryPath, JSON.stringify(inventory, null, 2));

    const counts = {
      envLocal: Object.keys(inventory.envLocal).length,
      convex: Object.keys(inventory.convex.map).length,
      vercelProduction: Object.keys(inventory.vercel.byTarget.production).length,
      vercelPreview: Object.keys(inventory.vercel.byTarget.preview).length,
      vercelDevelopment: Object.keys(inventory.vercel.byTarget.development).length,
    };

    // Counts only. The raw `inventory` object was previously included here, which
    // printed every secret value to stdout — and therefore into terminal
    // scrollback, CI logs, and any agent transcript driving this command.
    // "Legacy config" = app values that live outside Doppler. /install uses this
    // to decide whether choosing Doppler means a fresh setup or a migration.
    // Not counted: Convex routing values the Convex CLI writes to .env.local in
    // every mode, platform/bootstrap keys, and unfilled placeholders. Convex's
    // own env is not counted either (it always holds its runtime allowlist).
    const ROUTING_KEYS = new Set(['CONVEX_DEPLOYMENT', 'NEXT_PUBLIC_CONVEX_URL', 'NEXT_PUBLIC_CONVEX_SITE_URL']);
    const isAppKey = (k, v) =>
      !PROTECTED_KEYS.has(k) && !OPERATOR_ONLY_KEYS.has(k) && !/^(VERCEL_|TURBO_|NX_)/.test(k) &&
      typeof v === 'string' && v !== '' && !v.includes('your_') && !v.includes('<');
    const envLocalAppKeys = Object.entries(inventory.envLocal)
      .filter(([k, v]) => !ROUTING_KEYS.has(k) && isAppKey(k, v)).map(([k]) => k).sort();
    const vercelAppKeys = [...new Set(
      Object.values(inventory.vercel.byTarget).flatMap(t => Object.entries(t).filter(([k, v]) => isAppKey(k, v)).map(([k]) => k))
    )].sort();
    const legacy = {
      hasLegacyConfig: envLocalAppKeys.length > 0 || vercelAppKeys.length > 0,
      envLocalAppKeys,
      vercelAppKeys,
      // False when the CLI is missing or no target could be pulled (not linked).
      vercelChecked: vercel.ok && vercel.pulledTargets > 0,
    };

    const conflicts = findMigrationConflicts(inventory);

    // Where operator-only keys sit today (names and places, never values).
    // They are not migrated; a copy in Vercel is removed by --phase=cleanup.
    const operatorOnly = {};
    for (const key of OPERATOR_ONLY_KEYS) {
      const where = [];
      if (inventory.envLocal[key]) where.push('.env.local');
      if (inventory.convex.map[key]) where.push('Convex env');
      for (const [target, map] of Object.entries(inventory.vercel.byTarget)) {
        if (map[key]) where.push(`Vercel ${target}`);
      }
      if (where.length) operatorOnly[key] = where;
    }
    const prodKeyWarning = envLocalProdKeyWarning(ROOT_DIR);

    console.log(JSON.stringify({
      success: true, phase: 'inventory', inventoryPath, counts, legacy, conflicts, operatorOnly,
      ...(prodKeyWarning ? { warnings: [prodKeyWarning] } : {}),
    }, null, 2));
    return;
  }

  if (!fs.existsSync(inventoryPath)) {
    console.error(JSON.stringify({
      success: false,
      error: `Inventory file not found at ${inventoryPath}. Run --phase=inventory first.`,
    }));
    process.exit(1);
  }

  const inventory = JSON.parse(fs.readFileSync(inventoryPath, 'utf-8'));

  if (phase === 'migrate') {
    // Build the dev payload: union of .env.local + Convex + Vercel-Development + Vercel-Preview
    // (+ Vercel-Production when /deploy-to-prod has not run yet — see below).
    // Build the prd payload: Vercel-Production, but only after /deploy-to-prod has promoted
    // real production keys. Until then those values are dev-equivalent and belong in dev.
    // Conflict resolution: .env.local > Convex > Vercel-Development > Vercel-Preview (most-local wins).
    //
    // That per-key merge is refused while sources disagree (see
    // findMigrationConflicts). --accept-conflicts=true is for the rare case
    // where the differing keys are known to be harmless.
    const conflicts = findMigrationConflicts(inventory);
    if (conflicts.length > 0 && args['accept-conflicts'] !== 'true') {
      console.error(JSON.stringify({
        success: false,
        step: 'conflicting-sources',
        error: 'conflicting_sources',
        conflicts,
        message: `${conflicts.length} key(s) have different values in different sources. Merging them key by key would write a mixed, inconsistent configuration to Doppler. Nothing was changed.`,
        hint: 'Make the sources agree first (for example remove stale Vercel development/preview variables, or pull the intended values into .env.local). Then run --phase=inventory again (this check reads the saved inventory, not the live sources) and re-run --phase=migrate. If the differing keys are known to be harmless, re-run with --accept-conflicts=true.',
      }, null, 2));
      process.exit(1);
    }

    const devPayload = {};
    const prdPayload = {};

    const merge = (target, source) => {
      for (const [k, v] of Object.entries(source || {})) {
        if (PROTECTED_KEYS.has(k) || OPERATOR_ONLY_KEYS.has(k)) continue;
        if (k in target) continue; // first writer wins
        target[k] = v;
      }
    };

    // Detect prod-promotion state. In legacy mode the marker lives as a regular env var on
    // Vercel's production target; once present, /deploy-to-prod has run at least once and
    // the values in that target are real prod keys. In a fresh repo where /deploy-to-prod
    // never ran, the production target just hosts dev-equivalent values (because /deploy-to-dev
    // uses `vercel deploy --prod` to keep the alias URL stable). Routing those to Doppler prd
    // would mis-tag them as production secrets, so route them into dev instead and leave prd
    // empty for the eventual /deploy-to-prod step to populate.
    const vercelProd = inventory.vercel.byTarget?.production;
    const prodPromoted = !!vercelProd?.['_PROD_PROMOTED_AT'];

    merge(devPayload, inventory.envLocal);
    merge(devPayload, inventory.convex.map);
    merge(devPayload, inventory.vercel.byTarget?.development);
    merge(devPayload, inventory.vercel.byTarget?.preview);
    if (prodPromoted) {
      merge(prdPayload, vercelProd);
      // In Doppler mode deploy.mjs looks for the marker in `dev` (checkProdPromoted).
      // Left in prd, the next /deploy-to-dev would put dev credentials on production.
      delete prdPayload['_PROD_PROMOTED_AT'];
      // The suffix tells it that production's DOPPLER_TOKEN may still be dev-scoped.
      devPayload['_PROD_PROMOTED_AT'] = vercelProd['_PROD_PROMOTED_AT'] + MIGRATED_MARKER_SUFFIX;
    } else {
      merge(devPayload, vercelProd);
    }

    const result = { success: true, phase: 'migrate', pushedDev: [], pushedPrd: [], notMigrated: [...OPERATOR_ONLY_KEYS] };

    if (Object.keys(devPayload).length > 0) {
      try {
        dopplerSetSecrets(devPayload, 'dev');
        result.pushedDev = Object.keys(devPayload);
      } catch (err) {
        console.error(JSON.stringify({ success: false, step: 'doppler-set-dev', error: err.message }));
        process.exit(1);
      }
    }

    if (Object.keys(prdPayload).length > 0) {
      try {
        dopplerSetSecrets(prdPayload, 'prd');
        result.pushedPrd = Object.keys(prdPayload);
      } catch (err) {
        console.error(JSON.stringify({ success: false, step: 'doppler-set-prd', error: err.message }));
        process.exit(1);
      }
    }

    // Persist what was migrated so cleanup knows exactly what to remove.
    inventory._migrated = { dev: Object.keys(devPayload), prd: Object.keys(prdPayload) };
    writeSecretFile(inventoryPath, JSON.stringify(inventory, null, 2));

    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (phase === 'cleanup') {
    if (!yes) {
      console.error(JSON.stringify({
        success: false,
        error: 'Cleanup is destructive. Re-run with --yes after confirming.',
      }));
      process.exit(1);
    }

    const migrated = inventory._migrated || { dev: [], prd: [] };
    const allMigrated = new Set([...migrated.dev, ...migrated.prd]);

    const result = {
      success: true,
      phase: 'cleanup',
      removedFromEnvLocal: [],
      removedFromConvex: [],
      removedFromVercel: { production: [], preview: [], development: [] },
      envLocalDeleted: false,
      skipped: [],
    };

    // 1. Remove migrated keys from Convex env FIRST — `npx convex env unset`
    //    needs CONVEX_DEPLOYMENT in process.env (which Convex CLI loads from
    //    .env.local), so we must run Convex cleanup before stripping
    //    .env.local. Keys in KEEP_IN_CONVEX stay put — Convex-local deploy
    //    keys plus Convex-mirrored runtime values (sync-convex-env.mjs keeps
    //    the latter in sync with Doppler).
    if (inventory.convex.ok) {
      for (const key of Object.keys(inventory.convex.map)) {
        if (!allMigrated.has(key)) continue;
        if (KEEP_IN_CONVEX.has(key)) {
          result.skipped.push(`convex:${key} (kept — Convex runtime needs it)`);
          continue;
        }
        // One key per call — `convex env unset` only accepts a single arg.
        const r = spawnSync('npx', ['convex', 'env', 'unset', key], { stdio: 'inherit' });
        if (r.status === 0) result.removedFromConvex.push(key);
      }
    }

    // 2. Strip migrated keys out of .env.local. If the resulting file has
    //    nothing left except comments/empty lines, delete it.
    if (fs.existsSync(ENV_FILE)) {
      const original = fs.readFileSync(ENV_FILE, 'utf-8').split('\n');
      const kept = [];
      for (const line of original) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) {
          kept.push(line);
          continue;
        }
        const eq = trimmed.indexOf('=');
        if (eq === -1) {
          kept.push(line);
          continue;
        }
        const key = trimmed.slice(0, eq).trim();
        if (allMigrated.has(key)) {
          result.removedFromEnvLocal.push(key);
        } else {
          kept.push(line);
        }
      }
      const remainingNonComment = kept.filter(l => l.trim() && !l.trim().startsWith('#'));
      if (remainingNonComment.length === 0) {
        fs.unlinkSync(ENV_FILE);
        result.envLocalDeleted = true;
      } else {
        fs.writeFileSync(ENV_FILE, kept.join('\n'), 'utf-8');
      }
    }

    // 3. Remove migrated keys from Vercel env in each target, and any
    //    operator-only key: the running app must not hold a deploy key. It is
    //    not migrated either; the operator keeps it locally.
    if (inventory.vercel.ok && vercelAvailable()) {
      for (const target of ['production', 'preview', 'development']) {
        const targetMap = inventory.vercel.byTarget?.[target] || {};
        for (const key of Object.keys(targetMap)) {
          if (!allMigrated.has(key) && !OPERATOR_ONLY_KEYS.has(key)) continue;
          if (PROTECTED_KEYS.has(key)) continue;
          const r = spawnSync('vercel', ['env', 'rm', key, target, '--yes'], { stdio: 'inherit' });
          if (r.status === 0) result.removedFromVercel[target].push(key);
          else if (OPERATOR_ONLY_KEYS.has(key)) {
            // A deploy key still in Vercel is the one thing this cleanup must not hide.
            (result.deployKeyNotRemovedFromVercel ||= []).push(`${key} (${target})`);
          }
        }
      }
    }
    if (result.deployKeyNotRemovedFromVercel) {
      result.warnings = [...(result.warnings || []),
        `Could not remove ${result.deployKeyNotRemovedFromVercel.join(', ')} from Vercel. The running app can still read it: ` +
        'remove it in Vercel Dashboard → Settings → Environment Variables, and rotate the key in the Convex dashboard.'];
    }

    // The inventory has served its purpose; remove it. Leaving a cleartext copy
    // of every project secret on disk is a worse outcome than any it prevents.
    const shred = shredInventory(inventoryPath);
    result.inventoryFileRemoved = shred.removed;
    if (shred.error) result.inventoryFileRemoveError = shred.error;

    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.error(JSON.stringify({
    success: false,
    error: `Unknown --phase "${phase}". Valid: inventory | migrate | cleanup`,
  }));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const args = parseArgs(process.argv);
const command = args._cmd;

switch (command) {
  case 'init':
    await runInit(args);
    break;
  case 'configure':
    await runConfigure(args);
    break;
  case 'convex-setup':
    await runConvexSetup(args);
    break;
  case 'detect-port':
    await runDetectPort();
    break;
  case 'write-install-summary':
    await runWriteInstallSummary(args);
    break;
  case 'doppler-bootstrap':
    await runDopplerBootstrap(args);
    break;
  case 'doppler-sync-env-local':
    await runDopplerSyncEnvLocal();
    break;
  case 'doppler-create-ci-token':
    await runDopplerCreateCiToken();
    break;
  case 'migrate-to-doppler':
    await runMigrateToDoppler(args);
    break;
  default:
    console.error(`Usage:
  node scripts/setup.mjs init --site-name="My App" --admin-email="me@example.com"  (Clerk keys from NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY / CLERK_SECRET_KEY env vars, Doppler dev, or .env.local, else a new accountless app; [--clerk-pk=... --clerk-sk=...] override)
  node scripts/setup.mjs convex-setup --project-name="My App" [--team=SLUG]
  node scripts/setup.mjs configure --admin-email="me@example.com"  (Clerk secret key resolved from CLERK_SECRET_KEY env var, Doppler dev, or .env.local; --clerk-sk overrides)
  node scripts/setup.mjs detect-port
  node scripts/setup.mjs write-install-summary [--claim-url=...] [--accountless=true] [--completed-steps=...] [--manual-steps=...] [--modules-installed=...] [--modules-skipped=...]
  node scripts/setup.mjs doppler-bootstrap [--project-name="My App"]  (Doppler mode opt-in: install CLI, login, create project, pin repo to dev. Without --project-name the project is named after package.json (the template name) — /install always passes --project-name)
  node scripts/setup.mjs doppler-sync-env-local                   (push .env.local values to Doppler dev)
  node scripts/setup.mjs doppler-create-ci-token                  (create CI service token and push to GitHub via gh)
  node scripts/setup.mjs migrate-to-doppler --phase=inventory     (read .env.local + Convex + Vercel; writes inventory JSON)
  node scripts/setup.mjs migrate-to-doppler --phase=migrate       (push inventory values to Doppler dev / prd)
  node scripts/setup.mjs migrate-to-doppler --phase=cleanup --yes (remove migrated keys from .env.local, Convex, Vercel)`);
    process.exit(1);
}
