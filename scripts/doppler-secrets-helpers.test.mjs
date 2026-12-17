/**
 * scripts/lib/doppler.mjs: resolveSecret, createServiceToken, pushTokenToGithub,
 * setSecrets and uploadInitialSecrets.
 *
 * Each test copies the helper into a throwaway repo root (the helper finds
 * `.doppler.yaml` next to its own `scripts/` folder) and runs a small driver
 * with stub `doppler` and `gh` binaries on an isolated PATH. The stubs record
 * argv and stdin; nothing reaches the real Doppler or GitHub, and every token
 * and value here is synthetic.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isolatedTestPath, ISOLATED_SYSTEM_PATH } from './lib/isolated-test-path.mjs';

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const TOKEN = 'dp.st.dev.synthetic-token-value';

const STUB = (name) => `#!${process.execPath}
const fs = require('node:fs');
const argv = process.argv.slice(2);
const sub = argv.slice(0, 3).join(' ');
const readsStdin = ${JSON.stringify(name)} === 'gh' || sub.startsWith('secrets set');
const stdin = readsStdin ? fs.readFileSync(0, 'utf-8') : null;
fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ bin: ${JSON.stringify(name)}, argv, stdin }) + '\\n');
if (${JSON.stringify(name)} === 'gh') process.exit(Number(process.env.STUB_GH_EXIT || 0));
if (sub.startsWith('secrets download')) {
  if (process.env.STUB_DOWNLOAD_FAIL) { console.error('Doppler Error: synthetic outage'); process.exit(1); }
  console.log(process.env.STUB_DOPPLER_JSON || '{}');
} else if (sub === 'configs tokens create') {
  console.log(process.env.STUB_TOKEN_OUT ?? '');
} else if (sub.startsWith('secrets set')) {
  process.exit(Number(process.env.STUB_SET_EXIT || 0));
}
process.exit(0);
`;

/**
 * Run `body` (driver code that can use every export as `d.*` and must call
 * `out(value)`) in a child process whose cwd is a throwaway folder holding the
 * stub bins and an optional `.env.local`.
 *
 * The driver imports the real scripts/lib/doppler.mjs (so coverage counts it).
 * That module detects Doppler mode from `.doppler.yaml` in the repo root, a
 * gitignored per-developer file, so the driver fakes only that one path:
 * present with project `my-product` when `doppler` is true, absent otherwise,
 * whatever the developer's checkout holds.
 */
