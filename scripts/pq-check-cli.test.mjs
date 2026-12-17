/**
 * pq-check.mjs as a CLI: argument errors, exit codes, text and --json output,
 * .env.local, --update-status, and the handshake() wrapper.
 *
 * The real script runs in a child process with a preload that replaces
 * `tls.connect` with a fake socket, so no test opens a network connection.
 * PQ_FAKE picks the outcome: hybrid, classical, error or timeout.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pq-check.mjs');

const FAKE_TLS = `
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
const tls = createRequire(import.meta.url)('node:tls');
tls.connect = (opts, onConnect) => {
  const s = new EventEmitter();
  let onTimeout = null;
  s.getEphemeralKeyInfo = () => ({ name: process.env.PQ_FAKE === 'classical' ? 'X25519' : 'X25519MLKEM768' });
  s.getProtocol = () => 'TLSv1.3';
  s.destroy = () => {};
  s.setTimeout = (_ms, cb) => { onTimeout = cb; };
  setImmediate(() => {
    const mode = process.env.PQ_FAKE;
    if (mode === 'error') s.emit('error', Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    else if (mode === 'timeout') onTimeout();
    else onConnect();
  });
  return s;
};
`;

function cli(t, args, { fake = 'hybrid', envLocal, env = {} } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pq-check-cli-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const preload = path.join(dir, 'fake-tls.mjs');
  fs.writeFileSync(preload, FAKE_TLS);
  if (envLocal !== undefined) fs.writeFileSync(path.join(dir, '.env.local'), envLocal);

  const childEnv = { ...process.env, PQ_FAKE: fake, ...env };
  for (const k of ['PQ_SITE_URLS', 'NEXT_PUBLIC_CLERK_FRONTEND_API_URL', 'NEXT_PUBLIC_CONVEX_URL']) {
    if (!(k in env)) delete childEnv[k];
  }
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, SCRIPT, ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: childEnv,
    timeout: 30000,
  });
  return { ...r, dir };
}

test('an unknown argument exits 2 with the message', (t) => {
  const r = cli(t, ['--bogus']);
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), 'unknown argument: --bogus');
  assert.equal(r.stdout, '');
});

test('a missing option value exits 2', (t) => {
  const r = cli(t, ['--site']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--site needs a value/);
});

test('all links hybrid: text report and exit 0', (t) => {
  const r = cli(t, ['--site', 'example.com']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^Post-quantum key exchange check \(Node v/);
  assert.match(r.stdout, /PQ {3}browser -> site TLS \(example\.com\): X25519MLKEM768/);
  assert.doesNotMatch(r.stdout, /No --site or PQ_SITE_URLS/);
  assert.equal(r.stderr, '');
});

test('without a site the report says only vendors are checked', (t) => {
  const r = cli(t, []);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /No --site or PQ_SITE_URLS: checking vendors and this runtime only\./);
});

test('a classical link we control exits 1 and says so on stderr', (t) => {
  const r = cli(t, ['--site', 'example.com'], { fake: 'classical' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL browser -> site TLS \(example\.com\): X25519 {2}-> serve the domain through Vercel/);
  assert.match(r.stdout, /VEND /);
  assert.match(r.stderr, /1 link\(s\) we control are classical\. See docs\/security\/POST-QUANTUM\.md\./);
});

test('public URLs are read from .env.local in the working directory', (t) => {
  const r = cli(t, ['--json'], {
    fake: 'classical',
    envLocal: 'CLERK_SECRET_KEY=sk_test_not_read\nPQ_SITE_URLS="a.example.com b.example.com"\nNEXT_PUBLIC_CONVEX_URL=https://x-1.convex.cloud\n',
  });
  assert.equal(r.status, 1);
  const { measurements } = JSON.parse(r.stdout);
  const ours = measurements.filter((m) => m.status === 'classical-ours').map((m) => m.host);
  assert.deepEqual(ours, ['a.example.com', 'b.example.com']);
  assert.ok(measurements.some((m) => m.id === 'browser-convex-x-1.convex.cloud'));
  assert.ok(!r.stdout.includes('sk_test_not_read'));
});

test('the process environment overrides .env.local', (t) => {
  const r = cli(t, ['--json'], { envLocal: 'PQ_SITE_URLS=file.example.com\n', env: { PQ_SITE_URLS: 'env.example.com' } });
  const hosts = JSON.parse(r.stdout).measurements.map((m) => m.host);
  assert.ok(hosts.includes('env.example.com'));
  assert.ok(!hosts.includes('file.example.com'));
});

test('--json prints one JSON document with a null delta', (t) => {
  const r = cli(t, ['--json', '--site', 'example.com']);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.delta, null);
  assert.equal(out.measurements[0].id, 'server-node-client');
  assert.ok(out.measurements.every((m) => m.status === 'pq-hybrid'));
});

test('--update-status writes the tracker in the working directory', (t) => {
  const r = cli(t, ['--update-status', '--site', 'example.com']);
  assert.equal(r.status, 0, r.stderr);
  const state = JSON.parse(fs.readFileSync(path.join(r.dir, 'docs', 'security', 'pq-status.json'), 'utf8'));
  assert.notEqual(state.updated, null);
  assert.ok(state.components.some((c) => c.id === 'browser-site-example.com'));
  assert.match(r.stdout, /\n\n\S/); // the delta text follows the report
  assert.ok(fs.existsSync(path.join(r.dir, 'docs', 'security', 'PQ-STATUS.md')));
});

test('--json --update-status puts the delta in the JSON and its text on stderr', (t) => {
  const r = cli(t, ['--json', '--update-status', '--site', 'example.com']);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.notEqual(out.delta, null);
  assert.notEqual(r.stderr.trim(), '');
});

test('handshake errors and timeouts are reported as unknown, not failures', (t) => {
  for (const [fake, reason] of [['error', 'ECONNREFUSED'], ['timeout', 'timeout']]) {
    const r = cli(t, ['--json', '--site', 'example.com'], { fake });
    assert.equal(r.status, 0, r.stderr);
    const site = JSON.parse(r.stdout).measurements.find((m) => m.host === 'example.com');
    assert.equal(site.status, 'unknown');
    assert.equal(site.action, `handshake failed (${reason}); re-run`);
  }
});
