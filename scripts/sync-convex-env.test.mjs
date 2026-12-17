import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedTestPath } from './lib/isolated-test-path.mjs';

// sync-convex-env.mjs copies an allowlist of Doppler secrets into the Convex
// deployment's env. It runs from a temporary copy with a fake `doppler` (serves
// FAKE_DOPPLER_SECRETS) and a fake `npx convex env` (keeps state in a JSON file)
// first on an isolated PATH. That values go through stdin is covered in
// cli-stdin-secrets.test.mjs.

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));

const FAKE_NPX = `#!${process.execPath}
const fs = require('node:fs');
const argv = process.argv.slice(2);
const stdin = argv[2] === 'set' ? fs.readFileSync(0, 'utf8') : null;
fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({
  argv, stdin, deployKey: process.env.CONVEX_DEPLOY_KEY ?? null,
  prodKey: process.env.CONVEX_PROD_DEPLOY_KEY ?? null,
}) + '\\n');
const stateFile = process.env.FAKE_CONVEX_STATE;
const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const [, , sub, key] = argv;
if (sub === 'list') {
  if (process.env.FAKE_FAIL_KEY === '<list>') { console.error('fake convex: not logged in'); process.exit(1); }
  for (const [k, v] of Object.entries(state)) console.log(k + '=' + v);
  process.exit(0);
}
if (key && key === process.env.FAKE_FAIL_KEY) {
  console.error('fake convex: ' + sub + ' ' + key + ' failed');
  process.exit(1);
}
if (sub === 'set') {
  if (key !== process.env.FAKE_DROP_KEY) state[key] = stdin;
} else if (sub === 'unset') {
  delete state[key];
}
fs.writeFileSync(stateFile, JSON.stringify(state));
`;

const FAKE_DOPPLER = `#!${process.execPath}
const argv = process.argv.slice(2);
if (argv[0] === 'secrets' && argv[1] === 'download') {
  process.stdout.write(process.env.FAKE_DOPPLER_SECRETS);
  process.exit(0);
}
console.error('fake doppler: unexpected ' + argv.join(' '));
process.exit(1);
`;

function makeBox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-convex-env-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npx'), FAKE_NPX, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'doppler'), FAKE_DOPPLER, { mode: 0o755 });
  fs.mkdirSync(path.join(root, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(SCRIPTS_DIR, 'sync-convex-env.mjs'), path.join(root, 'scripts', 'sync-convex-env.mjs'));
  // Copy every lib module, so a new lib import in the script does not break the fixture.
  for (const file of fs.readdirSync(path.join(SCRIPTS_DIR, 'lib')).filter((f) => f.endsWith('.mjs'))) {
    fs.copyFileSync(path.join(SCRIPTS_DIR, 'lib', file), path.join(root, 'scripts', 'lib', file));
  }
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'sync-convex-env-fixture' }));
  fs.writeFileSync(path.join(root, '.doppler.yaml'), 'setup:\n  project: sync-convex-env-fixture\n  config: dev\n');

  const log = path.join(root, 'calls.jsonl');
  const stateFile = path.join(root, 'convex-state.json');
  const testPath = isolatedTestPath([bin], t);

  const run = ({ args = ['--config', 'dev'], doppler = {}, convex = {}, failKey, dropKey, extraEnv = {}, envLocal = null } = {}) => {
    if (envLocal === null) fs.rmSync(path.join(root, '.env.local'), { force: true });
    else fs.writeFileSync(path.join(root, '.env.local'), envLocal);
    fs.rmSync(log, { force: true });
    fs.writeFileSync(stateFile, JSON.stringify(convex));
    const env = {
      ...process.env,
      PATH: testPath,
      FAKE_LOG: log,
      FAKE_CONVEX_STATE: stateFile,
      FAKE_DOPPLER_SECRETS: JSON.stringify(doppler),
      FAKE_FAIL_KEY: failKey ?? '',
      FAKE_DROP_KEY: dropKey ?? '',
    };
    delete env.CONVEX_DEPLOY_KEY;
    delete env.CONVEX_PROD_DEPLOY_KEY;
    Object.assign(env, extraEnv);
    const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'sync-convex-env.mjs'), ...args], {
      cwd: root,
      env,
      encoding: 'utf8',
      timeout: 30000,
    });
    const calls = fs.existsSync(log)
      ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
      : [];
    return {
      ...r,
      output: r.stdout + r.stderr,
      calls,
      writes: calls.filter((c) => c.argv[2] !== 'list').map((c) => `${c.argv[2]} ${c.argv[3]}`),
      state: JSON.parse(fs.readFileSync(stateFile, 'utf8')),
    };
  };
  return { run };
}

const ISSUER = 'https://fake-app.clerk.accounts.dev';