function runDriver(t, body, { doppler = true, envLocal, stubs = ['doppler', 'gh'], systemBins = true, env = {} } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'doppler-helpers-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  if (envLocal !== undefined) fs.writeFileSync(path.join(root, '.env.local'), envLocal);

  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  for (const name of stubs) fs.writeFileSync(path.join(bin, name), STUB(name), { mode: 0o755 });

  const marker = path.join(SCRIPTS_DIR, '..', '.doppler.yaml');
  const driver = path.join(root, 'driver.mjs');
  fs.writeFileSync(
    driver,
    `import fs from 'node:fs';
const MARKER = ${JSON.stringify(marker)};
const { existsSync, readFileSync } = fs;
fs.existsSync = (p) => (p === MARKER ? ${doppler} : existsSync(p));
fs.readFileSync = (p, ...rest) =>
  p === MARKER ? 'setup:\\n  project: my-product\\n  config: dev\\n' : readFileSync(p, ...rest);
const d = await import(${JSON.stringify(pathToFileURL(path.join(SCRIPTS_DIR, 'lib', 'doppler.mjs')).href)});
const out = (v) => console.log('RESULT:' + JSON.stringify(v));
const attempt = (fn) => { try { return { ok: fn() ?? null }; } catch (e) { return { error: e.message }; } };
${body}
`
  );

  const log = path.join(root, 'calls.jsonl');
  let PATH = isolatedTestPath([bin], t);
  // GitHub's runners ship a real gh in /usr/bin (and /bin links to /usr/bin), so a
  // test that needs gh to be absent leaves the system folders off. execSync runs
  // /bin/sh by absolute path and `command -v` is a shell builtin.
  if (!systemBins) PATH = PATH.slice(0, -(ISOLATED_SYSTEM_PATH.length + path.delimiter.length));
  const childEnv = { ...process.env, STUB_LOG: log, PATH, ...env };
  // The helper reads these: never inherit them from the developer's shell.
  for (const k of ['GH_REPO', 'CLERK_SECRET_KEY', 'SYNTH_KEY', 'OTHER_KEY']) {
    if (!(k in env)) delete childEnv[k];
  }
  const r = spawnSync(process.execPath, [driver], { cwd: root, encoding: 'utf-8', env: childEnv });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const line = r.stdout.split('\n').find((l) => l.startsWith('RESULT:'));
  assert.ok(line, r.stdout + r.stderr);
  const calls = fs.existsSync(log)
    ? fs.readFileSync(log, 'utf-8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
  return { result: JSON.parse(line.slice('RESULT:'.length)), calls, root, stdout: r.stdout, stderr: r.stderr };
}

const downloads = (calls) => calls.filter((c) => c.bin === 'doppler' && c.argv.slice(0, 2).join(' ') === 'secrets download');

// ---------------------------------------------------------------------------
// resolveSecret
// ---------------------------------------------------------------------------

test('resolveSecret: a flag wins over every other source and is never filtered', (t) => {
  const { result, calls } = runDriver(
    t,
    `out(d.resolveSecret('SYNTH_KEY', { flag: 'from-flag', config: 'dev', accept: () => false }));`,
    { env: { SYNTH_KEY: 'from-env', STUB_DOPPLER_JSON: JSON.stringify({ SYNTH_KEY: 'from-doppler' }) } }
  );
  assert.deepEqual(result, { value: 'from-flag', source: 'flag' });
  assert.equal(downloads(calls).length, 0);
});

test('resolveSecret: the environment wins over Doppler', (t) => {
  const { result, calls } = runDriver(t, `out(d.resolveSecret('SYNTH_KEY', { config: 'dev' }));`, {
    env: { SYNTH_KEY: 'from-env', STUB_DOPPLER_JSON: JSON.stringify({ SYNTH_KEY: 'from-doppler' }) },
  });
  assert.deepEqual(result, { value: 'from-env', source: 'environment' });
  assert.equal(downloads(calls).length, 0);
});

test('resolveSecret: Doppler mode reads the given config', (t) => {
  const { result, calls } = runDriver(t, `out(d.resolveSecret('SYNTH_KEY', { config: 'prd' }));`, {
    env: { STUB_DOPPLER_JSON: JSON.stringify({ SYNTH_KEY: 'from-doppler' }) },
  });
  assert.deepEqual(result, { value: 'from-doppler', source: 'Doppler prd' });
  const [dl] = downloads(calls);
  assert.deepEqual(dl.argv.slice(-4), ['--project', 'my-product', '--config', 'prd']);
});

test('resolveSecret: Doppler mode ignores .env.local', (t) => {
  const { result } = runDriver(t, `out(d.resolveSecret('SYNTH_KEY', { config: 'dev', envFile: '.env.local' }));`, {
    envLocal: 'SYNTH_KEY=from-file\n',
    env: { STUB_DOPPLER_JSON: '{}' },
  });
  assert.equal(result.value, undefined);
  assert.match(result.error, /checked the SYNTH_KEY environment variable, Doppler dev\)/);
});

test('resolveSecret: a value accept() rejects is skipped and the next source is used', (t) => {
  const { result } = runDriver(
    t,
    `out(d.resolveSecret('SYNTH_KEY', { config: 'prd', accept: (v) => v.startsWith('sk_live_') }));`,
    { env: { SYNTH_KEY: 'sk_test_env', STUB_DOPPLER_JSON: JSON.stringify({ SYNTH_KEY: 'sk_live_doppler' }) } }
  );
  assert.deepEqual(result, { value: 'sk_live_doppler', source: 'Doppler prd' });
});

