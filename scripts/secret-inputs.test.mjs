/**
 * Secret inputs of deploy.mjs / setup.mjs init without command-line flags.
 *
 * Each subcommand that used to take a secret only as a flag now resolves it
 * from: the flag, the env var of the same name, Doppler (prd for production
 * subcommands), then .env.local in legacy mode. The production Convex deploy
 * key is operator-only: the flag, then CONVEX_PROD_DEPLOY_KEY in the env or
 * .env.local, never Doppler, and never sent to Vercel. These tests run the real
 * scripts in a throwaway repo under an isolated PATH, with stub `doppler`,
 * `npx` and `vercel` that record argv + stdin, a fake `@clerk/backend` that
 * records the key it was given, and `fetch` disabled. They check the value
 * reaches its consumer and never appears in any child's argv or in the
 * script's output.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isolatedTestPath } from './lib/isolated-test-path.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const PROD = {
  pk: 'pk_live_Y2xlcmsuZXhhbXBsZS5jb20k',
  sk: 'sk_live_synthetic$secret "x"',
  deployKey: 'prod:happy-cat-123|dk-synthetic-secret',
  deployKeySecretPart: 'dk-synthetic-secret',
  whsec: 'whsec_synthetic_prod',
};
const DEV = {
  pk: 'pk_test_ZGV2LWFwcC0xLmNsZXJrLmFjY291bnRzLmRldiQ',
  sk: 'sk_test_synthetic_dev',
  deployKey: 'dev:sleepy-dog-1|dev-synthetic-secret',
  whsec: 'whsec_synthetic_dev',
};
const SECRET_ENV_KEYS = ['CLERK_SECRET_KEY', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CONVEX_DEPLOY_KEY', 'CONVEX_PROD_DEPLOY_KEY', 'CLERK_WEBHOOK_SECRET'];

const STUB = (name) => `#!${process.execPath}
const fs = require('node:fs');
const argv = process.argv.slice(2);
let stdin = null;
if (!process.stdin.isTTY) { try { stdin = fs.readFileSync(0, 'utf8'); } catch { stdin = null; } }
fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ bin: ${JSON.stringify(name)}, argv, stdin, deployKeyEnv: process.env.CONVEX_DEPLOY_KEY || null, prodKeyEnv: process.env.CONVEX_PROD_DEPLOY_KEY || null }) + '\\n');
if (${JSON.stringify(name)} === 'doppler' && argv[0] === 'secrets' && argv[1] === 'download') {
  const config = argv[argv.indexOf('--config') + 1];
  console.log(process.env['STUB_DOPPLER_' + config.toUpperCase()] || '{}');
}
if (${JSON.stringify(name)} === 'doppler' && argv[0] === 'configs' && argv[1] === 'tokens') console.log('dp.st.synthetic-service-token');
if (${JSON.stringify(name)} === 'vercel' && argv[0] === 'env' && argv[1] === 'ls') console.log('{"envs":[]}');
process.exit(0);
`;

const FAKE_CLERK = `import fs from 'node:fs';
export function createClerkClient({ secretKey }) {
  fs.appendFileSync(process.env.CLERK_LOG, JSON.stringify({ secretKey }) + '\\n');
  return {
    users: { getCount: async () => 0 },
    jwtTemplates: { list: async () => ({ data: [{ id: 't', name: 'convex', lifetime: 300, claims: { aud: 'convex' } }] }) },
    webhooks: {
      createSvixApp: async () => ({}),
      generateSvixAuthURL: async () => { throw new Error('offline test'); },
    },
  };
}
`;

function fixture(t, { doppler = false, envLocal = null } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'secret-inputs-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'scripts', 'lib'), { recursive: true });
  for (const f of ['deploy.mjs', 'setup.mjs', 'sync-convex-env.mjs', path.join('lib', 'doppler.mjs'), path.join('lib', 'github-repo.mjs'), path.join('lib', 'convex-env-list.mjs'), path.join('lib', 'convex-prod-key.mjs')]) {
    fs.copyFileSync(path.join(here, f), path.join(root, 'scripts', f));
  }
  const clerkDir = path.join(root, 'node_modules', '@clerk', 'backend');
  fs.mkdirSync(clerkDir, { recursive: true });
  fs.writeFileSync(path.join(clerkDir, 'package.json'), JSON.stringify({ name: '@clerk/backend', type: 'module', main: 'index.js' }));
  fs.writeFileSync(path.join(clerkDir, 'index.js'), FAKE_CLERK);
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'my-product' }));
  if (doppler) fs.writeFileSync(path.join(root, '.doppler.yaml'), 'setup:\n  project: my-product\n  config: dev\n');
  if (envLocal !== null) fs.writeFileSync(path.join(root, '.env.local'), envLocal);
  // No network: the scripts' own fetch calls (Clerk /v1/domains) fail fast.
  const noNet = path.join(root, 'no-network.mjs');
  fs.writeFileSync(noNet, "globalThis.fetch = async () => { throw new Error('network disabled in test'); };\n");

  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  for (const name of ['doppler', 'npx', 'vercel']) fs.writeFileSync(path.join(bin, name), STUB(name), { mode: 0o755 });
  const testPath = isolatedTestPath([bin], t);
  const log = path.join(root, 'calls.jsonl');
  const clerkLog = path.join(root, 'clerk.jsonl');

  const readJsonl = (file) =>
    fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

  function run(script, argv, { env = {}, dopplerConfigs = {} } = {}) {
    fs.rmSync(log, { force: true });
    fs.rmSync(clerkLog, { force: true });
    const base = { ...process.env };
    for (const k of SECRET_ENV_KEYS) delete base[k];
    const childEnv = { ...base, PATH: testPath, STUB_LOG: log, CLERK_LOG: clerkLog, ...env };
    for (const [config, values] of Object.entries(dopplerConfigs)) {
      childEnv[`STUB_DOPPLER_${config.toUpperCase()}`] = JSON.stringify(values);
    }
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(noNet).href, path.join(root, 'scripts', script), ...argv], {
      cwd: root,
      encoding: 'utf8',
      timeout: 60000,
      env: childEnv,
    });
    const calls = readJsonl(log);
    return {
      status: r.status,
      stdout: r.stdout,
      stderr: r.stderr,
      out: r.stdout.includes('{') ? JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))) : null,
      err: r.stderr.includes('{') ? JSON.parse(r.stderr.slice(r.stderr.indexOf('{'))) : null,
      calls,
      clerkKeys: readJsonl(clerkLog).map((c) => c.secretKey),
    };
  }

  return { root, run };
}

// No secret value in any child's argv, nor in the script's stdout/stderr.
// Arguments are checked one by one (not as JSON text, where quotes in a secret
// gain backslashes), and output is checked raw and JSON-encoded.
function assertNotExposed(r, ...secrets) {
  for (const s of secrets) {
    const encoded = JSON.stringify(s).slice(1, -1);
    for (const c of r.calls) {
      assert.ok(!c.argv.some((a) => String(a).includes(s)), `secret found in argv of ${c.bin}`);
    }
    for (const [name, text] of [['stdout', r.stdout], ['stderr', r.stderr]]) {
      assert.ok(!text.includes(s) && !text.includes(encoded), `secret found in ${name}`);
    }
  }
}

test('assertNotExposed catches a secret with quotes in argv and in JSON output', () => {
  const clean = { calls: [{ bin: 'vercel', argv: ['env', 'add'] }], stdout: '', stderr: '' };
  assertNotExposed(clean, PROD.sk);
  assert.throws(() => assertNotExposed({ ...clean, calls: [{ bin: 'vercel', argv: ['env', 'add', `--value=${PROD.sk}`] }] }, PROD.sk), /argv/);
  assert.throws(() => assertNotExposed({ ...clean, stdout: JSON.stringify({ key: PROD.sk }) }, PROD.sk), /stdout/);
  assert.throws(() => assertNotExposed({ ...clean, stderr: `bad key ${PROD.sk}` }, PROD.sk), /stderr/);
});

test('validate-keys --require-prod reads the Clerk keys and the operator deploy key from the environment', (t) => {
  const { run } = fixture(t);
  const r = run('deploy.mjs', ['validate-keys', '--require-prod=true'], {
    env: { CLERK_SECRET_KEY: PROD.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PROD.pk, CONVEX_PROD_DEPLOY_KEY: PROD.deployKey },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.success, true);
  assert.equal(r.out.keyType, 'production');
  assert.ok(r.out.steps.includes('Deploy key format validated'));
  assert.deepEqual(r.clerkKeys, [PROD.sk]);
  assertNotExposed(r, PROD.sk, PROD.deployKeySecretPart);
});

test('validate-keys --require-prod reads Doppler prd and skips dev keys in the environment', (t) => {
  // `doppler run` on the pinned dev config puts dev keys in the environment.
  const { run } = fixture(t, { doppler: true });
  const r = run('deploy.mjs', ['validate-keys', '--require-prod=true'], {
    env: { CLERK_SECRET_KEY: DEV.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV.pk },
    dopplerConfigs: { prd: { CLERK_SECRET_KEY: PROD.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PROD.pk } },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.keyType, 'production');
  assert.deepEqual(r.clerkKeys, [PROD.sk]);
  const downloads = r.calls.filter((c) => c.bin === 'doppler' && c.argv[1] === 'download');
  assert.ok(downloads.length >= 1);
  for (const d of downloads) assert.equal(d.argv[d.argv.indexOf('--config') + 1], 'prd');
  assertNotExposed(r, PROD.sk, DEV.sk);
});

test('validate-keys --require-prod refuses the dev keys in .env.local and names what is missing', (t) => {
  const { run } = fixture(t, { envLocal: `CLERK_SECRET_KEY=${DEV.sk}\nNEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${DEV.pk}\n` });
  const r = run('deploy.mjs', ['validate-keys', '--require-prod=true']);
  assert.equal(r.status, 1);
  assert.match(r.err.error, /CLERK_SECRET_KEY not found/);
  assert.match(r.err.error, /NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY not found/);
  assert.match(r.err.error, /Skipped the value in \.env\.local: expected a production key \(sk_live_\)/);
  assert.deepEqual(r.clerkKeys, []);
  assertNotExposed(r, DEV.sk);
});

test('validate-keys (development) falls back to .env.local in legacy mode', (t) => {
  const { run } = fixture(t, { envLocal: `CLERK_SECRET_KEY=${DEV.sk}\nNEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${DEV.pk}\nCONVEX_DEPLOY_KEY=${DEV.deployKey}\n` });
  const r = run('deploy.mjs', ['validate-keys']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.keyType, 'development');
  // A dev deploy key in .env.local is not picked up (only with --require-prod).
  assert.ok(!r.out.steps.includes('Deploy key format validated'));
  assert.deepEqual(r.clerkKeys, [DEV.sk]);
  assertNotExposed(r, DEV.sk);
});

test('validate-keys reads quoted values from .env.local', (t) => {
  const { run } = fixture(t, { envLocal: `CLERK_SECRET_KEY="sk_live_quoted_key"\nNEXT_PUBLIC_CLERK_PUBLISHABLE_KEY='${PROD.pk}'\n` });
  const r = run('deploy.mjs', ['validate-keys', '--require-prod=true']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.keyType, 'production');
  assert.deepEqual(r.clerkKeys, ['sk_live_quoted_key']);
});

test('validate-keys flags still win over the environment', (t) => {
  const { run } = fixture(t);
  const flagSk = 'sk_live_from_flag';
  const r = run('deploy.mjs', ['validate-keys', `--clerk-pk=${PROD.pk}`, `--clerk-sk=${flagSk}`, '--require-prod=true'], {
    env: { CLERK_SECRET_KEY: PROD.sk },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.clerkKeys, [flagSk]);
});

test('convex-deploy-functions passes the CONVEX_PROD_DEPLOY_KEY key to convex via the child env, not argv', (t) => {
  const { run } = fixture(t);
  const r = run('deploy.mjs', ['convex-deploy-functions'], { env: { CONVEX_PROD_DEPLOY_KEY: PROD.deployKey } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.success, true);
  assert.equal(r.out.prodUrl, 'https://happy-cat-123.convex.cloud');
  const deploy = r.calls.find((c) => c.bin === 'npx');
  assert.deepEqual(deploy.argv, ['convex', 'deploy']);
  assert.equal(deploy.deployKeyEnv, PROD.deployKey);
  assert.equal(deploy.prodKeyEnv, null);
  assertNotExposed(r, PROD.deployKeySecretPart);
});

test('convex-deploy-functions reads CONVEX_PROD_DEPLOY_KEY from .env.local and never Doppler prd or CONVEX_DEPLOY_KEY in the environment', (t) => {
  // `doppler run --config prd` (or a stale copy in Doppler) must not supply the key.
  const fileKey = 'prod:file-cat-7|file-synthetic-secret';
  const { run } = fixture(t, { doppler: true, envLocal: `CONVEX_DEPLOYMENT=dev:sleepy-dog-1\nCONVEX_PROD_DEPLOY_KEY=${fileKey}\n` });
  const r = run('deploy.mjs', ['convex-deploy-functions'], {
    env: { CONVEX_DEPLOY_KEY: PROD.deployKey },
    dopplerConfigs: { prd: { CONVEX_DEPLOY_KEY: PROD.deployKey } },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.calls.find((c) => c.bin === 'npx').deployKeyEnv, fileKey);
  assert.equal(r.calls.filter((c) => c.bin === 'doppler').length, 0);
  assertNotExposed(r, 'file-synthetic-secret', PROD.deployKeySecretPart);
});

test('CONVEX_PROD_DEPLOY_KEY in the shell wins over .env.local; the --deploy-key flag wins over both', (t) => {
  const { run } = fixture(t, { envLocal: `CONVEX_PROD_DEPLOY_KEY='prod:file-cat-7|file-synthetic-secret'\n` });
  const fromEnv = run('deploy.mjs', ['convex-deploy-functions'], { env: { CONVEX_PROD_DEPLOY_KEY: PROD.deployKey } });
  assert.equal(fromEnv.status, 0, fromEnv.stderr);
  assert.equal(fromEnv.calls.find((c) => c.bin === 'npx').deployKeyEnv, PROD.deployKey);

  const flagKey = 'prod:flag-cat-9|flag-secret';
  const fromFlag = run('deploy.mjs', ['convex-deploy-functions', `--deploy-key=${flagKey}`], { env: { CONVEX_PROD_DEPLOY_KEY: PROD.deployKey } });
  assert.equal(fromFlag.status, 0, fromFlag.stderr);
  assert.equal(fromFlag.calls.find((c) => c.bin === 'npx').deployKeyEnv, flagKey);
});

test('convex-deploy-functions without a production key exits, names where it looked and how to fix it', (t) => {
  // A dev key under either name is not a production key.
  const { run } = fixture(t, { envLocal: `CONVEX_DEPLOY_KEY=${DEV.deployKey}\nCONVEX_PROD_DEPLOY_KEY=${DEV.deployKey}\n` });
  const r = run('deploy.mjs', ['convex-deploy-functions'], { env: { CONVEX_PROD_DEPLOY_KEY: DEV.deployKey } });
  assert.equal(r.status, 1);
  assert.match(r.err.error, /CONVEX_PROD_DEPLOY_KEY not found \(checked the CONVEX_PROD_DEPLOY_KEY environment variable, \.env\.local, --deploy-key\)/);
  assert.match(r.err.error, /Skipped the value in the CONVEX_PROD_DEPLOY_KEY environment variable, \.env\.local: expected a production deploy key/);
  assert.match(r.err.error, /Convex Dashboard .* Deploy Keys/);
  assert.match(r.err.error, /save it in \.env\.local as CONVEX_PROD_DEPLOY_KEY=prod:\.\.\. \(not CONVEX_DEPLOY_KEY\)/);
  assert.match(r.err.error, /Never put it in Doppler or Vercel/);
  // Not a production key, so no warning about renaming it.
  assert.doesNotMatch(r.err.error, /Rename it/);
  assert.equal(r.calls.filter((c) => c.bin === 'npx').length, 0);
  assertNotExposed(r, 'dev-synthetic-secret');
});

test('a production key saved as CONVEX_DEPLOY_KEY in .env.local is never used and the error says to rename it', (t) => {
  const { root, run } = fixture(t, { envLocal: `CONVEX_DEPLOY_KEY=${PROD.deployKey}\n` });
  const r = run('deploy.mjs', ['convex-deploy-functions']);
  assert.equal(r.status, 1);
  assert.match(r.err.error, /\.env\.local holds a production key as CONVEX_DEPLOY_KEY.*Rename it to CONVEX_PROD_DEPLOY_KEY in \.env\.local/);
  assert.equal(r.calls.filter((c) => c.bin === 'npx').length, 0);
  // Nothing is renamed silently.
  assert.equal(fs.readFileSync(path.join(root, '.env.local'), 'utf8'), `CONVEX_DEPLOY_KEY=${PROD.deployKey}\n`);
  assertNotExposed(r, PROD.deployKeySecretPart);
});

test('convex-prod-env reads the deploy key from .env.local and the webhook secret from Doppler prd, on stdin', (t) => {
  const { run } = fixture(t, { doppler: true, envLocal: `CONVEX_PROD_DEPLOY_KEY=${PROD.deployKey}\n` });
  const r = run('deploy.mjs', ['convex-prod-env', '--frontend-api-url=https://clerk.example.com', '--admin-email=owner@acme.dev'], {
    dopplerConfigs: { prd: { CONVEX_DEPLOY_KEY: 'prod:doppler-cat|stale-doppler-secret', CLERK_WEBHOOK_SECRET: PROD.whsec } },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.success, true);
  const sets = r.calls.filter((c) => c.bin === 'npx' && c.argv.slice(0, 3).join(' ') === 'convex env set');
  const whsec = sets.find((c) => c.argv[3] === 'CLERK_WEBHOOK_SECRET');
  assert.deepEqual(whsec.argv, ['convex', 'env', 'set', 'CLERK_WEBHOOK_SECRET']);
  assert.equal(whsec.stdin, PROD.whsec);
  for (const c of sets) assert.equal(c.deployKeyEnv, PROD.deployKey);
  assertNotExposed(r, PROD.whsec, PROD.deployKeySecretPart, 'stale-doppler-secret');
});

test('convex-prod-env reads both from the environment in legacy mode', (t) => {
  const { run } = fixture(t, { envLocal: '' });
  const r = run('deploy.mjs', ['convex-prod-env', '--admin-email=owner@acme.dev'], {
    env: { CONVEX_PROD_DEPLOY_KEY: PROD.deployKey, CLERK_WEBHOOK_SECRET: PROD.whsec },
  });
  assert.equal(r.status, 0, r.stderr);
  const whsec = r.calls.find((c) => c.bin === 'npx' && c.argv[3] === 'CLERK_WEBHOOK_SECRET');
  assert.equal(whsec.stdin, PROD.whsec);
  assertNotExposed(r, PROD.whsec, PROD.deployKeySecretPart);
});

test('prod-webhook reads the Clerk secret key from the environment', (t) => {
  const { run } = fixture(t);
  const r = run('deploy.mjs', ['prod-webhook', '--convex-site-url=https://happy-cat-123.convex.site'], { env: { CLERK_SECRET_KEY: PROD.sk } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.endpointUrl, 'https://happy-cat-123.convex.site/clerk-users-webhook');
  assert.deepEqual(r.clerkKeys, [PROD.sk]);
  assertNotExposed(r, PROD.sk);
});

test('prod-webhook reads Doppler prd and never the dev key', (t) => {
  const { run } = fixture(t, { doppler: true });
  const r = run('deploy.mjs', ['prod-webhook', '--convex-site-url=https://happy-cat-123.convex.site'], {
    env: { CLERK_SECRET_KEY: DEV.sk },
    dopplerConfigs: { dev: { CLERK_SECRET_KEY: DEV.sk }, prd: { CLERK_SECRET_KEY: PROD.sk } },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.clerkKeys, [PROD.sk]);
  assertNotExposed(r, PROD.sk, DEV.sk);
});

test('vercel-env (legacy) reads Clerk keys from the environment, sends them on stdin, and never sends CONVEX_DEPLOY_KEY', (t) => {
  // The deploy key is available from every place an operator keeps it; none of them reaches Vercel.
  const { run } = fixture(t, { envLocal: `CLERK_SECRET_KEY=${DEV.sk}\nCONVEX_PROD_DEPLOY_KEY=${PROD.deployKey}\n` });
  const r = run('deploy.mjs', ['vercel-env', '--frontend-api-url=https://clerk.example.com', '--site-name=Acme'], {
    env: { CLERK_SECRET_KEY: PROD.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PROD.pk, CONVEX_PROD_DEPLOY_KEY: PROD.deployKey, CONVEX_DEPLOY_KEY: PROD.deployKey },
  });
  assert.equal(r.status, 0, r.stderr);
  const adds = r.calls.filter((c) => c.bin === 'vercel' && c.argv[0] === 'env' && c.argv[1] === 'add');
  const add = (key) => adds.find((c) => c.argv[2] === key);
  assert.deepEqual(add('CLERK_SECRET_KEY').argv, ['env', 'add', 'CLERK_SECRET_KEY', 'production', '--force']);
  assert.equal(add('CLERK_SECRET_KEY').stdin, PROD.sk);
  assert.equal(add('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY').stdin, PROD.pk);
  assert.ok(!r.out.varsSet.includes('CONVEX_DEPLOY_KEY'));
  assert.equal(add('CONVEX_DEPLOY_KEY'), undefined);
  for (const c of adds) assert.ok(!String(c.stdin).includes(PROD.deployKeySecretPart), `deploy key sent to Vercel as ${c.argv[2]}`);
  assertNotExposed(r, PROD.sk, PROD.deployKeySecretPart, DEV.sk);
});

test('convex-deploy-key saves the new key to .env.local as CONVEX_PROD_DEPLOY_KEY and never prints it', (t) => {
  const generated = 'prod:happy-cat-123|generated-synthetic-secret';
  const { root, run } = fixture(t, {
    envLocal: 'CONVEX_DEPLOYMENT=dev:sleepy-dog-1\nCONVEX_PROD_DEPLOY_KEY=prod:old-cat|old-synthetic-secret\nSECURITY_LOG_KEY=keep-me\n' +
      'CONVEX_PROD_DEPLOY_KEY=prod:older-cat|duplicate-synthetic-secret\n',
  });
  // An existing .env.local with broader permissions is tightened on save.
  fs.chmodSync(path.join(root, '.env.local'), 0o644);
  // Fake Convex management API instead of the no-network stub.
  fs.writeFileSync(path.join(root, 'no-network.mjs'), `
globalThis.fetch = async (url) => {
  const json = (body) => new Response(JSON.stringify(body), { status: 200 });
  if (url.endsWith('/deployments/sleepy-dog-1')) return json({ projectId: 42 });
  if (url.endsWith('/projects/42/deployments')) return json([{ name: 'happy-cat-123', deploymentType: 'prod' }]);
  if (url.endsWith('/create_deploy_key')) return json({ deployKey: ${JSON.stringify(generated)} });
  throw new Error('unexpected ' + url);
};
`);
  const home = path.join(root, 'home');
  fs.mkdirSync(path.join(home, '.convex'), { recursive: true });
  fs.writeFileSync(path.join(home, '.convex', 'config.json'), JSON.stringify({ accessToken: 'synthetic-access-token' }));

  const r = run('deploy.mjs', ['convex-deploy-key'], { env: { HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.success, true, r.stdout);
  assert.equal(r.out.savedTo, '.env.local');
  assert.equal(r.out.deployKey, undefined);
  const envLocal = fs.readFileSync(path.join(root, '.env.local'), 'utf8');
  assert.equal(envLocal, `CONVEX_DEPLOYMENT=dev:sleepy-dog-1\nCONVEX_PROD_DEPLOY_KEY=${generated}\nSECURITY_LOG_KEY=keep-me\n`);
  assert.doesNotMatch(envLocal, /^CONVEX_DEPLOY_KEY=/m);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(root, '.env.local')).mode & 0o777, 0o600);
  assertNotExposed(r, 'generated-synthetic-secret');
});

test('the dev flow (vercel-env-doppler dev: Convex sync + `convex dev --once`) never receives the production key', (t) => {
  const { run } = fixture(t, { doppler: true, envLocal: `CONVEX_DEPLOYMENT=dev:sleepy-dog-1\nCONVEX_PROD_DEPLOY_KEY=${PROD.deployKey}\n` });
  const r = run('deploy.mjs', ['vercel-env-doppler', '--env=development', '--config=dev'], {
    // Nothing to sync, so the run goes on to `convex dev --once`.
    env: { CONVEX_PROD_DEPLOY_KEY: PROD.deployKey },
    dopplerConfigs: { dev: {} },
  });
  const convex = r.calls.filter((c) => c.bin === 'npx');
  assert.ok(convex.some((c) => c.argv.join(' ') === 'convex dev --once'), r.stdout + r.stderr);
  assert.ok(convex.some((c) => c.argv.slice(0, 3).join(' ') === 'convex env list'), JSON.stringify(convex));
  for (const c of convex) {
    assert.equal(c.deployKeyEnv, null, `CONVEX_DEPLOY_KEY reached: ${c.argv.join(' ')}`);
    assert.equal(c.prodKeyEnv, null, `CONVEX_PROD_DEPLOY_KEY reached: ${c.argv.join(' ')}`);
  }
  for (const c of r.calls) assert.ok(!String(c.stdin).includes(PROD.deployKeySecretPart), `key sent to ${c.bin} ${c.argv.join(' ')}`);
  assertNotExposed(r, PROD.deployKeySecretPart);
});

test('the dev flow refuses to push while .env.local holds a production key as CONVEX_DEPLOY_KEY', (t) => {
  const { run } = fixture(t, { doppler: true, envLocal: `CONVEX_DEPLOY_KEY=${PROD.deployKey}\n` });
  const r = run('deploy.mjs', ['vercel-env-doppler', '--env=development', '--config=dev']);
  assert.equal(r.status, 1);
  assert.equal(r.err.error, 'prod_deploy_key_in_env_local');
  assert.match(r.err.message, /Rename it to CONVEX_PROD_DEPLOY_KEY/);
  assert.equal(r.calls.filter((c) => c.bin === 'npx' || (c.bin === 'vercel' && c.argv[1] === 'add')).length, 0);
  assertNotExposed(r, PROD.deployKeySecretPart);
});

test('vercel-env-doppler prd uses the operator key, warns about a copy in Doppler, and never pushes it', (t) => {
  const prd = {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PROD.pk, CLERK_SECRET_KEY: PROD.sk, NEXT_PUBLIC_CLERK_FRONTEND_API_URL: 'https://clerk.example.com',
    NEXT_PUBLIC_CONVEX_URL: 'https://happy-cat-123.convex.cloud', NEXT_PUBLIC_SITE_NAME: 'Acme', CSRF_SECRET: 'c'.repeat(43),
    SESSION_SECRET: 's'.repeat(43), SECURITY_LOG_KEY: 'l'.repeat(43), ADMIN_EMAIL: 'owner@acme.dev',
    CONVEX_DEPLOY_KEY: 'prod:doppler-cat|stale-doppler-secret',
    CONVEX_PROD_DEPLOY_KEY: 'prod:doppler-cat|misplaced-doppler-secret',
  };
  const missing = fixture(t, { doppler: true }).run('deploy.mjs', ['vercel-env-doppler', '--env=production', '--config=prd'], { dopplerConfigs: { prd } });
  assert.equal(missing.status, 1);
  assert.equal(missing.err.error, 'convex_deploy_key_missing');
  assert.equal(missing.calls.filter((c) => c.bin === 'npx' || (c.bin === 'vercel' && c.argv[1] === 'add')).length, 0);

  const { run } = fixture(t, { doppler: true, envLocal: `CONVEX_PROD_DEPLOY_KEY=${PROD.deployKey}\n` });
  const r = run('deploy.mjs', ['vercel-env-doppler', '--env=production', '--config=prd'], { dopplerConfigs: { prd } });
  assert.match(r.out.warnings.join(' '), /Doppler prd stores CONVEX_DEPLOY_KEY/);
  assert.match(r.out.warnings.join(' '), /Doppler prd stores CONVEX_PROD_DEPLOY_KEY/);
  // The stub Convex keeps no state, so the run stops after the sync's writes.
  const convex = r.calls.filter((c) => c.bin === 'npx');
  assert.ok(convex.some((c) => c.argv.slice(0, 3).join(' ') === 'convex env set'), r.stdout + r.stderr);
  assert.ok(!convex.some((c) => /DEPLOY_KEY/.test(c.argv[3] ?? '')), 'no deploy key is synced into Convex env');
  for (const c of convex) assert.equal(c.deployKeyEnv, PROD.deployKey, c.argv.join(' '));
  const vercelAdds = r.calls.filter((c) => c.bin === 'vercel' && c.argv[1] === 'add');
  assert.deepEqual(vercelAdds.map((c) => c.argv[2]), ['DOPPLER_TOKEN']);
  assert.equal(r.calls.filter((c) => c.bin === 'doppler' && c.argv[1] === 'set' && /DEPLOY_KEY/.test(c.argv[2])).length, 0);
  assertNotExposed(r, PROD.deployKeySecretPart, 'stale-doppler-secret', 'misplaced-doppler-secret');

  // --deploy-key alone (nothing in the shell or .env.local): the sync child gets
  // the same key through its env, so sync and push target one deployment.
  const flagOnly = fixture(t, { doppler: true, envLocal: 'CONVEX_PROD_DEPLOY_KEY=prod:other-cat|other-synthetic-secret\n' })
    .run('deploy.mjs', ['vercel-env-doppler', '--env=production', '--config=prd', `--deploy-key=${PROD.deployKey}`], { dopplerConfigs: { prd } });
  const flagConvex = flagOnly.calls.filter((c) => c.bin === 'npx');
  assert.ok(flagConvex.some((c) => c.argv.slice(0, 3).join(' ') === 'convex env set'), flagOnly.stdout + flagOnly.stderr);
  for (const c of flagConvex) assert.equal(c.deployKeyEnv, PROD.deployKey, c.argv.join(' '));
  for (const c of flagOnly.calls) assert.ok(!c.argv.join(' ').includes(PROD.deployKeySecretPart), `key in argv of ${c.bin}`);
});

test('setup.mjs doppler-sync-env-local never copies a deploy key from .env.local into Doppler', (t) => {
  const { run } = fixture(t, { doppler: true, envLocal: `CONVEX_DEPLOYMENT=dev:sleepy-dog-1\nCONVEX_DEPLOY_KEY=${DEV.deployKey}\nCONVEX_PROD_DEPLOY_KEY=${PROD.deployKey}\n` });
  const r = run('setup.mjs', ['doppler-sync-env-local']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.out.pushed, ['CONVEX_DEPLOYMENT']);
  assert.ok(r.out.skipped.includes('CONVEX_DEPLOY_KEY') && r.out.skipped.includes('CONVEX_PROD_DEPLOY_KEY'));
  const sets = r.calls.filter((c) => c.bin === 'doppler' && c.argv[1] === 'set');
  assert.deepEqual(sets.map((c) => c.argv[2]), ['CONVEX_DEPLOYMENT']);
  assertNotExposed(r, PROD.deployKeySecretPart, 'dev-synthetic-secret');
});

test('vercel-env (legacy) needs no deploy key at all', (t) => {
  const { run } = fixture(t, { envLocal: '' });
  const r = run('deploy.mjs', ['vercel-env', '--frontend-api-url=https://clerk.example.com', '--site-name=Acme'], {
    env: { CLERK_SECRET_KEY: PROD.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PROD.pk },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.success, true);
});

test('update-vercel-clerk-keys reads the keys from the environment', (t) => {
  const { run } = fixture(t, { envLocal: '' });
  const r = run('deploy.mjs', ['update-vercel-clerk-keys', '--frontend-api-url=https://clerk.example.com'], {
    env: { CLERK_SECRET_KEY: DEV.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV.pk },
  });
  assert.equal(r.status, 0, r.stderr);
  const sk = r.calls.find((c) => c.bin === 'vercel' && c.argv[2] === 'CLERK_SECRET_KEY');
  assert.equal(sk.stdin, DEV.sk);
  assertNotExposed(r, DEV.sk);
});

test('setup.mjs init takes Clerk keys from the environment and stores them in Doppler dev via stdin', (t) => {
  const { run } = fixture(t, { doppler: true });
  const r = run('setup.mjs', ['init', '--site-name=Acme', '--admin-email=owner@acme.dev'], {
    env: { CLERK_SECRET_KEY: DEV.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV.pk },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.out.steps.includes('Using provided Clerk API keys'));
  assert.deepEqual(r.clerkKeys, [DEV.sk]);
  const set = r.calls.find((c) => c.bin === 'doppler' && c.argv[1] === 'set' && c.argv[2] === 'CLERK_SECRET_KEY');
  assert.equal(set.stdin, DEV.sk);
  assert.equal(set.argv[set.argv.indexOf('--config') + 1], 'dev');
  assertNotExposed(r, DEV.sk);
});

test('setup.mjs init (legacy) writes Clerk keys from the environment to .env.local; flags still win', (t) => {
  const { root, run } = fixture(t, { envLocal: '' });
  const r = run('setup.mjs', ['init', '--site-name=Acme', '--admin-email=owner@acme.dev'], {
    env: { CLERK_SECRET_KEY: DEV.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV.pk },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(path.join(root, '.env.local'), 'utf8'), new RegExp(`^CLERK_SECRET_KEY=${DEV.sk}$`, 'm'));
  assertNotExposed(r, DEV.sk);

  const flagSk = 'sk_test_from_flag';
  const f = run('setup.mjs', ['init', '--site-name=Acme', '--admin-email=owner@acme.dev', `--clerk-pk=${DEV.pk}`, `--clerk-sk=${flagSk}`], {
    env: { CLERK_SECRET_KEY: DEV.sk, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: DEV.pk },
  });
  assert.equal(f.status, 0, f.stderr);
  assert.deepEqual(f.clerkKeys, [flagSk]);
  assert.match(fs.readFileSync(path.join(root, '.env.local'), 'utf8'), new RegExp(`^CLERK_SECRET_KEY=${flagSk}$`, 'm'));
});