test('pushes only allowlisted keys and never sends other secrets to Convex', (t) => {
  const r = makeBox(t).run({
    doppler: {
      CLERK_WEBHOOK_SECRET: 'whsec_fake',
      CLERK_JWT_ISSUER_DOMAIN: ISSUER,
      ADMIN_EMAIL: 'admin@example.com',
      SECURITY_LOG_KEY: 'fake-log-key',
      CLERK_SECRET_KEY: 'sk_test_MUST_NOT_LEAVE_DOPPLER',
      STRIPE_SECRET_KEY: 'sk_test_ALSO_STAYS_PUT',
    },
  });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(r.state, {
    CLERK_WEBHOOK_SECRET: 'whsec_fake',
    CLERK_JWT_ISSUER_DOMAIN: ISSUER,
    ADMIN_EMAIL: 'admin@example.com',
    SECURITY_LOG_KEY: 'fake-log-key',
  });
  const sent = JSON.stringify(r.calls);
  assert.ok(!sent.includes('MUST_NOT_LEAVE_DOPPLER') && !sent.includes('ALSO_STAYS_PUT'), sent);
  assert.ok(!r.output.includes('whsec_fake') && !r.output.includes('fake-log-key'), r.output);
  assert.match(r.stdout, /Synced Convex env \(dev\): 4 set, 0 unset\./);
});

test('derives CLERK_JWT_ISSUER_DOMAIN from the Frontend API URL when it is missing', (t) => {
  const r = makeBox(t).run({ doppler: { NEXT_PUBLIC_CLERK_FRONTEND_API_URL: ISSUER } });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(r.state, { NEXT_PUBLIC_CLERK_FRONTEND_API_URL: ISSUER, CLERK_JWT_ISSUER_DOMAIN: ISSUER });
});

test('sets only changed keys, unsets removed or emptied ones, and leaves foreign keys alone', (t) => {
  const r = makeBox(t).run({
    doppler: { ADMIN_EMAIL: 'same@example.com', SECURITY_LOG_KEY: 'new-key', CLERK_WEBHOOK_SECRET: '' },
    convex: {
      ADMIN_EMAIL: 'same@example.com',
      SECURITY_LOG_KEY: 'old-key',
      CLERK_WEBHOOK_SECRET: 'whsec_old',
      CLERK_JWT_ISSUER_DOMAIN: ISSUER,
      SOMETHING_ELSE: 'set by hand',
    },
  });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(r.writes, ['set SECURITY_LOG_KEY', 'unset CLERK_WEBHOOK_SECRET', 'unset CLERK_JWT_ISSUER_DOMAIN']);
  assert.deepEqual(r.state, {
    ADMIN_EMAIL: 'same@example.com',
    SECURITY_LOG_KEY: 'new-key',
    SOMETHING_ELSE: 'set by hand',
  });
});

test('makes no changes when Convex already matches', (t) => {
  const r = makeBox(t).run({ doppler: { ADMIN_EMAIL: 'a@example.com' }, convex: { ADMIN_EMAIL: 'a@example.com' } });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(r.writes, []);
  assert.match(r.stdout, /already in sync/);
});

test('a failing `convex env set` stops the run with a non-zero exit', (t) => {
  const r = makeBox(t).run({
    doppler: { CLERK_WEBHOOK_SECRET: 'whsec_fake', ADMIN_EMAIL: 'admin@example.com', SECURITY_LOG_KEY: 'k' },
    convex: { CLERK_JWT_ISSUER_DOMAIN: ISSUER },
    failKey: 'ADMIN_EMAIL',
  });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /convex env set ADMIN_EMAIL failed/);
  // Stops at the failure: no later set, no unset.
  assert.deepEqual(r.writes, ['set CLERK_WEBHOOK_SECRET', 'set ADMIN_EMAIL']);
  assert.equal(r.state.CLERK_JWT_ISSUER_DOMAIN, ISSUER);
});

test('a failing `convex env unset` exits non-zero', (t) => {
  const r = makeBox(t).run({ convex: { ADMIN_EMAIL: 'old@example.com' }, failKey: 'ADMIN_EMAIL' });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /convex env unset ADMIN_EMAIL failed/);
});

test('fails when a set exits 0 but the value did not persist', (t) => {
  const r = makeBox(t).run({
    doppler: { ADMIN_EMAIL: 'admin@example.com', SECURITY_LOG_KEY: 'k' },
    dropKey: 'SECURITY_LOG_KEY',
  });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /did not persist after sync: SECURITY_LOG_KEY\./);
  assert.ok(!r.stderr.includes('ADMIN_EMAIL'), r.stderr);
});

test('a failing `convex env list` exits non-zero before any write', (t) => {
  const box = makeBox(t);
  const r = box.run({ doppler: { ADMIN_EMAIL: 'a@example.com' }, failKey: '<list>' });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /convex env list failed:\n.*not logged in/);
  assert.deepEqual(r.writes, []);
});