test('resolveSecret: when every value is rejected the error names the sources, never a value', (t) => {
  const { result } = runDriver(
    t,
    `out(d.resolveSecret('SYNTH_KEY', { config: 'prd', flagName: '--secret-key', accept: () => false, expected: 'an sk_live_ key' }));`,
    { env: { SYNTH_KEY: 'sk_test_ENVVALUE', STUB_DOPPLER_JSON: JSON.stringify({ SYNTH_KEY: 'sk_test_DOPPLERVALUE' }) } }
  );
  assert.equal(result.value, undefined);
  assert.equal(
    result.error,
    'SYNTH_KEY not found (checked the SYNTH_KEY environment variable, Doppler prd, --secret-key). ' +
      'Skipped the value in environment, Doppler prd: an sk_live_ key.'
  );
  assert.doesNotMatch(result.error, /ENVVALUE|DOPPLERVALUE/);
});

test('resolveSecret: a rejected value without `expected` says "not accepted"', (t) => {
  const { result } = runDriver(t, `out(d.resolveSecret('SYNTH_KEY', { accept: () => false }));`, {
    env: { SYNTH_KEY: 'x' },
  });
  assert.match(result.error, /Skipped the value in environment: not accepted\.$/);
});

test('resolveSecret: a failed Doppler download is attempted once per config and reported', (t) => {
  const { result, calls } = runDriver(
    t,
    `out([
      d.resolveSecret('SYNTH_KEY', { config: 'dev' }),
      d.resolveSecret('OTHER_KEY', { config: 'dev' }),
      d.resolveSecret('SYNTH_KEY', { config: 'prd' }),
    ]);`,
    { env: { STUB_DOWNLOAD_FAIL: '1' } }
  );
  assert.deepEqual(
    downloads(calls).map((c) => c.argv.at(-1)),
    ['dev', 'prd'],
    'one download per config, even after a failure'
  );
  for (const [i, r] of result.entries()) {
    assert.equal(r.value, undefined);
    assert.match(r.error, new RegExp(`Doppler ${i < 2 ? 'dev' : 'prd'} could not be read: Command failed`));
  }
});

test('resolveSecret: a successful download is shared by later lookups in the same config', (t) => {
  const { result, calls } = runDriver(
    t,
    `out([d.resolveSecret('SYNTH_KEY', { config: 'dev' }), d.resolveSecret('OTHER_KEY', { config: 'dev' })]);`,
    { env: { STUB_DOPPLER_JSON: JSON.stringify({ SYNTH_KEY: 'a', OTHER_KEY: 'b' }) } }
  );
  assert.deepEqual(result.map((r) => r.value), ['a', 'b']);
  assert.equal(downloads(calls).length, 1);
});

test('resolveSecret: Doppler mode without a config skips Doppler', (t) => {
  const { result, calls } = runDriver(t, `out(d.resolveSecret('SYNTH_KEY'));`);
  assert.equal(result.error, 'SYNTH_KEY not found (checked the SYNTH_KEY environment variable).');
  assert.equal(downloads(calls).length, 0);
});

test('resolveSecret: legacy mode reads .env.local and strips one matching pair of quotes', (t) => {
  const { result } = runDriver(
    t,
    `const r = (k) => d.resolveSecret(k, { envFile: '.env.local' }).value;
out({ dq: r('DQ'), sq: r('SQ'), bare: r('BARE'), mixed: r('MIXED'), inner: r('INNER') });`,
    {
      doppler: false,
      envLocal: [
        'DQ="double-quoted"',
        "SQ='single-quoted'",
        'BARE=  plain-value  ',
        `MIXED="mismatched'`,
        `INNER="a"b"`,
        '',
      ].join('\n'),
    }
  );
  assert.deepEqual(result, {
    dq: 'double-quoted',
    sq: 'single-quoted',
    bare: 'plain-value',
    mixed: `"mismatched'`,
    inner: 'a"b',
  });
});

