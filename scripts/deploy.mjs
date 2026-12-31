#!/usr/bin/env node

/**
 * Automated Production Deployment Script for Secure Vibe Coding OS
 *
 * Subcommands:
 *   check-tools           - Check prerequisites (Node, git, gh, vercel)
 *   github-setup          - Create private GitHub repo, reconfigure remotes
 *   convex-deploy-key     - Generate Convex production deploy key via Management API (saved to .env.local as CONVEX_PROD_DEPLOY_KEY)
 *   validate-keys         - Validate Clerk keys (dev or prod), create JWT template
 *   convex-deploy-functions - Deploy Convex functions to production
 *   prod-webhook          - Create production webhook via Svix
 *   convex-prod-env       - Set Convex production environment variables
 *   vercel-env-dev        - Set Vercel env vars from .env.local (for /deploy-to-dev)
 *   vercel-env            - Set Vercel production environment variables
 *   vercel-deploy         - Trigger production deployment
 *   write-summary         - Write deployment summary to docs/DEPLOYMENT-DEV.md or docs/DEPLOYMENT-PROD.md
 *   update-vercel-clerk-keys - Update only Clerk-related Vercel env vars
 *
 * All input comes from CLI arguments and the environment (no interactive prompts).
 * Designed to be called by the /deploy-to-dev and /deploy-to-prod Claude Code commands.
 *
 * Secret inputs need not be on the command line. Each is resolved in order:
 * the flag (optional, kept for compatibility), the env var of the same name
 * (CLERK_SECRET_KEY, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_WEBHOOK_SECRET),
 * the Doppler config (`prd` for production subcommands) in Doppler mode, and
 * .env.local in legacy mode. Production subcommands skip non-flag values that
 * are not production keys (sk_live_, pk_live_).
 *
 * The production Convex deploy key is the exception: it stays on the
 * operator's machine (scripts/lib/convex-prod-key.mjs). It is read from
 * --deploy-key, then CONVEX_PROD_DEPLOY_KEY in the env or in .env.local (a
 * name the Convex CLI ignores), never from Doppler, and never written to
 * Vercel or Doppler.
 *
 * Usage:
 *   node scripts/deploy.mjs check-tools
 *   node scripts/deploy.mjs github-setup --repo-name="my-project" [--owner=<user|org>] [--no-push]
 *   node scripts/deploy.mjs convex-deploy-key
 *   node scripts/deploy.mjs validate-keys --require-prod=true       [--clerk-pk=pk_live_... --clerk-sk=sk_live_... --deploy-key=prod:...|...]
 *   node scripts/deploy.mjs convex-deploy-functions                  [--deploy-key=prod:...|...]
 *   node scripts/deploy.mjs prod-webhook --convex-site-url=https://xxx.convex.site --admin-email=admin@example.com [--clerk-sk=sk_live_...]
 *   node scripts/deploy.mjs convex-prod-env --frontend-api-url=https://... --admin-email=admin@example.com [--deploy-key=prod:...|... --webhook-secret=whsec_...]
 *   node scripts/deploy.mjs vercel-env --frontend-api-url=... --site-name=... [--convex-url=...] [--clerk-pk=... --clerk-sk=...]
 *   node scripts/deploy.mjs vercel-deploy
 */

import { createClerkClient } from '@clerk/backend';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, execSync, spawnSync } from 'node:child_process';
import {
  isDopplerEnabled,
  createServiceToken,
  setSecret,
  downloadSecrets,
  resolveSecret,
} from './lib/doppler.mjs';
import { parseGithubRepo, isTemplateRepo } from './lib/github-repo.mjs';
import {
  resolveConvexProdKey,
  saveConvexProdKey,
  prodConvexEnv,
  devConvexEnv,
  envLocalProdKeyWarning,
  PROD_KEY_NAME,
} from './lib/convex-prod-key.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');
const ENV_FILE = path.join(ROOT_DIR, '.env.local');

// ---------------------------------------------------------------------------
// Argument Parsing (same pattern as setup.mjs)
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

// ---------------------------------------------------------------------------
// .env.local Helpers (same pattern as setup.mjs)
// ---------------------------------------------------------------------------

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return '';
  return fs.readFileSync(filePath, 'utf-8');
}

/**
 * SECURITY_LOG_KEY gates convex/security.ts:logSecurityViolation and must be
 * the SAME value in Convex env and in the Vercel app. In legacy mode both
 * sides are sourced from .env.local by this script, so an install that
 * predates the key gets one minted here and written back, and every later
 * subcommand reads that identical value.
 */
function ensureSecurityLogKey() {
  const content = readEnvFile(ENV_FILE);
  const existing = getEnvValue(content, 'SECURITY_LOG_KEY');
  if (existing && !existing.includes('<')) return { value: existing, generated: false };
  const value = crypto.randomBytes(32).toString('base64url');
  const line = `SECURITY_LOG_KEY=${value}`;
  // Replace an empty or placeholder entry in place. Appending would leave the
  // old line first, getEnvValue would keep reading it, and the next subcommand
  // would mint a different key: Convex and Vercel would then disagree.
  const next = /^SECURITY_LOG_KEY=.*$/m.test(content)
    ? content.replace(/^SECURITY_LOG_KEY=.*$/m, line)
    : `${content}${content.endsWith('\n') || content === '' ? '' : '\n'}${line}\n`;
  fs.writeFileSync(ENV_FILE, next);
  return { value, generated: true };
}

function getEnvValue(content, key) {
  const regex = new RegExp(`^${key}=(.*)$`, 'm');
  const match = content.match(regex);
  return match ? match[1] : null;
}

// ---------------------------------------------------------------------------
// Secret inputs: --flag, then env var, then Doppler, then .env.local
// ---------------------------------------------------------------------------

// What a production value looks like. Applied to every source except the flag,
// so a development value (e.g. from .env.local or `doppler run` on dev) is
// skipped instead of being sent to production.
const PROD_VALUE = {
  CLERK_SECRET_KEY: { accept: (v) => v.startsWith('sk_live_'), expected: 'expected a production key (sk_live_)' },
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: { accept: (v) => v.startsWith('pk_live_'), expected: 'expected a production key (pk_live_)' },
};

/** The production Convex deploy key: --deploy-key, then CONVEX_PROD_DEPLOY_KEY (env, then .env.local). */
function deployKeyInput(args) {
  return resolveConvexProdKey({ flag: args['deploy-key'], root: ROOT_DIR });
}

/**
 * Resolve the value of `--<flag>` / `key`. `prod: true` targets Doppler `prd`
 * and only accepts production-looking values from non-flag sources.
 * `localFile: false` skips .env.local (values it cannot hold, or cannot tell
 * apart from development ones). `doppler: false` skips Doppler.
 */
function secretInput(args, flag, key, { prod = false, localFile = true, doppler = true } = {}) {
  const guard = prod ? PROD_VALUE[key] : undefined;
  return resolveSecret(key, {
    flag: args[flag],
    flagName: `--${flag}`,
    config: doppler ? (prod ? 'prd' : 'dev') : undefined,
    envFile: localFile ? ENV_FILE : undefined,
    accept: guard?.accept,
    expected: guard?.expected,
  });
}

