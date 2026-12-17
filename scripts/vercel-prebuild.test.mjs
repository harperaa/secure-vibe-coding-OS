import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// vercel-prebuild.mjs runs on Vercel before `next build`, downloads every
// Doppler secret and writes them to .env.production.local for Next.js to read.
// The script runs from a temporary copy (so the file lands in a scratch root),
// with `fetch` replaced by a preload that serves canned Doppler responses and
// `setTimeout` replaced so the retry backoff is recorded instead of waited for.

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(SCRIPTS_DIR, '..');
const TOKEN = 'dp.st.fake-test-token-0123456789';

const PRELOAD = `
import fs from 'node:fs';
const log = process.env.FAKE_LOG;
const responses = JSON.parse(process.env.FAKE_DOPPLER_RESPONSES);
let call = 0;
const record = (entry) => fs.appendFileSync(log, JSON.stringify(entry) + '\\n');
globalThis.fetch = async (url, init) => {
  const r = responses[Math.min(call, responses.length - 1)];
  call++;
  record({ kind: 'fetch', url: String(url), authorization: init?.headers?.Authorization });
  if (r.throw) throw new Error(r.throw);
  return {
    ok: r.status >= 200 && r.status < 300,
    status: r.status,
    statusText: r.statusText ?? '',
    json: async () => r.body,
  };
};
globalThis.setTimeout = (fn, ms) => { record({ kind: 'sleep', ms }); queueMicrotask(fn); return 0; };
`;

function makeRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vercel-prebuild-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(path.join(SCRIPTS_DIR, 'vercel-prebuild.mjs'), path.join(root, 'scripts', 'vercel-prebuild.mjs'));
  fs.writeFileSync(path.join(root, 'preload.mjs'), PRELOAD);
  const log = path.join(root, 'calls.jsonl');
  const envFile = path.join(root, '.env.production.local');

  const run = ({ token = TOKEN, responses = [{ status: 200, body: {} }] } = {}) => {
    const env = { ...process.env, FAKE_LOG: log, FAKE_DOPPLER_RESPONSES: JSON.stringify(responses) };
    delete env.DOPPLER_TOKEN;
    if (token !== null) env.DOPPLER_TOKEN = token;
    const r = spawnSync(
      process.execPath,
      ['--import', path.join(root, 'preload.mjs'), path.join(root, 'scripts', 'vercel-prebuild.mjs')],
      { cwd: root, env, encoding: 'utf8', timeout: 30000 }
    );
    return { ...r, output: r.stdout + r.stderr };
  };
  const calls = () =>
    fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

  return { root, envFile, run, calls };
}