test('resolveSecret: legacy mode ignores placeholders and reports what it checked', (t) => {
  const { result } = runDriver(
    t,
    `out(['ANGLE', 'YOURS', 'EMPTY', 'ABSENT'].map((k) => d.resolveSecret(k, { envFile: '.env.local', flagName: '--key' })));`,
    { doppler: false, envLocal: 'ANGLE=<your secret here>\nYOURS=your_clerk_secret_key\nEMPTY=\n' }
  );
  assert.deepEqual(
    result.map((r) => r.error),
    ['ANGLE', 'YOURS', 'EMPTY', 'ABSENT'].map((k) => `${k} not found (checked the ${k} environment variable, .env.local, --key).`)
  );
});

test('resolveSecret: legacy mode with a missing .env.local file is not an error', (t) => {
  const { result } = runDriver(t, `out(d.resolveSecret('SYNTH_KEY', { envFile: '.env.local' }));`, { doppler: false });
  assert.equal(result.error, 'SYNTH_KEY not found (checked the SYNTH_KEY environment variable, .env.local).');
});

test('resolveSecret: accept() also filters the .env.local value', (t) => {
  const { result } = runDriver(
    t,
    `out(d.resolveSecret('SYNTH_KEY', { envFile: '.env.local', accept: (v) => v.startsWith('sk_live_'), expected: 'a live key' }));`,
    { doppler: false, envLocal: 'SYNTH_KEY=sk_test_FILEVALUE\n' }
  );
  assert.match(result.error, /Skipped the value in \.env\.local: a live key\./);
  assert.doesNotMatch(result.error, /FILEVALUE/);
});

// ---------------------------------------------------------------------------
// createServiceToken
// ---------------------------------------------------------------------------

test('createServiceToken returns the trimmed dp. token', (t) => {
  const { result, calls } = runDriver(t, `out(d.createServiceToken('dev', 'ci', 'my-product'));`, {
    env: { STUB_TOKEN_OUT: `  ${TOKEN}  ` },
  });
  assert.equal(result, TOKEN);
  assert.deepEqual(calls[0].argv, ['configs', 'tokens', 'create', 'ci', '--project', 'my-product', '--config', 'dev', '--plain']);
});

test('createServiceToken rejects output that is not a dp. token, without echoing it', (t) => {
  const { result } = runDriver(t, `out(attempt(() => d.createServiceToken('dev', 'ci')));`, {
    env: { STUB_TOKEN_OUT: 'Error: something went wrong UNEXPECTEDOUTPUT' },
  });
  assert.deepEqual(result, { error: 'Unexpected service-token format from doppler.' });
});

test('createServiceToken shell-quotes the token name, project and config', (t) => {
  const name = `ci token's $(touch PWNED-name) \`touch PWNED-tick\``;
  const project = `my app; touch PWNED-project`;
  const config = `dev'; touch PWNED-config; '`;
  const { result, calls, root } = runDriver(
    t,
    `out(d.createServiceToken(${JSON.stringify(config)}, ${JSON.stringify(name)}, ${JSON.stringify(project)}));`,
    { env: { STUB_TOKEN_OUT: TOKEN } }
  );
  assert.equal(result, TOKEN);
  assert.deepEqual(calls[0].argv, ['configs', 'tokens', 'create', name, '--project', project, '--config', config, '--plain']);
  assert.deepEqual(fs.readdirSync(root).filter((f) => f.startsWith('PWNED')), []);
});

// ---------------------------------------------------------------------------
// pushTokenToGithub
// ---------------------------------------------------------------------------

test('pushTokenToGithub sends the token on stdin and names the resolved repo', (t) => {
  const { calls, stdout, stderr } = runDriver(t, `d.pushTokenToGithub(${JSON.stringify(TOKEN)}, 'DOPPLER_TOKEN'); out('done');`, {
    env: { GH_REPO: 'owner/product' },
  });
  const gh = calls.filter((c) => c.bin === 'gh');
  assert.equal(gh.length, 1);
  assert.deepEqual(gh[0].argv, ['secret', 'set', 'DOPPLER_TOKEN', '-R', 'owner/product']);
  assert.equal(gh[0].stdin, TOKEN);
  assert.ok(!stdout.includes(TOKEN) && !stderr.includes(TOKEN));
});

