/**
 * The production Convex deploy key stays on the operator's machine.
 *
 * Whoever holds it can push their own functions to the production backend, so
 * it is never stored where the running app can read it: not in Vercel env, and
 * not in Doppler (the app downloads its whole Doppler config at runtime).
 *
 * It lives in the shell env or in the gitignored .env.local under the name
 * CONVEX_PROD_DEPLOY_KEY. The Convex CLI loads .env.local into every command
 * but only acts on CONVEX_DEPLOY_KEY, so under this name `npx convex dev`
 * cannot reach production. A production key saved as CONVEX_DEPLOY_KEY in
 * .env.local would make every dev push hit production: that gets a warning.
 *
 * Sources, in order: the --deploy-key flag (kept for compatibility), the
 * CONVEX_PROD_DEPLOY_KEY shell variable, then CONVEX_PROD_DEPLOY_KEY in
 * .env.local. Only production keys (`prod:`) are accepted from the last two.
 *
 * The key is handed to Convex as CONVEX_DEPLOY_KEY only in the child-process
 * env of a production `npx convex ...` call (prodConvexEnv). It is never
 * exported globally and never printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROD_KEY_NAME = 'CONVEX_PROD_DEPLOY_KEY';

const DEFAULT_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const isProdDeployKey = (v) => typeof v === 'string' && v.startsWith('prod:');

/** A dotenv line assigning `name` (`NAME=...` or `export NAME=...`). */
const assignment = (name) => new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=(.*)$`);

// dotenv's parse rule (dotenv 16-18, BSD-2-Clause), the one the Convex CLI
// bundles to load .env.local. Kept here, not imported, so these scripts run
// without node_modules; convex-prod-key.test.mjs checks it against dotenv.
const DOTENV_LINE = /(?:^|^)\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)(\s*'(?:\\'|[^'])*'|\s*"(?:\\"|[^"])*"|\s*`(?:\\`|[^`])*`|[^#\r\n]+)?\s*(?:#.*)?(?:$|$)/mg;

/** Parse dotenv source exactly as dotenv.parse does. */
export function parseDotenv(src) {
  const obj = {};
  const lines = String(src).replace(/\r\n?/mg, '\n');
  let match;
  DOTENV_LINE.lastIndex = 0;
  while ((match = DOTENV_LINE.exec(lines)) != null) {
    let value = (match[2] || '').trim();
    const maybeQuote = value[0];
    value = value.replace(/^(['"`])([\s\S]*)\1$/mg, '$2');
    if (maybeQuote === '"') value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    obj[match[1]] = value;
  }
  return obj;
}

/**
 * The value of `name` in a dotenv-style file, or null, read exactly as the
 * Convex CLI reads it: `export` prefixes, the last assignment winning, quotes,
 * comments and multiline quoted values.
 */
function readEnvLine(file, name) {
  if (!fs.existsSync(file)) return null;
  return parseDotenv(fs.readFileSync(file, 'utf-8'))[name] || null;
}

export const MISSING_KEY_HINT =
  'Generate a production deploy key (Convex Dashboard → your project → Production → Settings → Deploy Keys, ' +
  'or `node scripts/deploy.mjs convex-deploy-key`, which saves it for you) and save it in .env.local as ' +
  `${PROD_KEY_NAME}=prod:... (not CONVEX_DEPLOY_KEY), or export ${PROD_KEY_NAME}. Never put it in Doppler or Vercel.`;

/**
 * A warning when .env.local holds a production key under CONVEX_DEPLOY_KEY,
 * else null. The caller shows it; nothing is renamed automatically.
 */
export function envLocalProdKeyWarning(root = DEFAULT_ROOT) {
  if (!isProdDeployKey(readEnvLine(path.join(root, '.env.local'), 'CONVEX_DEPLOY_KEY'))) return null;
  return '.env.local holds a production key as CONVEX_DEPLOY_KEY. The Convex CLI loads .env.local into every command, ' +
    `so \`npx convex dev\` would push to production. Rename it to ${PROD_KEY_NAME} in .env.local.`;
}

/**
 * Resolve the production deploy key. Returns { value, source } or { error }
 * (the error names places, never values).
 */
export function resolveConvexProdKey({ flag, root = DEFAULT_ROOT, env = process.env } = {}) {
  if (flag) return { value: flag, source: 'flag' };
  const skipped = [];

  const fromEnv = env[PROD_KEY_NAME];
  if (fromEnv) {
    if (isProdDeployKey(fromEnv)) return { value: fromEnv, source: 'environment' };
    skipped.push(`the ${PROD_KEY_NAME} environment variable`);
  }

  const fromFile = readEnvLine(path.join(root, '.env.local'), PROD_KEY_NAME);
  if (fromFile && !fromFile.includes('<')) {
    if (isProdDeployKey(fromFile)) return { value: fromFile, source: '.env.local' };
    skipped.push('.env.local');
  }

  let error = `${PROD_KEY_NAME} not found (checked the ${PROD_KEY_NAME} environment variable, .env.local, --deploy-key).`;
  if (skipped.length) error += ` Skipped the value in ${skipped.join(', ')}: expected a production deploy key (prod:...).`;
  error += ` ${MISSING_KEY_HINT}`;
  const warning = envLocalProdKeyWarning(root);
  if (warning) error += ` ${warning}`;
  return { error };
}

/** Save a production key to .env.local as CONVEX_PROD_DEPLOY_KEY (replacing any earlier one). */
export function saveConvexProdKey(key, root = DEFAULT_ROOT) {
  if (!isProdDeployKey(key)) throw new Error('Refusing to save a deploy key that is not a production key (prod:...).');
  const file = path.join(root, '.env.local');
  const content = fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
  const line = `${PROD_KEY_NAME}=${key}`;
  // Replace the first assignment and drop any later ones (dotenv reads the last).
  const re = assignment(PROD_KEY_NAME);
  let seen = false;
  const kept = content.split('\n').flatMap((l) => {
    if (!re.test(l)) return [l];
    if (seen) return [];
    seen = true;
    return [line];
  });
  const joined = kept.join('\n');
  const next = seen
    ? joined
    : `${joined}${joined === '' || joined.endsWith('\n') ? '' : '\n'}${line}\n`;
  // Write a 0600 temp file next to it and rename it into place: an interrupted
  // save never leaves a half-written .env.local, and the result is always 0600.
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, next, { mode: 0o600 });
    try { fs.chmodSync(tmp, 0o600); } catch { /* non-POSIX filesystem */ }
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  return '.env.local';
}

/** Child env for a production `npx convex ...` call. */
export function prodConvexEnv(key, env = process.env) {
  const out = { ...env, CONVEX_DEPLOY_KEY: key };
  delete out[PROD_KEY_NAME];
  return out;
}

/** Child env for a development `npx convex ...` call: no production key. */
export function devConvexEnv(env = process.env) {
  const out = { ...env };
  delete out[PROD_KEY_NAME];
  if (isProdDeployKey(out.CONVEX_DEPLOY_KEY)) delete out.CONVEX_DEPLOY_KEY;
  return out;
}