// Read the file back the way `next build` does: @next/env (dotenv + dotenv-expand).
// Runs in a child process because loadEnvConfig caches and writes to process.env.
function loadLikeNext(dir) {
  const script = `
    const { createRequire } = require('node:module');
    const req = createRequire(${JSON.stringify(path.join(REPO_ROOT, 'package.json'))});
    const { loadEnvConfig } = req('@next/env');
    const r = loadEnvConfig(${JSON.stringify(dir)}, false, { info() {}, error(e) { throw e; } });
    process.stdout.write(JSON.stringify(r.parsedEnv));
  `;
  const env = { NODE_ENV: 'production' };
  const r = spawnSync(process.execPath, ['-e', script], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('skips without DOPPLER_TOKEN: exit 0, no fetch, no env file', (t) => {
  const box = makeRoot(t);
  const r = box.run({ token: null });
  assert.equal(r.status, 0, r.output);
  assert.match(r.stdout, /DOPPLER_TOKEN not set/);
  assert.deepEqual(box.calls(), []);
  assert.equal(fs.existsSync(box.envFile), false);
});

test('writes every secret so that Next.js reads back the exact value', (t) => {
  const box = makeRoot(t);
  const secrets = {
    PLAIN: 'sk_test_abc123',
    WITH_EQUALS: 'base64+/padding==',
    DOLLAR: 'pa$$word$HOME${PATH}',
    ESCAPED_DOLLAR: 'a\\$b',
    DOUBLE_QUOTE: 'say "hi"',
    SINGLE_QUOTE: "it's",
    BOTH_QUOTES: `it's "quoted"`,
    BACKSLASH: 'C:\\path\\to',
    TRAILING_BACKSLASH: 'ends with \\',
    LITERAL_BACKSLASH_N: 'not\\na newline',
    NEWLINE: 'line1\nline2',
    HASH: 'value # not a comment',
    SPACES: '  padded  ',
    BACKTICK: 'run `cmd`',
    SINGLE_AND_BACKTICK: "it's `x` \$y",
    EMPTY: '',
    NEXT_PUBLIC_CONVEX_URL: 'https://example.convex.cloud',
  };
  const r = box.run({ responses: [{ status: 200, body: { ...secrets, DROPPED_NULL: null } }] });
  assert.equal(r.status, 0, r.output);
  assert.match(r.stdout, new RegExp(`wrote ${Object.keys(secrets).length + 1} secrets`));

  assert.deepEqual(loadLikeNext(box.root), secrets);
  assert.equal(fs.statSync(box.envFile).mode & 0o777, 0o600);
});

test('never writes a Convex deploy key from Doppler, and names it without its value', (t) => {
  const box = makeRoot(t);
  const r = box.run({ responses: [{ status: 200, body: {
    NEXT_PUBLIC_CONVEX_URL: 'https://example.convex.cloud',
    CONVEX_DEPLOY_KEY: 'prod:happy-cat-123|dk-synthetic-secret',
    CONVEX_PROD_DEPLOY_KEY: 'prod:happy-cat-123|dk-synthetic-secret',
  } }] });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(loadLikeNext(box.root), { NEXT_PUBLIC_CONVEX_URL: 'https://example.convex.cloud' });
  assert.doesNotMatch(fs.readFileSync(box.envFile, 'utf8'), /DEPLOY_KEY|dk-synthetic-secret/);
  assert.match(r.stderr, /skipped CONVEX_DEPLOY_KEY from Doppler/);
  assert.match(r.stderr, /skipped CONVEX_PROD_DEPLOY_KEY from Doppler/);
  assert.doesNotMatch(r.output, /dk-synthetic-secret|happy-cat-123/);
});

test('sends the token as a bearer header and never prints it or any secret value', (t) => {
  const box = makeRoot(t);
  const r = box.run({ responses: [{ status: 200, body: { CLERK_SECRET_KEY: 'sk_live_SUPERSECRETVALUE' } }] });
  assert.equal(r.status, 0, r.output);
  const [fetchCall] = box.calls();
  assert.equal(fetchCall.authorization, `Bearer ${TOKEN}`);
  assert.match(fetchCall.url, /^https:\/\/api\.doppler\.com\//);
  assert.ok(!r.output.includes(TOKEN), r.output);
  assert.ok(!r.output.includes('SUPERSECRETVALUE'), r.output);
});

test('retries a failed fetch with backoff and succeeds', (t) => {
  const box = makeRoot(t);
  const r = box.run({
    responses: [
      { status: 503, statusText: 'Service Unavailable' },
      { throw: 'socket hang up' },
      { status: 200, body: { A: '1' } },
    ],
  });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(
    box.calls().map((c) => (c.kind === 'sleep' ? c.ms : c.kind)),
    ['fetch', 500, 'fetch', 1000, 'fetch']
  );
  assert.deepEqual(loadLikeNext(box.root), { A: '1' });
});

test('exits 1 without writing a file after three failed attempts', (t) => {
  const box = makeRoot(t);
  const r = box.run({ responses: [{ status: 401, statusText: 'Unauthorized' }] });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /failed after 3 attempts: Doppler API returned 401 Unauthorized/);
  assert.equal(box.calls().filter((c) => c.kind === 'fetch').length, 3);
  assert.equal(fs.existsSync(box.envFile), false);
  assert.ok(!r.output.includes(TOKEN), r.output);
});

test('refuses to build when Doppler returns no secrets', (t) => {
  const box = makeRoot(t);
  const r = box.run({ responses: [{ status: 200, body: {} }] });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /0 secrets/);
  assert.equal(fs.existsSync(box.envFile), false);
});

test('refuses a value it cannot write losslessly, naming the key but not the value', (t) => {
  const box = makeRoot(t);
  // Contains all three dotenv quote characters, so no quoting reads back exactly.
  const value = `a'b"c\`d-UNWRITABLE`;
  const r = box.run({ responses: [{ status: 200, body: { OK: 'fine', TRICKY: value } }] });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /TRICKY/);
  assert.ok(!r.output.includes('UNWRITABLE'), r.output);
  assert.equal(fs.existsSync(box.envFile), false);
});