/** Exit with the names of the missing inputs (never their values). */
function exitIfMissing(...resolved) {
  const errors = resolved.filter((r) => !r.value).map((r) => r.error);
  if (errors.length === 0) return;
  console.error(JSON.stringify({ success: false, error: `Missing required input. ${errors.join(' ')}` }));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Shell Helpers
// ---------------------------------------------------------------------------

function tryExec(cmd, options = {}) {
  try {
    return execSync(cmd, {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 30000,
      ...options,
    }).trim();
  } catch (err) {
    return null;
  }
}

function tryExecResult(cmd, options = {}) {
  try {
    const stdout = execSync(cmd, {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 30000,
      ...options,
    }).trim();
    return { success: true, stdout };
  } catch (err) {
    return {
      success: false,
      stdout: (err.stdout || '').trim(),
      stderr: (err.stderr || '').trim(),
      exitCode: err.status,
    };
  }
}

// ---------------------------------------------------------------------------
// check-tools Subcommand
// ---------------------------------------------------------------------------

async function runCheckTools() {
  const platform = os.platform();
  const result = {
    os: platform,
    tools: {},
    installed: [],
    missing: [],
    gitRemote: null,
    isUpstreamTemplate: false,
    isTemplateMaintainer: false,
    originAccessUnknown: false,
    needsRepo: false,
  };

  // Node.js version
  const nodeVersion = tryExec('node -v');
  if (nodeVersion) {
    result.tools.node = nodeVersion.replace('v', '');
  }

  // Git version
  const gitVersion = tryExec('git --version');
  if (gitVersion) {
    const match = gitVersion.match(/(\d+\.\d+\.\d+)/);
    result.tools.git = match ? match[1] : gitVersion;
  } else {
    result.missing.push('git');
  }

  // gh CLI
  const ghVersion = tryExec('gh --version');
  if (ghVersion) {
    const match = ghVersion.match(/(\d+\.\d+\.\d+)/);
    result.tools.gh = match ? match[1] : ghVersion;

    // Check gh auth
    const ghAuth = tryExecResult('gh auth status');
    result.tools.ghAuth = ghAuth.success;
  } else {
    result.tools.gh = null;
    result.tools.ghAuth = false;
    result.missing.push('gh');
  }

  // Vercel CLI
  const vercelVersion = tryExec('vercel --version');
  if (vercelVersion) {
    const match = vercelVersion.match(/(\d+\.\d+\.\d+)/);
    result.tools.vercel = match ? match[1] : vercelVersion;
  } else {
    result.tools.vercel = null;
    result.missing.push('vercel');
  }

  // Git remote origin
  const remoteUrl = tryExec('git remote get-url origin');
  result.gitRemote = remoteUrl;

  if (remoteUrl) {
    result.isUpstreamTemplate = isTemplateRepo(remoteUrl);
  }

  // Origin is the template AND this user can push to it: this is the
  // template's own working copy, not a fresh clone. It already has its repo,
  // so it must not be renamed to `upstream` and re-created as a new one.
  const originRepo = parseGithubRepo(remoteUrl);
  if (result.isUpstreamTemplate && originRepo && result.tools.ghAuth) {
    const perm = tryExec(`gh repo view ${originRepo} --json viewerPermission -q .viewerPermission`);
    result.isTemplateMaintainer = ['ADMIN', 'MAINTAIN', 'WRITE'].includes(perm);
    // A failed lookup is not "no push access". Report it so the caller stops
    // before github-setup renames origin on a maintainer's working copy.
    result.originAccessUnknown = !perm;
  } else if (result.isUpstreamTemplate) {
    result.originAccessUnknown = true; // gh missing/unauthenticated: could not check
  }

  result.needsRepo =
    (result.isUpstreamTemplate && !result.isTemplateMaintainer && !result.originAccessUnknown) || !remoteUrl;

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// gh-context Subcommand
// Returns the authenticated GitHub username, token scopes (incl. whether the
// "workflow" scope is granted), and the orgs the user belongs to. Consumed by
// /deploy-to-dev to confirm the right account/org BEFORE creating any repo.
// ---------------------------------------------------------------------------

async function runGhContext() {
  const result = {
    success: false,
    ghInstalled: false,
    ghAuthenticated: false,
    username: null,
    scopes: [],
    hasWorkflowScope: false,
    orgs: [],
  };

  if (!tryExec('gh --version')) {
    result.error = 'gh_not_installed';
    result.hint = os.platform() === 'darwin'
      ? 'brew install gh'
      : 'See https://cli.github.com/manual/installation';
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  result.ghInstalled = true;

  // gh auth status writes to stderr; capture both via tryExecResult
  const status = tryExecResult('gh auth status');
  if (!status.success) {
    result.error = 'gh_not_authenticated';
    result.hint = 'Run: gh auth login';
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  result.ghAuthenticated = true;

  // Parse scopes from `gh auth status` output. Format example:
  //   "Token scopes: 'gist', 'read:org', 'repo', 'workflow'"
  const statusText = `${status.stdout || ''}\n${status.stderr || ''}`;
  const scopeLine = statusText.match(/Token scopes?:\s*(.+)/i);
  if (scopeLine) {
    result.scopes = scopeLine[1]
      .split(',')
      .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
  }
  result.hasWorkflowScope = result.scopes.includes('workflow');

  // Authenticated username
  const username = tryExec('gh api user --jq .login');
  if (username) result.username = username.trim();

  // Orgs the user is a member of
  const orgsOut = tryExec("gh api user/orgs --jq '.[].login'");
  if (orgsOut) {
    result.orgs = orgsOut.split('\n').map(s => s.trim()).filter(Boolean);
  }

  result.success = !!(result.username);
  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// github-setup Subcommand
// ---------------------------------------------------------------------------

async function runGithubSetup(args) {
  const repoName = args['repo-name'];
  // Optional: target owner (user or org). When provided, the repo is created as
  // OWNER/REPO so it lands under that org instead of the authenticated user's
  // personal account. Without OWNER/, `gh repo create REPO` always uses the
  // user's account, which has caused org-targeted deploys to land personally.
  const owner = args['owner'];
  // Optional: --no-push creates the repo and remote without pushing, so the
  // caller can set Actions secrets before the first push triggers CI.
  const push = args['no-push'] !== 'true';

  if (!repoName) {
    console.error(JSON.stringify({
      success: false,
      error: 'Missing required argument: --repo-name',
    }));
    process.exit(1);
  }

  const result = {
    success: true,
    steps: [],
    repoUrl: null,
    remoteUrl: null,
    requestedOwner: owner || null,
    actualOwner: null,
    upstreamPreserved: false,
  };

  // Check gh is installed
  const ghVersion = tryExec('gh --version');
  if (!ghVersion) {
    console.log(JSON.stringify({
      success: false,
      error: 'gh_not_installed',
      installHint: os.platform() === 'darwin' ? 'brew install gh' : 'See https://cli.github.com/manual/installation',
    }));
    return;
  }

  // Check gh auth
  const ghAuth = tryExecResult('gh auth status');
  if (!ghAuth.success) {
    console.log(JSON.stringify({
      success: false,
      error: 'gh_not_authenticated',
      hint: 'Run: gh auth login',
    }));
    return;
  }

  // Check if origin points to template — rename to upstream
  const currentOrigin = tryExec('git remote get-url origin');
  if (currentOrigin) {
    const isTemplate = isTemplateRepo(currentOrigin);

    if (isTemplate) {
      // Check if upstream already exists
      const existingUpstream = tryExec('git remote get-url upstream');
      if (!existingUpstream) {
        tryExec('git remote rename origin upstream');
        result.upstreamPreserved = true;
        result.steps.push('Renamed template origin to upstream');
      } else {
        // upstream already exists, just remove origin
        tryExec('git remote remove origin');
        result.upstreamPreserved = true;
        result.steps.push('Removed template origin (upstream already exists)');
      }
    } else {
      // Origin exists but isn't template — user may already have their own repo
      console.log(JSON.stringify({
        success: false,
        error: 'origin_exists',
        currentOrigin,
        hint: 'Origin remote already points to a non-template repo. Remove it first if you want to create a new one.',
      }));
      return;
    }
  }

  // Create private repo via gh CLI. When OWNER is given, pass OWNER/REPO so the
  // repo is created under that user or org. Without OWNER/, gh always defaults
  // to the authenticated user's personal account.
  const repoArg = owner ? `${owner}/${repoName}` : repoName;
  const createResult = tryExecResult(
    `gh repo create "${repoArg}" --private --source=. --remote=origin${push ? ' --push' : ''}`,
    { timeout: 60000 }
  );

  if (!createResult.success) {
    const errorOutput = createResult.stderr || createResult.stdout || '';
    let error = 'repo_create_failed';
    if (errorOutput.includes('already exists')) {
      error = 'repo_exists';
    }
    console.log(JSON.stringify({
      success: false,
      error,
      requestedOwner: owner || null,
      detail: errorOutput.substring(0, 500),
    }));
    return;
  }

  result.steps.push('Created private GitHub repository');

  // Get the new remote URL
  const newOrigin = tryExec('git remote get-url origin');
  result.remoteUrl = newOrigin;

  // Derive repo URL from remote
  if (newOrigin) {
    result.repoUrl = newOrigin
      .replace(/\.git$/, '')
      .replace(/^git@github\.com:/, 'https://github.com/');

    // Extract the actual owner from the new remote URL and verify it matches.
    // GitHub usernames/orgs are case-preserved but URL matches are
    // case-insensitive, so compare with toLowerCase.
    const ownerMatch = newOrigin.match(/github\.com[:/]([^/]+)\//);
    result.actualOwner = ownerMatch ? ownerMatch[1] : null;

    if (owner && result.actualOwner &&
        result.actualOwner.toLowerCase() !== owner.toLowerCase()) {
      // The repo was created somewhere other than what /deploy-to-dev intended
      // (the historical bug — personal account instead of the selected org).
      console.log(JSON.stringify({
        success: false,
        error: 'owner_mismatch',
        requestedOwner: owner,
        actualOwner: result.actualOwner,
        remoteUrl: newOrigin,
        hint: `Repo landed under '${result.actualOwner}' instead of '${owner}'. Delete it (gh repo delete ${result.actualOwner}/${repoName} --yes) or transfer it (gh repo transfer ${result.actualOwner}/${repoName} ${owner}), then re-run /deploy-to-dev.`,
      }, null, 2));
      return;
    }
  }

  result.steps.push(`New origin: ${newOrigin}`);

  // The template stays behind as `upstream`. Without a default, gh commands
  // run later (gh pr create, gh secret set, ...) fail on "multiple remotes" or
  // resolve the template, so point gh at the product now.
  const productRepo = parseGithubRepo(newOrigin);
  if (productRepo) {
    if (tryExecResult(`gh repo set-default ${productRepo}`).success) {
      result.steps.push(`Set gh default repo to ${productRepo}`);
    } else {
      // The repo exists and is pushed, so this is a warning, not a failure.
      result.warning = `Could not set the gh default repo. Run: gh repo set-default ${productRepo}`;
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// convex-deploy-key Subcommand
// ---------------------------------------------------------------------------

async function runConvexDeployKey() {
  const result = {
    success: false,
    steps: [],
  };

  // Step 1: Read auth token from ~/.convex/config.json
  const convexConfigPath = path.join(os.homedir(), '.convex', 'config.json');
  if (!fs.existsSync(convexConfigPath)) {
    console.log(JSON.stringify({
      success: false,
      error: 'not_logged_in',
      hint: 'Run: npx convex dev to log in first',
    }));
    return;
  }

  let convexConfig;
  try {
    convexConfig = JSON.parse(fs.readFileSync(convexConfigPath, 'utf-8'));
  } catch {
    console.log(JSON.stringify({
      success: false,
      error: 'config_parse_error',
      hint: 'Could not parse ~/.convex/config.json. Try running: npx convex dev',
    }));
    return;
  }

  const accessToken = convexConfig.accessToken;
  if (!accessToken) {
    console.log(JSON.stringify({
      success: false,
      error: 'not_logged_in',
      hint: 'No access token found. Run: npx convex dev to log in',
    }));
    return;
  }

  result.steps.push('Read Convex access token from config');

  // Step 2: Read dev deployment name from .env.local
  const envContent = readEnvFile(ENV_FILE);
  const devDeployment = getEnvValue(envContent, 'CONVEX_DEPLOYMENT');

  if (!devDeployment || devDeployment.includes('your_') || devDeployment === '') {
    console.log(JSON.stringify({
      success: false,
      error: 'no_dev_deployment',
      hint: 'CONVEX_DEPLOYMENT not found in .env.local. Run: npx convex dev first',
    }));
    return;
  }

  // Strip prefix (e.g., "dev:" prefix)
  const devName = devDeployment.replace(/^dev:/, '');
  result.steps.push(`Found dev deployment: ${devName}`);

  const headers = {
    'Authorization': `Bearer ${accessToken}`,
    'Convex-Client': 'deploy-script',
    'Content-Type': 'application/json',
  };

  // Step 3: Get deployment info to find project ID
  let projectId;
  try {
    const deployResp = await fetch(`https://api.convex.dev/api/deployments/${devName}`, {
      headers,
    });

    if (!deployResp.ok) {
      if (deployResp.status === 401 || deployResp.status === 403) {
        console.log(JSON.stringify({
          success: false,
          error: 'auth_expired',
          hint: 'Convex auth token expired. Run: npx convex dev to refresh',
        }));
        return;
      }
      throw new Error(`API returned ${deployResp.status}: ${await deployResp.text()}`);
    }

    const deployInfo = await deployResp.json();
    projectId = deployInfo.projectId;
    result.steps.push(`Found project ID: ${projectId}`);
  } catch (err) {
    console.log(JSON.stringify({
      success: false,
      error: 'api_error',
      detail: err.message,
      hint: 'Could not get deployment info from Convex API',
    }));
    return;
  }

  // Step 4: List deployments to find the production one
  let prodDeploymentName;
  try {
    const listResp = await fetch(`https://api.convex.dev/api/projects/${projectId}/deployments`, {
      headers,
    });

    if (!listResp.ok) {
      throw new Error(`API returned ${listResp.status}: ${await listResp.text()}`);
    }

    const deployments = await listResp.json();
    const prodDeployment = (deployments || []).find(
      d => d.deploymentType === 'prod'
    );

    if (!prodDeployment) {
      console.log(JSON.stringify({
        success: false,
        error: 'no_prod_deployment',
        hint: 'No production deployment found. Create one in Convex Dashboard → Settings → Deploy Keys',
      }));
      return;
    }

    prodDeploymentName = prodDeployment.name;
    result.steps.push(`Found production deployment: ${prodDeploymentName}`);
  } catch (err) {
    console.log(JSON.stringify({
      success: false,
      error: 'api_error',
      detail: err.message,
      hint: 'Could not list deployments from Convex API',
    }));
    return;
  }

  // Step 5: Create deploy key for the production deployment
  try {
    const keyResp = await fetch(
      `https://api.convex.dev/api/deployments/${prodDeploymentName}/create_deploy_key`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Production - auto-generated' }),
      }
    );

    if (!keyResp.ok) {
      throw new Error(`API returned ${keyResp.status}: ${await keyResp.text()}`);
    }

    const keyData = await keyResp.json();
    const deployKey = keyData.key || keyData.deployKey;

    if (!deployKey) {
      throw new Error('No deploy key in API response');
    }

    // Saved straight to .env.local under a name the Convex CLI ignores, and
    // never printed: the key must not land in a transcript, Doppler or Vercel.
    try {
      result.savedTo = saveConvexProdKey(deployKey, ROOT_DIR);
    } catch (saveErr) {
      // The key exists in Convex but is not stored anywhere: say so, so the
      // operator revokes it instead of silently generating another one.
      console.log(JSON.stringify({
        success: false,
        error: 'key_save_failed',
        prodDeploymentName,
        detail: saveErr.message,
        hint: 'Convex issued a production deploy key named "Production - auto-generated", but it could not be saved to .env.local (it was not printed). ' +
          'Revoke it in Convex Dashboard → Production → Settings → Deploy Keys, fix the .env.local problem, then run this again.',
      }));
      return;
    }
    result.success = true;
    result.prodDeploymentName = prodDeploymentName;
    result.steps.push('Generated production deploy key');
    result.steps.push(`Saved it to ${result.savedTo} as ${PROD_KEY_NAME} (gitignored); it is not printed`);
    const warning = envLocalProdKeyWarning(ROOT_DIR);
    if (warning) result.warnings = [warning];
  } catch (err) {
    console.log(JSON.stringify({
      success: false,
      error: 'key_creation_failed',
      detail: err.message,
      hint: 'Could not create deploy key. Try generating one manually in Convex Dashboard → Settings → Deploy Keys',
    }));
    return;
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// validate-keys Subcommand
// ---------------------------------------------------------------------------

async function runValidateKeys(args) {
  // Validate key prefixes (accept both dev and prod keys)
  const requireProd = args['require-prod'] === 'true';

  // Without the flags: env var, then Doppler (prd with --require-prod, else
  // dev), then .env.local. The optional deploy key is only looked up for
  // --require-prod; a development setup can hold a dev deploy key.
  const pk = secretInput(args, 'clerk-pk', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', { prod: requireProd });
  const sk = secretInput(args, 'clerk-sk', 'CLERK_SECRET_KEY', { prod: requireProd });
  exitIfMissing(pk, sk);
  const clerkPk = pk.value;
  const clerkSk = sk.value;
  const deployKey = requireProd ? deployKeyInput(args).value : args['deploy-key'];

  const result = {
    success: true,
    steps: [],
    frontendApiUrl: null,
    jwtTemplateCreated: false,
  };

  const validPkPrefixes = requireProd ? ['pk_live_'] : ['pk_test_', 'pk_live_'];
  const validSkPrefixes = requireProd ? ['sk_live_'] : ['sk_test_', 'sk_live_'];

  if (!validPkPrefixes.some(p => clerkPk.startsWith(p))) {
    console.log(JSON.stringify({
      success: false,
      error: 'invalid_pk',
      hint: requireProd
        ? 'Publishable key must start with pk_live_ for production'
        : 'Publishable key must start with pk_test_ or pk_live_',
    }));
    return;
  }

  if (!validSkPrefixes.some(p => clerkSk.startsWith(p))) {
    console.log(JSON.stringify({
      success: false,
      error: 'invalid_sk',
      hint: requireProd
        ? 'Secret key must start with sk_live_ for production'
        : 'Secret key must start with sk_test_ or sk_live_',
    }));
    return;
  }

  const keyType = clerkPk.startsWith('pk_live_') ? 'production' : 'development';
  result.keyType = keyType;
  result.steps.push(`Key prefixes validated (${keyType} keys)`);

  // Validate deploy key format if provided
  if (deployKey) {
    if (!deployKey.startsWith('prod:') || !deployKey.includes('|')) {
      console.log(JSON.stringify({
        success: false,
        error: 'invalid_deploy_key',
        hint: 'Deploy key must start with prod: and contain | separator',
      }));
      return;
    }
    result.steps.push('Deploy key format validated');
  }

  // Test Clerk API with production keys
  const clerk = createClerkClient({ secretKey: clerkSk });
  try {
    await clerk.users.getCount();
    result.steps.push('Clerk production API connection verified');
  } catch (err) {
    console.log(JSON.stringify({
      success: false,
      error: 'clerk_api_failed',
      detail: err.message,
      hint: 'Could not connect to Clerk with production keys. Verify the keys are correct.',
    }));
    return;
  }

  // Derive frontend API URL from the publishable key. A decoded value that
  // contains a dot IS the frontend API host — production custom domains decode
  // to e.g. `clerk.example.com`, which the old `.clerk.` substring guard
  // missed (no leading dot), producing `clerk.<domain>.clerk.accounts.dev`, a
  // host that does not exist. Only a bare slug needs the accounts.dev suffix.
  try {
    const pkParts = clerkPk.split('_');
    const encoded = pkParts[pkParts.length - 1];
    const decoded = Buffer.from(encoded, 'base64').toString('utf-8');
    const cleanDomain = decoded.replace(/\$$/, '');
    result.frontendApiUrl = cleanDomain.includes('.')
      ? `https://${cleanDomain}`
      : `https://${cleanDomain}.clerk.accounts.dev`;
    result.steps.push(`Derived frontend API URL: ${result.frontendApiUrl}`);
  } catch (err) {
    result.steps.push(`Warning: Could not derive frontend API URL: ${err.message}`);
  }

  // The derivation is a convenience; Clerk's own /v1/domains is the authority.
  // When it answers and disagrees, its value wins.
  try {
    const domainsRes = await fetch('https://api.clerk.com/v1/domains', {
      headers: { Authorization: `Bearer ${clerkSk}` },
    });
    if (domainsRes.ok) {
      const domains = (await domainsRes.json()).data || [];
      const primary = domains.find((d) => d.frontend_api_url) || domains[0];
      const authority = primary?.frontend_api_url
        || (primary?.frontend_api ? `https://${primary.frontend_api}` : null);
      if (authority && authority !== result.frontendApiUrl) {
        result.steps.push(`Frontend API corrected against Clerk /v1/domains: ${authority} (derived ${result.frontendApiUrl})`);
        result.frontendApiUrl = authority;
      } else if (authority) {
        result.steps.push('Frontend API URL confirmed against Clerk /v1/domains');
      }
    }
  } catch {
    // Offline or a restricted key — the derived value stands.
  }

  // Create JWT template "convex" on production instance (idempotent)
  try {
    const existingTemplates = await clerk.jwtTemplates.list();
    const convexTemplate = existingTemplates.data?.find(
      t => t.name?.toLowerCase() === 'convex'
    );

    // 300s (5m) — see the rationale in scripts/setup.mjs; dev and prod must match.
    const CONVEX_JWT_LIFETIME_SEC = 300;
    if (convexTemplate) {
      // Converge in BOTH directions: a `<` test would only ever raise the
      // lifetime, silently skipping templates already set to a longer value.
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
        result.jwtTemplateCreated = false;
        result.steps.push(
          `Updated JWT template "convex" on production (lifetime ${CONVEX_JWT_LIFETIME_SEC}s)`
        );
      } else {
        result.steps.push('JWT template "convex" already exists on production');
        result.jwtTemplateCreated = false;
      }
    } else {
      await clerk.jwtTemplates.create({
        name: 'convex',
        claims: { aud: 'convex' },
        lifetime: CONVEX_JWT_LIFETIME_SEC,
      });
      result.jwtTemplateCreated = true;
      result.steps.push(
        `Created JWT template "convex" on production (lifetime ${CONVEX_JWT_LIFETIME_SEC}s)`
      );
    }
  } catch (err) {
    result.steps.push(`Warning: JWT template creation failed: ${err.message}`);
    result.jwtTemplateCreated = false;
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// convex-deploy-functions Subcommand
// ---------------------------------------------------------------------------

async function runConvexDeployFunctions(args) {
  const dk = deployKeyInput(args);
  exitIfMissing(dk);
  const deployKey = dk.value;

  const result = {
    success: false,
    steps: [],
  };

  try {
    const output = execSync('npx convex deploy', {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 120000,
      env: prodConvexEnv(deployKey),
    });

    result.success = true;
    result.steps.push('Convex functions deployed to production');

    // Try to extract production URL from output or derive from deploy key
    const deploymentName = deployKey.split('|')[0].replace('prod:', '');
    result.prodUrl = `https://${deploymentName}.convex.cloud`;
    result.prodSiteUrl = `https://${deploymentName}.convex.site`;
    result.steps.push(`Production URL: ${result.prodUrl}`);
    result.steps.push(`HTTP Actions URL: ${result.prodSiteUrl}`);

    if (output) {
      const lines = output.split('\n').filter(l => l.trim());
      if (lines.length > 0) {
        result.steps.push(`CLI output: ${lines.slice(-3).join(' | ')}`);
      }
    }
  } catch (err) {
    const errOutput = ((err.stdout || '') + (err.stderr || '')).trim();
    console.log(JSON.stringify({
      success: false,
      error: 'deploy_failed',
      detail: errOutput.substring(0, 1000),
      hint: 'Convex deploy failed. Check that the deploy key is valid.',
    }));
    return;
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// prod-webhook Subcommand
// ---------------------------------------------------------------------------

async function runProdWebhook(args) {
  const convexSiteUrl = args['convex-site-url'];
  const adminEmail = args['admin-email'];

  if (!convexSiteUrl) {
    console.error(JSON.stringify({
      success: false,
      error: 'Missing required argument: --convex-site-url',
    }));
    process.exit(1);
  }
  const sk = secretInput(args, 'clerk-sk', 'CLERK_SECRET_KEY', { prod: true });
  exitIfMissing(sk);
  const clerkSk = sk.value;

  const result = {
    success: false,
    steps: [],
    webhookSecret: null,
    endpointUrl: null,
  };

  const webhookEndpointUrl = `${convexSiteUrl}/clerk-users-webhook`;
  result.endpointUrl = webhookEndpointUrl;

  const clerk = createClerkClient({ secretKey: clerkSk });

  try {
    // Ensure Svix app exists
    try {
      await clerk.webhooks.createSvixApp();
      result.steps.push('Created Svix app for Clerk production webhooks');
    } catch {
      result.steps.push('Svix app already configured');
    }

    // Get one-time token from Clerk's Svix auth URL
    const svixAuth = await clerk.webhooks.generateSvixAuthURL();
    const svixUrl = svixAuth.svix_url;
    const keyMatch = svixUrl.match(/key=([^&]+)/);
    if (!keyMatch) throw new Error('Could not extract key from Svix auth URL');

    const decoded = JSON.parse(Buffer.from(keyMatch[1], 'base64').toString('utf-8'));
    const { appId, oneTimeToken, region } = decoded;
    const svixBaseUrl = region === 'eu' ? 'https://api.eu.svix.com' : 'https://api.svix.com';

    // Exchange one-time token for Svix API token
    const tokenResp = await fetch(`${svixBaseUrl}/api/v1/auth/one-time-token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oneTimeToken, appId }),
    });
    if (!tokenResp.ok) {
      throw new Error(`Svix token exchange failed: ${tokenResp.status} ${await tokenResp.text()}`);
    }
    const { token: svixToken } = await tokenResp.json();
    result.steps.push('Exchanged Svix one-time token for API token');

    // Create Svix client
    const { Svix } = await import('svix');
    const svix = new Svix(svixToken, { serverUrl: svixBaseUrl });

    // Check for existing endpoint with same URL (idempotent)
    const existing = await svix.endpoint.list(appId);
    const existingEp = existing.data?.find(ep => ep.url === webhookEndpointUrl);

    let endpointId;
    if (existingEp) {
      endpointId = existingEp.id;
      result.steps.push('Production webhook endpoint already exists, reusing');
    } else {
      const endpoint = await svix.endpoint.create(appId, {
        url: webhookEndpointUrl,
        description: 'Convex clerk-users-webhook (production)',
        // svix 2 renamed filterTypes to eventTypes and silently drops the old key.
        eventTypes: [
          'user.created',
          'user.updated',
          'user.deleted',
          'paymentAttempt.updated',
        ],
      });
      endpointId = endpoint.id;
      result.steps.push('Created production webhook endpoint via Svix');
    }

    // Get the webhook signing secret
    const secret = await svix.endpoint.getSecret(appId, endpointId);
    result.webhookSecret = secret.key;
    result.success = true;
    result.steps.push('Retrieved webhook signing secret');
  } catch (err) {
    result.steps.push(`Webhook creation failed: ${err.message}`);
    result.manualSteps = [
      'Create webhook manually in Clerk Dashboard (Production):',
      `  1. Go to Clerk Dashboard → Configure → Webhooks → Add Endpoint`,
      `  2. Endpoint URL: ${webhookEndpointUrl}`,
      `  3. Subscribe to events: user.created, user.updated, user.deleted, paymentAttempt.updated`,
      `  4. Click Create, copy the Signing Secret (whsec_...)`,
    ];
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// convex-prod-env Subcommand
// ---------------------------------------------------------------------------

async function runConvexProdEnv(args) {
  const frontendApiUrl = args['frontend-api-url'];
  const adminEmail = args['admin-email'];

  const dk = deployKeyInput(args);
  exitIfMissing(dk);
  const deployKey = dk.value;
  // Optional. .env.local never holds it (it lives in Convex env), and a
  // development whsec_ looks the same as a production one, so it is not read
  // from there.
  const webhookSecret = secretInput(args, 'webhook-secret', 'CLERK_WEBHOOK_SECRET', { prod: true, localFile: false }).value;

  const result = {
    success: true,
    steps: [],
    varsSet: [],
  };

  const envVars = {};
  if (webhookSecret) envVars['CLERK_WEBHOOK_SECRET'] = webhookSecret;
  if (frontendApiUrl) {
    envVars['NEXT_PUBLIC_CLERK_FRONTEND_API_URL'] = frontendApiUrl;
    envVars['CLERK_JWT_ISSUER_DOMAIN'] = frontendApiUrl;
  }
  if (adminEmail) envVars['ADMIN_EMAIL'] = adminEmail;

  // SECURITY_LOG_KEY must match what the Vercel app sends. Legacy mode sources
  // Vercel's copy from .env.local (see runVercelEnv), so take the same value
  // here. An install that predates the key gets one minted and written back
  // so the later vercel-env step picks up the identical value.
  const securityLogKey = ensureSecurityLogKey();
  if (securityLogKey.generated) {
    result.steps.push('Generated SECURITY_LOG_KEY and added it to .env.local');
  }
  envVars['SECURITY_LOG_KEY'] = securityLogKey.value;

  for (const [key, value] of Object.entries(envVars)) {
    try {
      execFileSync('npx', ['convex', 'env', 'set', key], {
        cwd: ROOT_DIR,
        input: String(value),
        stdio: 'pipe',
        timeout: 30000,
        env: prodConvexEnv(deployKey),
      });
      result.varsSet.push(key);
      result.steps.push(`Set Convex production env var: ${key}`);
    } catch (err) {
      result.steps.push(`Failed to set ${key}: ${err.message}`);
      result.success = false;
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// vercel-env-dev Subcommand (reads everything from .env.local, no args needed)
// ---------------------------------------------------------------------------

async function runVercelEnvDev() {
  // Doppler mode: only DOPPLER_TOKEN ever lives in Vercel; everything else
  // is fetched at build/runtime. Delegate to the Doppler-aware subcommand.
  if (isDopplerEnabled()) {
    return runVercelEnvDoppler({ env: 'development', config: 'dev' });
  }

  // Legacy-mode gate: same as Doppler mode but the marker lives in Vercel
  // env (production target) instead of Doppler. See checkProdPromoted().
  const cliArgs = parseArgs(process.argv);
  const forceOverwriteProd = cliArgs['force-overwrite-prod'] === 'true';
  if (!forceOverwriteProd) {
    const { promoted, promotedAt, unreadable } = checkProdPromoted();
    if (unreadable) {
      emitProdMarkerUnreadableError();
      process.exit(1);
    }
    if (promoted) {
      emitProdPromotedGateError(promotedAt);
      process.exit(1);
    }
  }

  const result = {
    success: true,
    steps: [],
    varsSet: [],
  };

  const envContent = readEnvFile(ENV_FILE);

  // Keys to read from .env.local and set on Vercel
  const keysToRead = [
    'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
    'CLERK_SECRET_KEY',
    'NEXT_PUBLIC_CLERK_FRONTEND_API_URL',
    'NEXT_PUBLIC_CONVEX_URL',
    'NEXT_PUBLIC_SITE_NAME',
    'CSRF_SECRET',
    'SESSION_SECRET',
    'SECURITY_LOG_KEY',
    'NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL',
    'NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL',
    'NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL',
    'NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL',
  ];

  // Optional keys
  const optionalKeys = ['GEMINI_API_KEY'];

  const envVars = {};

  for (const key of keysToRead) {
    const val = getEnvValue(envContent, key);
    if (val && val.trim() && !val.includes('your_') && !val.includes('<')) {
      envVars[key] = val;
    } else {
      result.steps.push(`Warning: ${key} not found or is a placeholder in .env.local`);
    }
  }

  for (const key of optionalKeys) {
    const val = getEnvValue(envContent, key);
    if (val && val.trim()) {
      envVars[key] = val;
    }
  }

  if (Object.keys(envVars).length === 0) {
    console.log(JSON.stringify({
      success: false,
      error: 'no_env_vars',
      hint: 'No valid environment variables found in .env.local. Run /install first.',
    }));
    return;
  }

  for (const [key, value] of Object.entries(envVars)) {
    try {
      execFileSync('vercel', ['env', 'add', key, 'production', '--force'], {
        cwd: ROOT_DIR,
        input: value,
        stdio: 'pipe',
        timeout: 30000,
      });
      result.varsSet.push(key);
      result.steps.push(`Set Vercel env var: ${key}`);
    } catch (err) {
      const errMsg = ((err.stderr || '') + (err.stdout || '')).trim();
      result.steps.push(`Failed to set ${key}: ${errMsg.substring(0, 200)}`);
      result.success = false;
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// vercel-env Subcommand
// ---------------------------------------------------------------------------

async function runVercelEnv(args) {
  // Doppler mode: only DOPPLER_TOKEN lives in Vercel — production keys are
  // sourced from the Doppler `prd` config at build/runtime, not pushed here.
  if (isDopplerEnabled()) {
    return runVercelEnvDoppler({ env: 'production', config: 'prd', 'deploy-key': args['deploy-key'] });
  }

  const frontendApiUrl = args['frontend-api-url'];
  const siteName = args['site-name'];

  const convexUrl = args['convex-url'];

  if (!frontendApiUrl || !siteName) {
    console.error(JSON.stringify({
      success: false,
      error: 'Missing required arguments: --frontend-api-url, --site-name',
    }));
    process.exit(1);
  }
  // Legacy mode: flag, then env var, then .env.local (production values only).
  const pk = secretInput(args, 'clerk-pk', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', { prod: true });
  const sk = secretInput(args, 'clerk-sk', 'CLERK_SECRET_KEY', { prod: true });
  exitIfMissing(pk, sk);
  const clerkPk = pk.value;
  const clerkSk = sk.value;

  const result = {
    success: true,
    steps: [],
    varsSet: [],
  };

  // Read secrets from .env.local (reuse existing ones)
  const envContent = readEnvFile(ENV_FILE);
  const csrfSecret = getEnvValue(envContent, 'CSRF_SECRET') || crypto.randomBytes(32).toString('base64url');
  const sessionSecret = getEnvValue(envContent, 'SESSION_SECRET') || crypto.randomBytes(32).toString('base64url');

  // Build the env vars map. CONVEX_DEPLOY_KEY is deliberately absent: Vercel
  // only builds the app (vercel.json runs no `convex deploy`), and a deploy
  // key in the app's env would let anyone who reads that env push their own
  // functions to the production backend. The operator deploys Convex.
  const envVars = {
    'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': clerkPk,
    'CLERK_SECRET_KEY': clerkSk,
    'NEXT_PUBLIC_CLERK_FRONTEND_API_URL': frontendApiUrl,
    'NEXT_PUBLIC_SITE_NAME': siteName,
    'CSRF_SECRET': csrfSecret,
    'SESSION_SECRET': sessionSecret,
    // Same value convex-prod-env mirrored into Convex; both read .env.local.
    'SECURITY_LOG_KEY': ensureSecurityLogKey().value,
    'NEXT_PUBLIC_CLERK_SIGN_IN_FORCE_REDIRECT_URL': '/dashboard',
    'NEXT_PUBLIC_CLERK_SIGN_UP_FORCE_REDIRECT_URL': '/dashboard',
    'NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL': '/dashboard',
    'NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL': '/dashboard',
  };

  // NEXT_PUBLIC_CONVEX_URL is needed at runtime for server-side code
  // (middleware, rate limiting, CSRF validation use ConvexHttpClient)
  if (convexUrl) {
    envVars['NEXT_PUBLIC_CONVEX_URL'] = convexUrl;
  }

  // Optional: GEMINI_API_KEY if present
  const geminiKey = getEnvValue(envContent, 'GEMINI_API_KEY');
  if (geminiKey && geminiKey.trim()) {
    envVars['GEMINI_API_KEY'] = geminiKey;
  }

  // Optional: Google OAuth credentials if provided
  if (args['google-client-id']) {
    envVars['GOOGLE_CLIENT_ID'] = args['google-client-id'];
  }
  if (args['google-client-secret']) {
    envVars['GOOGLE_CLIENT_SECRET'] = args['google-client-secret'];
  }

  for (const [key, value] of Object.entries(envVars)) {
    try {
      // Value goes on stdin with no shell involved, so it arrives verbatim
      execFileSync('vercel', ['env', 'add', key, 'production', '--force'], {
        cwd: ROOT_DIR,
        input: value,
        stdio: 'pipe',
        timeout: 30000,
      });
      result.varsSet.push(key);
      result.steps.push(`Set Vercel env var: ${key}`);
    } catch (err) {
      const errMsg = ((err.stderr || '') + (err.stdout || '')).trim();
      result.steps.push(`Failed to set ${key}: ${errMsg.substring(0, 200)}`);
      result.success = false;
    }
  }

  // If this prod env push succeeded, drop the marker on Vercel's production
  // target so a future legacy-mode /deploy-to-dev refuses to stomp it.
  // (Doppler mode handles this in runVercelEnvDoppler.)
  if (result.success) {
    try {
      const promotedAt = new Date().toISOString();
      const r = markProdPromoted(promotedAt);
      if (r.ok) {
        result.steps.push(`Set _PROD_PROMOTED_AT=${promotedAt} (gates future /deploy-to-dev runs)`);
      } else {
        result.steps.push(`Warning: could not write _PROD_PROMOTED_AT marker: ${r.error}`);
      }
    } catch (err) {
      result.steps.push(`Warning: could not write _PROD_PROMOTED_AT marker: ${err.message}`);
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// vercel-env-doppler Subcommand (Doppler mode — runtime fetch architecture)
// ---------------------------------------------------------------------------
//
// In Doppler mode the only env vars in Vercel are DOPPLER_TOKEN (used by
// scripts/vercel-prebuild.mjs at build time AND lib/secrets.ts at runtime)
// and REVALIDATE_TOKEN (used by /api/revalidate-secrets). Everything else
// is fetched from Doppler.
//
// Defaults to dev/development if --env or --config args are not provided,
// so it's safe to invoke as `node scripts/deploy.mjs vercel-env-doppler`
// from package.json's `deploy:vercel-env` script.

async function runVercelEnvDoppler(opts = {}) {
  const args = opts && opts.env ? opts : parseArgs(process.argv);
  const vercelEnv = (args.env || 'development').toLowerCase();
  const config = (args.config || (vercelEnv === 'production' ? 'prd' : 'dev')).toLowerCase();
  const forceOverwriteProd = args['force-overwrite-prod'] === 'true' || opts.forceOverwriteProd === true;

  if (vercelEnv !== 'development' && vercelEnv !== 'preview' && vercelEnv !== 'production') {
    console.error(JSON.stringify({
      success: false,
      error: `Invalid --env "${vercelEnv}". Expected development|preview|production.`,
    }));
    process.exit(1);
  }
  if (config !== 'dev' && config !== 'prd') {
    console.error(JSON.stringify({
      success: false,
      error: `Invalid --config "${config}". Expected dev|prd.`,
    }));
    process.exit(1);
  }

  // Gate: prevent /deploy-to-dev from stomping the production target after
  // /deploy-to-prod has promoted it. Implementation in checkProdPromoted().
  if (config === 'dev' && !forceOverwriteProd) {
    const { promoted, promotedAt, unreadable } = checkProdPromoted();
    if (unreadable) {
      emitProdMarkerUnreadableError();
      process.exit(1);
    }
    if (promoted) {
      emitProdPromotedGateError(promotedAt);
      process.exit(1);
    }
  }

  // Preflight (prd only): Doppler `prd` must contain the runtime essentials before
  // we push a prd-scoped token to Vercel. Without these, the production deploy will
  // boot, fetch from Doppler at runtime, get nothing back, and 500 on first request.
  // The /deploy-to-prod skill instructs the operator to seed `prd` with `doppler
  // secrets set ... --config prd` before invoking deploy; this check enforces that.
  if (config === 'prd') {
    const REQUIRED_PRD_KEYS = [
      'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
      'CLERK_SECRET_KEY',
      'NEXT_PUBLIC_CLERK_FRONTEND_API_URL',
      'NEXT_PUBLIC_CONVEX_URL',
      'NEXT_PUBLIC_SITE_NAME',
      'CSRF_SECRET',
      'SESSION_SECRET',
      'SECURITY_LOG_KEY',
    ];
    let prdSecrets;
    try {
      prdSecrets = downloadSecrets('prd');
    } catch (err) {
      console.error(JSON.stringify({
        success: false,
        error: `Could not read Doppler prd config: ${err.message}`,
      }));
      process.exit(1);
    }
    const missing = REQUIRED_PRD_KEYS.filter(k => !prdSecrets[k]);
    if (missing.length > 0) {
      console.error(JSON.stringify({
        success: false,
        error: 'doppler_prd_incomplete',
        message: `Doppler 'prd' config is missing required keys: ${missing.join(', ')}`,
        missing,
        hint: 'Seed Doppler prd before running /deploy-to-prod. For each missing key: doppler secrets set KEY="<value>" --config prd. See .claude/commands/deploy-to-prod.md for the full list (Clerk prod PK/SK/webhook, Convex prod URL, NEXT_PUBLIC_SITE_NAME, CSRF_SECRET, SESSION_SECRET, SECURITY_LOG_KEY). The Convex deploy key does NOT go in Doppler: it stays on this machine as CONVEX_PROD_DEPLOY_KEY in .env.local.',
      }, null, 2));
      process.exit(1);
    }
  }

  // The Convex steps below need the production deploy key (prd) or must not see
  // it (dev). Check both before anything changes.
  let prodDeployKey;
  if (config === 'prd') {
    const dk = deployKeyInput(args);
    if (!dk.value) {
      console.error(JSON.stringify({ success: false, error: 'convex_deploy_key_missing', message: dk.error }, null, 2));
      process.exit(1);
    }
    prodDeployKey = dk.value;
  } else {
    const warning = envLocalProdKeyWarning(ROOT_DIR);
    if (warning) {
      console.error(JSON.stringify({ success: false, error: 'prod_deploy_key_in_env_local', message: `${warning} Nothing was changed.` }, null, 2));
      process.exit(1);
    }
  }

  const result = {
    success: true,
    mode: 'doppler',
    vercelEnv,
    dopplerConfig: config,
    steps: [],
    varsSet: [],
  };

  // 1. Issue a fresh service token for this Vercel environment.
  //    Token name encodes config so dev/prd tokens never collide.
  const tokenName = `vercel-runtime-${config}`;
  // Idempotent: a target that already has DOPPLER_TOKEN keeps it. Minting a
  // new token on every run piled up credentials, and nothing here revokes one:
  // the live deployment keeps reading the token it was built with, and
  // retiring credentials is /rotate's job, not a deploy re-run's.
  //   - dev: mint only for targets that have no DOPPLER_TOKEN yet.
  //   - prd: production must swap the dev-scoped token for a prd-scoped one the
  //     first time, so "already set" only counts once production was promoted.
  const allTargets = config === 'dev'
    ? ['development', 'preview', 'production']
    : ['production'];
  const vercelEnvs = listVercelEnv();
  if (vercelEnvs === null) {
    console.log(JSON.stringify({
      success: false,
      error: 'vercel_env_unreadable',
      message: 'Could not list the Vercel project\'s environment variables, so it is not safe to add DOPPLER_TOKEN. Nothing was changed.',
      hint: 'Check `vercel whoami` and that the project is linked (`vercel link`), then re-run.',
    }, null, 2));
    process.exit(1);
  }

  // Never add DOPPLER_TOKEN to a project that still stores its own app values.
  // The build inlines NEXT_PUBLIC_* from Vercel's variables (they win over the
  // prebuild's .env.production.local), while the server overwrites process.env
  // from Doppler at runtime. If the two disagree - e.g. Vercel holds one Clerk
  // app's publishable key and Doppler another app's secret key - every Clerk
  // handshake fails and the live site returns 500s. Such a project has to be
  // moved over with /migrate-to-doppler, which copies Vercel's values into
  // Doppler and removes them from Vercel before the token is added.
  const dopplerKeys = new Set(Object.keys(downloadSecrets(config)));
  const overlapTargets = new Set(allTargets);
  const overlapping = [...new Set(
    vercelEnvs
      .filter(e => e.key !== 'DOPPLER_TOKEN' && dopplerKeys.has(e.key) && (e.target || []).some(t => overlapTargets.has(t)))
      .map(e => e.key)
  )].sort();
  if (overlapping.length) {
    console.log(JSON.stringify({
      success: false,
      error: 'vercel_has_app_env',
      keys: overlapping,
      message: `This Vercel project already stores ${overlapping.length} app variable(s) that Doppler (${config}) also provides. Adding DOPPLER_TOKEN would mix the two sources at build and runtime and can break sign-in on the live site. Nothing was changed.`,
      hint: 'Run /migrate-to-doppler to move the Vercel values into Doppler and remove them from Vercel, then re-run this deploy. To keep this project on its own Vercel variables instead, deploy without Doppler (legacy mode).',
    }, null, 2));
    process.exit(1);
  }

  const present = new Set(vercelEnvs.filter(e => e.key === 'DOPPLER_TOKEN').flatMap(e => e.target || []));
  const keepExisting = config === 'dev' || checkProdPromoted().promoted;
  const targets = keepExisting ? allTargets.filter(t => !present.has(t)) : allTargets;
  const kept = allTargets.filter(t => !targets.includes(t));
  if (kept.length) {
    result.alreadySet = kept.map(t => `DOPPLER_TOKEN (${t})`);
    result.steps.push(`DOPPLER_TOKEN already set on ${kept.join(', ')}; left unchanged`);
  }

  let dopplerToken;
  if (targets.length) {
    try {
      dopplerToken = createServiceToken(config, tokenName);
      result.steps.push(`Issued Doppler service token (${tokenName}) for config=${config}`);
    } catch (err) {
      console.error(JSON.stringify({
        success: false,
        error: `Failed to create Doppler service token: ${err.message}`,
      }));
      process.exit(1);
    }
  }

  // 2. Ensure REVALIDATE_TOKEN exists in Doppler. Generate one if absent so
  //    the /api/revalidate-secrets route can authenticate calls from /rotate.
  const dopplerSecrets = downloadSecrets(config);
  const keysInDoppler = ['CONVEX_DEPLOY_KEY', PROD_KEY_NAME].filter((k) => dopplerSecrets[k]);
  if (keysInDoppler.length) {
    // The app downloads this config at runtime (secure-vibe-runtime skips the
    // key, but older runtimes do not). Names only, never the value.
    result.warnings = keysInDoppler.map((k) =>
      `Doppler ${config} stores ${k}, where the running app can download it. ` +
      `Delete it (doppler secrets delete ${k} --config ${config}), rotate it in the Convex dashboard, ` +
      `and keep the new production key only on this machine (${PROD_KEY_NAME} in .env.local).`);
  }
  let revalidateToken = dopplerSecrets.REVALIDATE_TOKEN;
  if (!revalidateToken || revalidateToken.length < 32) {
    revalidateToken = crypto.randomBytes(32).toString('base64url');
    setSecret('REVALIDATE_TOKEN', revalidateToken, config);
    result.steps.push(`Generated REVALIDATE_TOKEN in Doppler config=${config}`);
  }

  // 3. Push DOPPLER_TOKEN to Vercel. Which targets get it depends on the call:
  //    - /deploy-to-dev (config=dev): push to ALL THREE Vercel targets
  //      (development, preview, production) with the dev-scoped token. The
  //      script invokes `vercel deploy --prod` to keep the project's primary
  //      alias URL stable for dev testing — which makes it a "production-target"
  //      build at the Vercel layer even though it uses dev credentials. So the
  //      production target needs the dev token to make the prebuild fetch work.
  //    - /deploy-to-prod (config=prd): push only to production with the
  //      prd-scoped token. This intentionally overwrites the dev-scoped token
  //      that /deploy-to-dev left there earlier — production deploys must use
  //      prd Doppler config, not dev.
  for (const target of targets) {
    const pushed = pushVercelEnvVar('DOPPLER_TOKEN', dopplerToken, target);
    if (pushed.ok) {
      result.varsSet.push(`DOPPLER_TOKEN (${target})`);
      result.steps.push(`Set Vercel env var: DOPPLER_TOKEN (${target})`);
    } else {
      result.success = false;
      result.steps.push(`Failed to set DOPPLER_TOKEN on ${target}: ${pushed.error}`);
    }
  }

  // 4. Sync allowlisted secrets to Convex (no native Doppler integration).
  //    For prd, the child gets the key resolved above (env, never argv), so
  //    the sync and the function push below target the same deployment.
  const isProdConfig = config === 'prd';
  try {
    const sync = spawnSync(
      'node',
      ['scripts/sync-convex-env.mjs', `--config=${config}`],
      {
        cwd: ROOT_DIR, encoding: 'utf-8', stdio: 'pipe',
        env: isProdConfig ? { ...process.env, [PROD_KEY_NAME]: prodDeployKey } : devConvexEnv(),
      }
    );
    if (sync.status === 0) {
      result.steps.push(`Synced Convex env (${config}): ${(sync.stdout || '').trim().split('\n').pop()}`);
    } else {
      result.success = false;
      result.steps.push(`Convex sync failed: ${(sync.stderr || sync.stdout || '').trim()}`);
    }
  } catch (err) {
    result.success = false;
    result.steps.push(`Convex sync error: ${err.message}`);
  }

  // 4b. Re-push Convex so auth.config.ts picks up the env vars just synced.
  //
  // Syncing env vars does NOT activate Clerk as an auth provider: Convex
  // evaluates auth.config.ts at push time, so provider config only changes when
  // functions are pushed. Convex's docs: "You must run `npx convex dev` or
  // `npx convex deploy` after adding a new provider to sync the configuration
  // to your backend."
  //
  // This is the safety net for install -> deploy-to-dev where the user never
  // ran local `convex dev`: without it the Vercel site's first login fails with
  // "no auth provider found (no providers configured)".
  //
  // NOTE: `convex deploy` takes no --yes flag; the CLI hard-errors on unknown
  // options, which would make this silently never run.
  if (result.success !== false) {
    const isProd = isProdConfig;
    const cmd = isProd ? 'npx convex deploy' : 'npx convex dev --once';
    const convexEnv = isProd ? prodConvexEnv(prodDeployKey) : devConvexEnv();
    let detail = '';
    try {
      execSync(cmd, { cwd: ROOT_DIR, encoding: 'utf-8', stdio: 'pipe', timeout: 180000, env: convexEnv });
    } catch (err) {
      detail = ((err.stdout || '') + (err.stderr || '') + (err.message || '')).trim().substring(0, 800);
    }
    // Exit code is not evidence — verify what the deployment actually serves.
    let live = false;
    try {
      const spec = JSON.parse(
        execSync(`npx convex function-spec${isProd ? ' --prod' : ''}`, {
          cwd: ROOT_DIR, encoding: 'utf-8', stdio: 'pipe', timeout: 60000, env: convexEnv,
        })
      );
      live = Array.isArray(spec.functions) &&
        spec.functions.some((f) => typeof f?.identifier === 'string' && f.identifier.startsWith('users.js:'));
    } catch {
      live = false;
    }
    if (live) {
      result.steps.push(`Re-pushed Convex (${config}) so auth.config.ts picks up the Clerk issuer (verified live)`);
    } else {
      result.success = false;
      result.error = 'convex_push_failed';
      result.steps.push(
        `Convex re-push after env sync failed (${config}): ${detail || 'no functions are being served'}`
      );
      result.steps.push(
        `Warning: run \`${cmd}\` so auth.config.ts activates the Clerk issuer domain. ` +
          'Until then, logging in on the deployed site fails with "no providers configured".'
      );
    }
  }

  // 5. If this was a successful prd run, drop a marker so a future
  //    /deploy-to-dev knows the production target has been promoted and
  //    refuses to overwrite it. See checkProdPromoted() for storage details.
  if (config === 'prd' && result.success) {
    try {
      const promotedAt = new Date().toISOString();
      const r = markProdPromoted(promotedAt);
      if (r.ok) {
        result.steps.push(`Set _PROD_PROMOTED_AT=${promotedAt} (gates future /deploy-to-dev runs)`);
      } else {
        result.steps.push(`Warning: could not write _PROD_PROMOTED_AT marker: ${r.error}`);
      }
    } catch (err) {
      result.steps.push(`Warning: could not write _PROD_PROMOTED_AT marker: ${err.message}`);
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

// Every variable stored on the linked Vercel project: [{ key, target: [...] }].
// Returns null when the list can't be read, so callers don't mistake a failed
// lookup for "nothing is set".
function listVercelEnv() {
  const r = spawnSync('vercel', ['env', 'ls', '--json'], { cwd: ROOT_DIR, encoding: 'utf-8', timeout: 30000 });
  if (r.status !== 0) return null;
  try {
    const out = r.stdout || '';
    const { envs } = JSON.parse(out.slice(out.indexOf('{')));
    return Array.isArray(envs) ? envs : null;
  } catch {
    return null;
  }
}

// Helper: push a single value to Vercel env, replacing any existing one.
function pushVercelEnvVar(key, value, vercelEnv) {
  try {
    // `--force` overwrites an existing variable in place. Do NOT remove first:
    // Vercel CLI 66 refuses `env rm --yes` from an agent session (removals need a
    // person's approval), which left the old variable there and made the add fail
    // with "already been added" on every re-run. The value goes on stdin so it
    // stays out of argv (`ps`, shell history); `--yes` accepts the default of all
    // preview branches instead of prompting.
    const add = spawnSync('vercel', ['env', 'add', key, '--environment', vercelEnv, '--force', '--yes'], {
      cwd: ROOT_DIR,
      input: value,
      encoding: 'utf-8',
      timeout: 30000,
    });
    if (add.status !== 0) {
      return { ok: false, error: ((add.stderr || '') + (add.stdout || '')).trim().slice(0, 200) };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// ---------------------------------------------------------------------------
// Production-promoted gate (works in both Doppler and legacy modes)
// ---------------------------------------------------------------------------
//
// Both /deploy-to-dev and /deploy-to-prod target the same Vercel project's
// production target (the script uses `vercel deploy --prod` to keep the
// primary URL stable for dev testing). After /deploy-to-prod has promoted
// the production target, running /deploy-to-dev would replace prod-scoped
// credentials with dev-scoped ones — the production URL would start serving
// a dev build with test data to real users.
//
// To prevent that we drop a marker after a successful prod run and check it
// at the start of the dev run. Storage location depends on mode:
//   - Doppler mode: marker lives in Doppler `dev` (operator's local doppler
//     login can read/write it; the marker is metadata, not a secret).
//   - Legacy mode: marker is a regular Vercel env var on the production
//     target — visible to all team members via `vercel env ls`.

const PROD_PROMOTED_MARKER = '_PROD_PROMOTED_AT';

// `unreadable: true` means the marker could not be looked up. That is not the
// same as "never promoted": the dev gates must stop on it.
function checkProdPromoted() {
  if (isDopplerEnabled()) {
    try {
      const devSecrets = downloadSecrets('dev');
      const promotedAt = devSecrets[PROD_PROMOTED_MARKER];
      return promotedAt ? { promoted: true, promotedAt } : { promoted: false };
    } catch {
      return { promoted: false, unreadable: true };
    }
  }
  // When the pull fails, the variable list can still prove there is no marker
  // (e.g. a newly linked project with nothing to pull).
  const pullFailed = () => {
    const noMarker = listVercelEnv()?.every(e => e.key !== PROD_PROMOTED_MARKER);
    return noMarker ? { promoted: false } : { promoted: false, unreadable: true };
  };
  try {
    const tmp = path.join(os.tmpdir(), `vercel-prod-marker-${Date.now()}.env`);
    const r = spawnSync(
      'vercel',
      ['env', 'pull', tmp, '--environment', 'production', '--yes'],
      { cwd: ROOT_DIR, encoding: 'utf-8', timeout: 30000 }
    );
    if (r.status !== 0 || !fs.existsSync(tmp)) return pullFailed();
    const content = fs.readFileSync(tmp, 'utf-8');
    try { fs.unlinkSync(tmp); } catch {}
    const match = content.match(new RegExp(`^${PROD_PROMOTED_MARKER}="?([^"\\n]+)"?$`, 'm'));
    return match ? { promoted: true, promotedAt: match[1] } : { promoted: false };
  } catch {
    return pullFailed();
  }
}

function markProdPromoted(timestamp) {
  if (isDopplerEnabled()) {
    setSecret(PROD_PROMOTED_MARKER, timestamp, 'dev');
    return { ok: true };
  }
  return pushVercelEnvVar(PROD_PROMOTED_MARKER, timestamp, 'production');
}

function emitProdMarkerUnreadableError() {
  const doppler = isDopplerEnabled();
  console.error(JSON.stringify({
    success: false,
    error: 'prod_marker_unreadable',
    message: `Could not read ${doppler ? 'the Doppler dev config' : 'the Vercel project\'s production variables'}, so it is not known whether /deploy-to-prod was already run (${PROD_PROMOTED_MARKER}). Continuing could overwrite live credentials with dev ones. Nothing was changed.`,
    hint: doppler
      ? 'Check `doppler me` and your network connection, then re-run.'
      : 'Check `vercel whoami`, your network connection and that the project is linked (`vercel link`), then re-run.',
  }));
}

function emitProdPromotedGateError(promotedAt) {
  console.error(JSON.stringify({
    success: false,
    error: 'production_already_promoted',
    promotedAt,
    message: `/deploy-to-prod was run for this Vercel project at ${promotedAt}. Running /deploy-to-dev now would overwrite the production target's credentials with dev-scoped ones, causing the production URL to serve a dev build with test data to real users.`,
    hint: [
      'Recommended alternatives:',
      '  - Push a feature branch to get a Vercel preview URL (preview deploys never touch the production target).',
      '  - Set up a separate Vercel project for ongoing dev work (see DEPLOYMENT.md).',
      '  - To force-override anyway (rare; e.g. rolling back prod to a dev build for debugging),',
      '    re-run with --force-overwrite-prod=true. This is destructive to production users.',
      'To clear the marker entirely after sunsetting the prod deployment:',
      '  Doppler mode: doppler secrets unset _PROD_PROMOTED_AT --config dev',
      '  Legacy mode:  vercel env rm _PROD_PROMOTED_AT production --yes',
    ].join('\n'),
  }));
}

// ---------------------------------------------------------------------------
// vercel-deploy Subcommand
// ---------------------------------------------------------------------------

async function runVercelDeploy() {
  const result = {
    success: false,
    steps: [],
  };

  try {
    const output = execSync('vercel deploy --prod', {
      cwd: ROOT_DIR,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: 300000, // 5 min timeout for production build
    });

    result.success = true;
    result.steps.push('Production deployment triggered');

    // Strip ANSI escape codes from Vercel CLI output
    const cleanOutput = output.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');

    // Extract deployment URL and inspect/dashboard URL from output
    const lines = cleanOutput.split('\n').filter(l => l.trim());
    const urlLine = lines.find(l => l.includes('https://') && !l.includes('Inspect:'));
    if (urlLine) {
      // Match URL and strip any trailing non-URL characters (quotes, commas, etc.)
      const urlMatch = urlLine.match(/(https:\/\/[^\s"',]+)/);
      if (urlMatch) {
        result.url = urlMatch[1];
        result.steps.push(`Deployment URL: ${result.url}`);
      }
    }

    // Extract inspect URL and derive deployments dashboard URL
    const inspectLine = lines.find(l => l.includes('Inspect:'));
    if (inspectLine) {
      const inspectMatch = inspectLine.match(/(https:\/\/vercel\.com\/[^\s"',]+)/);
      if (inspectMatch) {
        // Inspect URL: https://vercel.com/team/project/deploymentId
        // Dashboard URL: https://vercel.com/team/project/deployments
        const parts = inspectMatch[1].split('/');
        if (parts.length >= 5) {
          result.dashboardUrl = `${parts.slice(0, 5).join('/')}/deployments`;
          result.steps.push(`Dashboard: ${result.dashboardUrl}`);
        }
      }
    }

    if (!result.url && lines.length > 0) {
      result.steps.push(`CLI output: ${lines.slice(-3).join(' | ')}`);
    }

    // Resolve the production alias by asking Vercel directly via
    // `vercel inspect <url> --format json`. The JSON `aliases` array lists
    // every alias attached to the deployment, with the random-word public
    // alias first (e.g. `news1-lime.vercel.app`) and team-scoped variants
    // after (e.g. `news1-<team>.vercel.app`). The team-scoped variants are
    // SSO-protected in Vercel teams, so picking the wrong one shows the user
    // a login wall. Heuristics that build the URL from the deployment
    // hostname pattern can't tell the difference — only inspect knows.
    if (result.url) {
      try {
        const inspectOut = execSync(
          `vercel inspect ${result.url} --format json`,
          { cwd: ROOT_DIR, encoding: 'utf-8', stdio: 'pipe', timeout: 30000 }
        );
        // Vercel CLI prints a "Fetching deployment..." line on stderr, but
        // with stdio: 'pipe' that's separated from stdout. stdout is pure JSON.
        const meta = JSON.parse(inspectOut);
        const aliases = Array.isArray(meta.aliases) ? meta.aliases : [];

        // Identify team-scoped aliases by extracting the scope segment from
        // the deployment hostname (`<project>-<9char-hash>-<scope>.vercel.app`).
        // If the scope can be identified, drop any alias that ends in
        // `-<scope>.vercel.app`. Otherwise fall back to "shortest alias".
        let scope = '';
        try {
          const hostParts = new URL(result.url).hostname.replace('.vercel.app', '').split('-');
          const hashIdx = hostParts.findIndex(p => /^[a-z0-9]{9}$/.test(p));
          if (hashIdx > 0) {
            scope = hostParts.slice(hashIdx + 1).join('-');
          }
        } catch {
          // not critical
        }

        const publicAliases = scope
          ? aliases.filter(a => !a.endsWith(`-${scope}.vercel.app`))
          : aliases.slice();
        const pick = (publicAliases[0] || aliases[0]);
        if (pick) {
          result.productionUrl = `https://${pick}`;
          result.steps.push(`Production URL: ${result.productionUrl}`);
        }
      } catch (err) {
        result.steps.push(`Warning: \`vercel inspect\` lookup failed: ${err.message || err}`);
      }

      // Fallback: scan the deploy output for the shortest .vercel.app URL.
      if (!result.productionUrl) {
        const allUrls = lines.join(' ').match(/https:\/\/[a-z0-9][-a-z0-9]*\.vercel\.app/g);
        if (allUrls && allUrls.length > 1) {
          const sorted = [...new Set(allUrls)].sort((a, b) => a.length - b.length);
          if (sorted[0].length < result.url.length) {
            result.productionUrl = sorted[0];
            result.steps.push(`Production URL (fallback from deploy output): ${result.productionUrl}`);
          }
        }
      }

      if (!result.productionUrl) {
        result.steps.push('Warning: Could not determine production alias URL. Run: vercel inspect <deployment-url> --format json to view aliases.');
      }
    }
  } catch (err) {
    const errOutput = ((err.stdout || '') + (err.stderr || '')).trim();
    console.log(JSON.stringify({
      success: false,
      error: 'deploy_failed',
      detail: errOutput.substring(0, 1000),
      hint: 'Vercel deployment failed. Check the error above and try again.',
    }));
    return;
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// write-summary Subcommand
// ---------------------------------------------------------------------------

async function runWriteSummary(args) {
  const vercelUrl = args['vercel-url'] || '(not yet deployed)';
  const repoUrl = args['repo-url'] || '(not configured)';
  const convexProdUrl = args['convex-prod-url'] || '(not configured)';
  const convexSiteUrl = args['convex-site-url'] || '(not configured)';
  const frontendApiUrl = args['frontend-api-url'] || '(not configured)';
  const siteName = args['site-name'] || '(not set)';
  const adminEmail = args['admin-email'] || '(not set)';
  const googleOAuth = args['google-oauth'] || 'skipped';
  // Stripe status: "configured" | "skipped" | "deferred". Defaults to "skipped"
  // so /deploy-to-prod's default-skip Stripe path produces the right doc
  // without forcing every caller to pass the flag explicitly.
  const stripeStatus = args['stripe-status'] || 'skipped';
  const webhookUrl = args['webhook-url'] || '(not configured)';
  const dashboardUrl = args['dashboard-url'] || '';
  const deployType = args['deploy-type'] || 'prod'; // 'dev' or 'prod'

  // Build lists from comma-separated args
  const completedSteps = (args['completed-steps'] || '').split(',').filter(Boolean);
  const skippedSteps = (args['skipped-steps'] || '').split(',').filter(Boolean);
  const vercelVars = (args['vercel-vars'] || '').split(',').filter(Boolean);
  const convexVars = (args['convex-vars'] || '').split(',').filter(Boolean);

  const timestamp = new Date().toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');

  const isDev = deployType === 'dev';
  const summaryTitle = isDev ? 'Dev Deployment Summary' : 'Production Deployment Summary';
  const summaryFilename = isDev ? 'DEPLOYMENT-DEV.md' : 'DEPLOYMENT-PROD.md';

  const lines = [
    `# ${summaryTitle}`,
    ``,
    `**Deployed:** ${timestamp}`,
    `**Site:** ${siteName}`,
    `**Admin:** ${adminEmail}`,
    ``,
    `## Production URLs`,
    ``,
    `| Service | URL |`,
    `|---------|-----|`,
    `| App | ${vercelUrl} |`,
    `| Vercel Deployments | ${dashboardUrl || '(not available)'} |`,
    `| GitHub Repo | ${repoUrl} |`,
    `| Convex Cloud | ${convexProdUrl} |`,
    `| Convex HTTP Actions | ${convexSiteUrl} |`,
    `| Clerk Frontend API | ${frontendApiUrl} |`,
    `| Convex Dashboard | https://dashboard.convex.dev |`,
    `| Clerk Dashboard | https://dashboard.clerk.com |`,
    ``,
    `## Completed Steps`,
    ``,
  ];

  for (const step of completedSteps) {
    lines.push(`- [x] ${step}`);
  }

  if (skippedSteps.length > 0) {
    lines.push(``);
    lines.push(`## Skipped / Deferred`);
    lines.push(``);
    for (const step of skippedSteps) {
      lines.push(`- [ ] ${step}`);
    }
  }

  lines.push(``);
  lines.push(`## Environment Variables Set`);
  lines.push(``);

  if (convexVars.length > 0) {
    lines.push(`**Convex Production:**`);
    for (const v of convexVars) {
      lines.push(`- \`${v}\``);
    }
    lines.push(``);
  }

  if (vercelVars.length > 0) {
    lines.push(`**Vercel Production:**`);
    for (const v of vercelVars) {
      lines.push(`- \`${v}\``);
    }
    lines.push(``);
  }

  lines.push(`## Webhook`);
  lines.push(``);
  lines.push(`- Endpoint: \`${webhookUrl}\``);
  lines.push(`- Events: user.created, user.updated, user.deleted, paymentAttempt.updated`);
  lines.push(``);

  lines.push(`## Ongoing Deployments`);
  lines.push(``);
  lines.push(`Future deployments happen automatically when you push to main:`);
  lines.push(`\`\`\`bash`);
  lines.push(`git push origin main`);
  lines.push(`\`\`\``);
  lines.push(`Vercel auto-deploys the Next.js app on push. It does not deploy Convex: the Convex deploy key never leaves this machine.`);
  if (isDev) {
    lines.push(`For Convex function changes, run \`npx convex dev --once\` (or \`npm run convex\`).`);
  } else {
    lines.push(`When a change touches \`convex/\`, deploy the functions from this machine (the key is \`CONVEX_PROD_DEPLOY_KEY\` in \`.env.local\`):`);
    lines.push(`\`\`\`bash`);
    lines.push(`node scripts/deploy.mjs convex-deploy-functions`);
    lines.push(`\`\`\``);
  }
  lines.push(``);

  if (googleOAuth === 'deferred' || googleOAuth === 'skipped') {
    lines.push(`## Upgrade to Production Clerk`);
    lines.push(``);
    lines.push(`When you have a custom domain and are ready to remove the Clerk dev badge, run:`);
    lines.push(`\`\`\`bash`);
    lines.push(`/deploy-to-prod`);
    lines.push(`\`\`\``);
    lines.push(``);
    lines.push(`This will walk you through:`);
    lines.push(`- Creating a Clerk production instance (requires a custom domain you own)`);
    lines.push(`- Swapping to production Clerk keys (pk_live_/sk_live_)`);
    lines.push(`- Setting up Google OAuth with your own credentials`);
    lines.push(`- Configuring Stripe billing via Clerk`);
    lines.push(``);
  }

  // When this is a PROD deploy and Stripe was skipped/deferred (the default
  // /deploy-to-prod path), inject a dedicated "Enable Stripe Billing Later"
  // section. /deploy-to-prod provides NO live guidance about Stripe in this
  // case — the doc is the single source of truth for how to add it post-deploy.
  if (!isDev && (stripeStatus === 'skipped' || stripeStatus === 'deferred')) {
    lines.push(`## Enable Stripe Billing Later`);
    lines.push(``);
    lines.push(`Stripe billing was skipped during this deployment. When you're ready to`);
    lines.push(`accept payments, complete these steps — you do NOT need to re-run`);
    lines.push(`/deploy-to-prod:`);
    lines.push(``);
    lines.push(`1. **Create a Stripe account** at https://dashboard.stripe.com/register`);
    lines.push(`   - Complete identity verification (required to leave test mode)`);
    lines.push(``);
    lines.push(`2. **Connect Stripe to Clerk Billing**`);
    lines.push(`   - Open Clerk Dashboard: https://dashboard.clerk.com`);
    lines.push(`   - Switch to your **Production** instance (top toggle)`);
    lines.push(`   - Go to **Billing** in the left sidebar`);
    lines.push(`   - Click **Connect Stripe** and follow the onboarding`);
    lines.push(`   - Stripe redirects back to Clerk when done`);
    lines.push(``);
    lines.push(`3. **Create your first subscription plan**`);
    lines.push(`   - Clerk Dashboard → Billing → Plans → **Create Plan**`);
    lines.push(`   - Set a name, monthly price, and the features included`);
    lines.push(`   - Save the plan`);
    lines.push(``);
    lines.push(`4. **Go live**`);
    lines.push(`   - Toggle Clerk Billing from **Test Mode** to **Live Mode**`);
    lines.push(`   - Confirm your Stripe account is fully activated`);
    lines.push(``);
    lines.push(`No code changes are required — the app already uses Clerk Billing`);
    lines.push(`primitives; flipping the switches above enables real subscriptions.`);
    lines.push(``);
  }

  lines.push(`## Optional Next Steps`);
  lines.push(``);
  lines.push(`1. **Custom Domain**: Vercel Dashboard → Settings → Domains → Add your domain`);

  if (googleOAuth !== 'deferred' && googleOAuth !== 'skipped') {
    lines.push(`2. **Enable Billing**: Clerk Dashboard (Production) → Billing → Connect Stripe`);
    lines.push(`3. **Create Subscription Plan**: Clerk Dashboard (Production) → Billing → Plans → Create`);
    lines.push(`4. **Go Live with Payments**: Toggle from Test Mode to Live Mode in Clerk Billing`);
  }
  lines.push(``);

  lines.push(`## Verify Your Deployment`);
  lines.push(``);
  lines.push(`1. Visit your production URL: ${vercelUrl}`);
  lines.push(`2. Create a test account`);
  lines.push(`3. Check Convex Dashboard → Production → Data → users table`);
  lines.push(`4. User should appear (confirms webhook is working)`);
  lines.push(``);

  const content = lines.join('\n');
  const docsDir = path.join(ROOT_DIR, 'docs');
  if (!fs.existsSync(docsDir)) {
    fs.mkdirSync(docsDir, { recursive: true });
  }

  const summaryPath = path.join(docsDir, summaryFilename);
  fs.writeFileSync(summaryPath, content, 'utf-8');

  console.log(JSON.stringify({
    success: true,
    path: `docs/${summaryFilename}`,
    absolutePath: summaryPath,
  }));
}

// ---------------------------------------------------------------------------
// update-vercel-clerk-keys Subcommand
// ---------------------------------------------------------------------------

async function runUpdateVercelClerkKeys(args) {
  const frontendApiUrl = args['frontend-api-url'];

  if (!frontendApiUrl) {
    console.error(JSON.stringify({
      success: false,
      error: 'Missing required argument: --frontend-api-url',
    }));
    process.exit(1);
  }
  // Flag, then env var only: Vercel's production target can hold development
  // or production keys here, so neither Doppler config nor .env.local can be
  // assumed to be the right source.
  const pk = secretInput(args, 'clerk-pk', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', { doppler: false, localFile: false });
  const sk = secretInput(args, 'clerk-sk', 'CLERK_SECRET_KEY', { doppler: false, localFile: false });
  exitIfMissing(pk, sk);
  const clerkPk = pk.value;
  const clerkSk = sk.value;

  const result = {
    success: true,
    steps: [],
    varsSet: [],
  };

  const envVars = {
    'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY': clerkPk,
    'CLERK_SECRET_KEY': clerkSk,
    'NEXT_PUBLIC_CLERK_FRONTEND_API_URL': frontendApiUrl,
  };

  for (const [key, value] of Object.entries(envVars)) {
    try {
      execFileSync('vercel', ['env', 'add', key, 'production', '--force'], {
        cwd: ROOT_DIR,
        input: value,
        stdio: 'pipe',
        timeout: 30000,
      });
      result.varsSet.push(key);
      result.steps.push(`Updated Vercel env var: ${key}`);
    } catch (err) {
      const errMsg = ((err.stderr || '') + (err.stdout || '')).trim();
      result.steps.push(`Failed to update ${key}: ${errMsg.substring(0, 200)}`);
      result.success = false;
    }
  }

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const args = parseArgs(process.argv);
const command = args._cmd;

switch (command) {
  case 'check-tools':
    await runCheckTools();
    break;
  case 'gh-context':
    await runGhContext();
    break;
  case 'github-setup':
    await runGithubSetup(args);
    break;
  case 'convex-deploy-key':
    await runConvexDeployKey();
    break;
  case 'validate-keys':
    await runValidateKeys(args);
    break;
  case 'convex-deploy-functions':
    await runConvexDeployFunctions(args);
    break;
  case 'prod-webhook':
    await runProdWebhook(args);
    break;
  case 'convex-prod-env':
    await runConvexProdEnv(args);
    break;
  case 'vercel-env-dev':
    await runVercelEnvDev();
    break;
  case 'vercel-env':
    await runVercelEnv(args);
    break;
  case 'vercel-env-doppler':
    await runVercelEnvDoppler();
    break;
  case 'vercel-deploy':
    await runVercelDeploy();
    break;
  case 'write-summary':
    await runWriteSummary(args);
    break;
  case 'update-vercel-clerk-keys':
    await runUpdateVercelClerkKeys(args);
    break;
  default:
    console.error(`Usage:
  node scripts/deploy.mjs check-tools
  node scripts/deploy.mjs github-setup --repo-name="my-project" [--owner=<user|org>] [--no-push]
  node scripts/deploy.mjs convex-deploy-key
  node scripts/deploy.mjs validate-keys [--require-prod=true] [--clerk-pk=... --clerk-sk=... --deploy-key=prod:...|...]
  node scripts/deploy.mjs convex-deploy-functions [--deploy-key=prod:...|...]
  node scripts/deploy.mjs prod-webhook --convex-site-url=https://xxx.convex.site [--admin-email=admin@example.com] [--clerk-sk=...]
  node scripts/deploy.mjs convex-prod-env --frontend-api-url=https://... --admin-email=admin@example.com [--deploy-key=prod:...|... --webhook-secret=whsec_...]
  node scripts/deploy.mjs vercel-env-dev                          (reads all from .env.local; auto-delegates to vercel-env-doppler in Doppler mode)
  node scripts/deploy.mjs vercel-env --frontend-api-url=... --site-name=... [--convex-url=...] [--clerk-pk=... --clerk-sk=...]
  node scripts/deploy.mjs vercel-env-doppler [--env=development|production] [--config=dev|prd]   (Doppler mode: pushes only DOPPLER_TOKEN; syncs Convex)
  node scripts/deploy.mjs vercel-deploy
  node scripts/deploy.mjs write-summary --vercel-url=... --repo-url=... [--completed-steps=...] [--skipped-steps=...]
  CLERK_SECRET_KEY=... NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=... node scripts/deploy.mjs update-vercel-clerk-keys --frontend-api-url=https://... [--clerk-pk=... --clerk-sk=...]

Secret inputs (optional flags in [...]) are read, in order, from the flag, the env var
of the same name (CLERK_SECRET_KEY, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_WEBHOOK_SECRET),
Doppler (prd for production subcommands, dev otherwise) in Doppler mode, and .env.local in
legacy mode. Production subcommands skip non-flag values that are not production keys.
update-vercel-clerk-keys reads only the flag or the env var; CLERK_WEBHOOK_SECRET is never
read from .env.local. The production Convex deploy key stays on this machine: it is read
from --deploy-key, then CONVEX_PROD_DEPLOY_KEY in the env or .env.local, never from
Doppler, and is never sent to Vercel or Doppler.`);
    process.exit(1);
}