test('prd refuses to run without an operator deploy key (a copy in Doppler does not count) and calls no convex command', (t) => {
  const r = makeBox(t).run({
    args: ['--config=prd'],
    doppler: { ADMIN_EMAIL: 'a@example.com', CONVEX_DEPLOY_KEY: 'prod:doppler-deploy-key' },
    extraEnv: { CONVEX_DEPLOY_KEY: 'prod:doppler-deploy-key' }, // as `doppler run --config prd` would export it
  });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /Missing CONVEX_PROD_DEPLOY_KEY/);
  assert.match(r.stderr, /CONVEX_PROD_DEPLOY_KEY not found/);
  assert.deepEqual(r.calls, []);
  assert.ok(!r.output.includes('doppler-deploy-key'), r.output);
});

test('prd passes the key from .env.local to every convex command as CONVEX_DEPLOY_KEY and does not sync it', (t) => {
  const r = makeBox(t).run({
    args: ['--config=prd'],
    envLocal: 'CONVEX_DEPLOYMENT=dev:fake-dev-1\nCONVEX_PROD_DEPLOY_KEY=prod:fake-deploy-key\n',
    doppler: { ADMIN_EMAIL: 'a@example.com', CONVEX_DEPLOY_KEY: 'prod:doppler-deploy-key' },
  });
  assert.equal(r.status, 0, r.output);
  assert.ok(r.calls.length >= 3, JSON.stringify(r.calls));
  for (const c of r.calls) {
    assert.equal(c.deployKey, 'prod:fake-deploy-key');
    assert.equal(c.prodKey, null);
  }
  assert.deepEqual(r.state, { ADMIN_EMAIL: 'a@example.com' });
  assert.ok(!r.output.includes('fake-deploy-key'), r.output);
});

test('prd takes CONVEX_PROD_DEPLOY_KEY from the shell before .env.local', (t) => {
  const r = makeBox(t).run({
    args: ['--config=prd'],
    envLocal: 'CONVEX_PROD_DEPLOY_KEY=prod:file-deploy-key\n',
    extraEnv: { CONVEX_PROD_DEPLOY_KEY: 'prod:shell-deploy-key' },
    doppler: { ADMIN_EMAIL: 'a@example.com' },
  });
  assert.equal(r.status, 0, r.output);
  for (const c of r.calls) assert.equal(c.deployKey, 'prod:shell-deploy-key');
});

test('dev never hands the production key to convex', (t) => {
  const r = makeBox(t).run({
    envLocal: 'CONVEX_PROD_DEPLOY_KEY=prod:file-deploy-key\n',
    extraEnv: { CONVEX_PROD_DEPLOY_KEY: 'prod:shell-deploy-key', CONVEX_DEPLOY_KEY: 'prod:shell-deploy-key' },
    doppler: { ADMIN_EMAIL: 'a@example.com' },
  });
  assert.equal(r.status, 0, r.output);
  assert.ok(r.calls.length >= 2, JSON.stringify(r.calls));
  for (const c of r.calls) {
    assert.equal(c.deployKey, null, c.argv.join(' '));
    assert.equal(c.prodKey, null, c.argv.join(' '));
  }
});

test('dev refuses to run while .env.local holds a production key as CONVEX_DEPLOY_KEY (export prefix, last assignment)', (t) => {
  const box = makeBox(t);
  for (const envLocal of [
    'CONVEX_DEPLOY_KEY=prod:file-deploy-key\n',
    'export CONVEX_DEPLOY_KEY=prod:file-deploy-key\n',
    'CONVEX_DEPLOY_KEY=dev:fake-dev-1|x\nCONVEX_DEPLOY_KEY="prod:file-deploy-key"\n',
    // A dev key inside a multiline quoted value is not an assignment (dotenv).
    'CONVEX_DEPLOY_KEY=prod:file-deploy-key\nNOTE="example\nCONVEX_DEPLOY_KEY=dev:fake-dev-1|x\n"\n',
  ]) {
    const r = box.run({ envLocal, doppler: { ADMIN_EMAIL: 'a@example.com' } });
    assert.equal(r.status, 1, `${JSON.stringify(envLocal)}: ${r.output}`);
    assert.match(r.stderr, /Rename it to CONVEX_PROD_DEPLOY_KEY/);
    assert.deepEqual(r.calls, []);
    assert.ok(!r.output.includes('file-deploy-key'), r.output);
  }
});

test('rejects a missing or unknown --config before touching Doppler or Convex', (t) => {
  const box = makeBox(t);
  for (const args of [[], ['--config', 'staging'], ['--config']]) {
    const r = box.run({ args });
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.output}`);
    assert.match(r.stderr, /Usage|Unknown config/);
    assert.deepEqual(r.calls, []);
  }
});