test('pushTokenToGithub without a resolved repo leaves -R off', (t) => {
  const { calls } = runDriver(t, `d.pushTokenToGithub(${JSON.stringify(TOKEN)}, 'DOPPLER_TOKEN', null); out('done');`);
  const [gh] = calls.filter((c) => c.bin === 'gh');
  assert.deepEqual(gh.argv, ['secret', 'set', 'DOPPLER_TOKEN']);
  assert.equal(gh.stdin, TOKEN);
});

test('pushTokenToGithub without gh on PATH throws without the token', (t) => {
  const { result, calls } = runDriver(t, `out(attempt(() => d.pushTokenToGithub(${JSON.stringify(TOKEN)}, 'DOPPLER_TOKEN', 'o/r')));`, {
    stubs: ['doppler'],
    systemBins: false,
  });
  assert.match(result.error, /GitHub CLI \(`gh`\) is required/);
  assert.ok(!result.error.includes(TOKEN));
  assert.equal(calls.length, 0);
});

test('pushTokenToGithub throws on a non-zero gh exit without the token', (t) => {
  const { result, stdout, stderr } = runDriver(
    t,
    `out(attempt(() => d.pushTokenToGithub(${JSON.stringify(TOKEN)}, 'DOPPLER_TOKEN', 'o/r')));`,
    { env: { STUB_GH_EXIT: '1' } }
  );
  assert.deepEqual(result, { error: 'gh secret set DOPPLER_TOKEN failed.' });
  assert.ok(!stdout.includes(TOKEN) && !stderr.includes(TOKEN));
});

// ---------------------------------------------------------------------------
// setSecrets / uploadInitialSecrets
// ---------------------------------------------------------------------------

test('setSecrets sets each defined value on stdin and skips null/undefined', (t) => {
  const { calls } = runDriver(
    t,
    `d.setSecrets({ A_KEY: 'value-a', NUM: 42, SKIP_U: undefined, SKIP_N: null, EMPTY: '' }, 'dev'); out('done');`
  );
  const sets = calls.filter((c) => c.argv[0] === 'secrets' && c.argv[1] === 'set');
  assert.deepEqual(
    sets.map((c) => [c.argv, c.stdin]),
    [
      [['secrets', 'set', 'A_KEY', '--project', 'my-product', '--config', 'dev', '--silent'], 'value-a'],
      [['secrets', 'set', 'NUM', '--project', 'my-product', '--config', 'dev', '--silent'], '42'],
      [['secrets', 'set', 'EMPTY', '--project', 'my-product', '--config', 'dev', '--silent'], ''],
    ]
  );
});

test('setSecrets stops at the first failure and names only the key', (t) => {
  const { result, calls } = runDriver(
    t,
    `out(attempt(() => d.setSecrets({ FIRST: 'SECRETVALUE1', SECOND: 'SECRETVALUE2' }, 'dev', 'proj')));`,
    { env: { STUB_SET_EXIT: '1' } }
  );
  assert.deepEqual(result, { error: 'doppler secrets set FIRST failed.' });
  assert.equal(calls.length, 1);
});

test('uploadInitialSecrets uploads an existing file with quoted arguments', (t) => {
  const { calls } = runDriver(
    t,
    `fs.writeFileSync('my env.txt', 'A=1\\n');
d.uploadInitialSecrets('my env.txt', 'dev'); out('done');`
  );
  assert.deepEqual(calls[0].argv, ['secrets', 'upload', 'my env.txt', '--project', 'my-product', '--config', 'dev']);
});

test('uploadInitialSecrets refuses a missing file before calling doppler', (t) => {
  const { result, calls } = runDriver(t, `out(attempt(() => d.uploadInitialSecrets('nope.env', 'dev')));`);
  assert.deepEqual(result, { error: 'Cannot upload secrets — file not found: nope.env' });
  assert.equal(calls.length, 0);
});