test('refuses a double-quoted value that contains a literal \\n, which Next.js would turn into a newline', (t) => {
  const box = makeRoot(t);
  const r = box.run({ responses: [{ status: 200, body: { TRICKY: "it's `x` a\\nb" } }] });
  assert.equal(r.status, 1, r.output);
  assert.match(r.stderr, /Secret TRICKY cannot be written/);
  assert.equal(fs.existsSync(box.envFile), false);
});

test('a value ending in a backslash does not swallow the next record', (t) => {
  // In a quoted value, `\'` can be read as an escaped quote, letting the value
  // run on to the next record's opening quote and turn its rest into a comment.
  const box = makeRoot(t);
  const secrets = { A: 'ends with \\', B: '#tag', C: 'C:\\dir\\', D: "'tail'" };
  const r = box.run({ responses: [{ status: 200, body: secrets }] });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(loadLikeNext(box.root), secrets);
});

test('refuses a value ending in a backslash that cannot be written unquoted', (t) => {
  const box = makeRoot(t);
  for (const value of ['has # hash \\', ' leading space \\', 'two\nlines \\', "'starts with a quote \\"]) {
    const r = box.run({ responses: [{ status: 200, body: { OK: 'fine', TRICKY: value } }] });
    assert.equal(r.status, 1, JSON.stringify(value) + r.output);
    assert.match(r.stderr, /Secret TRICKY cannot be written/);
    assert.equal(fs.existsSync(box.envFile), false);
  }
});

test('a value with carriage returns reads back with the carriage returns', (t) => {
  // dotenv turns every raw \r\n and \r in the file into \n before parsing.
  const box = makeRoot(t);
  const secrets = { CRLF: 'a\r\nb', CR: 'x\ry', CR_DOLLAR: "it's $Z\r", BACKSLASH_CR: 'p\\\rq', AFTER: 'ok' };
  const r = box.run({ responses: [{ status: 200, body: secrets }] });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(loadLikeNext(box.root), secrets);
});

test('common Doppler value shapes read back unchanged', (t) => {
  const box = makeRoot(t);
  const pemBody = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7\nfakefakefake+/==';
  const secrets = {
    URL: 'https://fake-app.clerk.accounts.dev/path?x=1&y=2#frag',
    // Fake: {"alg":"HS256"}.{"sub":"1234"}."signature" — a shape fixture, not a credential.
    JWT: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl-_', // nosemgrep: generic.secrets.security.detected-jwt-token.detected-jwt-token
    BASE64: 'U29tZSBmYWtlIGJhc2U2NCB2YWx1ZQ+/=',
    PEM_NEWLINES: `-----BEGIN PRIVATE KEY-----\n${pemBody}\n-----END PRIVATE KEY-----\n`,
    PEM_LITERAL_N: `-----BEGIN PRIVATE KEY-----\\n${pemBody.replace('\n', '\\n')}\\n-----END PRIVATE KEY-----\\n`,
    JSON_BLOB: '{"type":"service_account","private_key":"-----BEGIN KEY-----\\nabc\\n-----END KEY-----\\n","n":1}',
    JSON_WITH_APOSTROPHE: `{"name":"it's","key":"a\\nb"}`,
    // Backtick-quoted (it contains '), with a literal \n and \r: dotenv only
    // turns those into control characters inside "...".
    BACKTICK_LITERAL_N: "it's not\\na newline\\r",
  };
  const r = box.run({ responses: [{ status: 200, body: secrets }] });
  assert.equal(r.status, 0, r.output);
  assert.deepEqual(loadLikeNext(box.root), secrets);
});
