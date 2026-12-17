import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// check-convex-auth.mjs is the CI gate that fails when an exported public
// Convex function has no identity check and no `@public-endpoint` reason. It
// scans `convex/` next to its own `scripts/` folder, so each test runs a copy
// in a temporary root with fixture `.ts` files.

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));

function makeRoot(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-convex-auth-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(path.join(SCRIPTS_DIR, 'check-convex-auth.mjs'), path.join(root, 'scripts', 'check-convex-auth.mjs'));
  for (const [rel, src] of Object.entries(files)) {
    const full = path.join(root, 'convex', rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, src);
  }
  return root;
}

function gate(root, ...args) {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'check-convex-auth.mjs'), ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  return { ...r, json: args.includes('--json') ? JSON.parse(r.stdout) : null };
}

const HEADER = 'import { mutation, query } from "./_generated/server";\n';

const CLEAN = {
  'users.ts': `${HEADER}
export const me = query({
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    return identity;
  },
});

export const adminOnly = mutation({
  handler: async (ctx) => {
    if (!(await isCurrentUserAdminMutation(ctx))) throw new Error("no");
  },
});

export const upsert = internalMutation({ handler: async () => {} });

export const webhook = httpAction(async () => new Response());

// @public-endpoint: violations are recorded before a session exists; abuse is
// bounded by the SECURITY_LOG_KEY shared key.
export const logViolation = mutation({ handler: async () => {} });

export const NOT_A_FUNCTION = 42;
export const helper = someOtherFactory({});
`,
  // Generated code is never scanned.
  '_generated/api.ts': `\nexport const leaked = mutation({ handler: async () => {} });\n`,
  // Only .ts files are scanned.
  'notes.md': `\nexport const fake = mutation({ handler: async () => {} });\n`,
};

test('exits 0 and counts each kind when every public function is covered', (t) => {
  const root = makeRoot(t, CLEAN);
  const r = gate(root, '--json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(r.json, {
    ok: true,
    stats: { total: 5, internal: 2, authed: 2, declaredPublic: 1, violations: 0 },
    findings: [],
  });

  const text = gate(root);
  assert.equal(text.status, 0);
  assert.match(text.stdout, /OK — every public Convex function checks identity or declares itself public\./);
});

test('an exported query, mutation or action with no identity check fails with exit 1', (t) => {
  const root = makeRoot(t, {
    'open.ts': `${HEADER}
export const listAll = query({ handler: async (ctx) => ctx.db.query("users").collect() });

export const wipe = mutation({ handler: async () => {} });
`,
    'nested/deeper.ts': `\nexport const fetchIt = action({ handler: async () => {} });\n`,
  });
  const r = gate(root, '--json');
  assert.equal(r.status, 1);
  assert.equal(r.json.ok, false);
  assert.deepEqual(
    r.json.findings.map(({ file, line, name, kind, reason }) => ({ file, line, name, kind, reason })),
    [
      { file: path.join('convex', 'nested', 'deeper.ts'), line: 2, name: 'fetchIt', kind: 'action',
        reason: 'exported public function with no identity check and no @public-endpoint declaration' },
      { file: path.join('convex', 'open.ts'), line: 3, name: 'listAll', kind: 'query',
        reason: 'exported public function with no identity check and no @public-endpoint declaration' },
      { file: path.join('convex', 'open.ts'), line: 5, name: 'wipe', kind: 'mutation',
        reason: 'exported public function with no identity check and no @public-endpoint declaration' },
    ].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
  );

  const text = gate(root);
  assert.equal(text.status, 1);
  assert.match(text.stdout, /VIOLATIONS/);
  assert.match(text.stdout, /convex[/\\]open\.ts:5 {2}wipe \(mutation\)/);
});

test('a @public-endpoint with no reason or a reason under 12 characters fails with its own message', (t) => {
  const root = makeRoot(t, {
    'public.ts': `${HEADER}
// @public-endpoint
export const bare = query({ handler: async () => 1 });

// @public-endpoint: too short
export const short = query({ handler: async () => 1 });

/**
 * @public-endpoint: read-only list of public blog slugs, no user data
 */
export const ok = query({ handler: async () => 1 });

// @public-endpoint: separated by a blank line, which the gate tolerates

export const detached = query({ handler: async () => 1 });

// An unrelated comment above the export is not an opt-out.
export const commented = query({ handler: async () => 1 });
`,
  });
  const r = gate(root, '--json');
  assert.equal(r.status, 1);
  assert.equal(r.json.stats.declaredPublic, 2); // ok, detached
  assert.deepEqual(
    r.json.findings.map((f) => [f.name, f.reason]),
    [
      ['bare', '@public-endpoint present but its justification is missing or too short'],
      ['short', '@public-endpoint present but its justification is missing or too short'],
      ['commented', 'exported public function with no identity check and no @public-endpoint declaration'],
    ]
  );
});

test('checks an export on the very first line of a file', (t) => {
  // Regression: the export regex required a preceding newline, so a file that
  // starts with `export const x = mutation(` was never checked.
  const root = makeRoot(t, {
    'first.ts': `export const firstLine = mutation({ handler: async () => {} });\n`,
  });
  const r = gate(root, '--json');
  assert.equal(r.status, 1, r.stdout);
  assert.deepEqual(r.json.findings.map((f) => [f.name, f.line]), [['firstLine', 1]]);
});

test('an empty or missing convex/ folder is clean', (t) => {
  const root = makeRoot(t, {});
  const r = gate(root, '--json');
  assert.equal(r.status, 0);
  assert.deepEqual(r.json.stats, { total: 0, internal: 0, authed: 0, declaredPublic: 0, violations: 0 });
});

test('the repository\'s own convex/ folder passes the gate', () => {
  const r = spawnSync(process.execPath, [path.join(SCRIPTS_DIR, 'check-convex-auth.mjs'), '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.ok(JSON.parse(r.stdout).stats.total > 0);
});

test('text mode: a clean tree prints the summary and exits 0', (t) => {
  const root = makeRoot(t, CLEAN);
  const r = gate(root);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^Convex auth gate\n/);
  assert.match(r.stdout, /exported functions checked : 5\n/);
  assert.match(r.stdout, /internal \(not client-reachable\) : 2\n/);
  assert.match(r.stdout, /public, identity checked {3}: 2\n/);
  assert.match(r.stdout, /public, declared via @public-endpoint : 1\n/);
  assert.match(r.stdout, /violations {17}: 0\n/);
  assert.match(r.stdout, /OK — every public Convex function checks identity or declares itself public\./);
  assert.doesNotMatch(r.stdout, /VIOLATIONS/);
});

test('text mode: violations are listed with file:line and fixes, and exit 1', (t) => {
  const root = makeRoot(t, {
    'open.ts': `${HEADER}\nexport const leaky = mutation({ handler: async () => {} });\n`,
  });
  const r = gate(root);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /violations {17}: 1\n/);
  assert.match(r.stdout, /\nVIOLATIONS\n/);
  assert.match(r.stdout, new RegExp(`  ${path.join('convex', 'open.ts').replace(/\\/g, '\\\\')}:3  leaky \\(mutation\\)\\n`));
  assert.match(r.stdout, /exported public function with no identity check and no @public-endpoint declaration/);
  assert.match(r.stdout, /Fix by one of:/);
  assert.match(r.stdout, /\/\/ @public-endpoint: <why this cannot require auth, and what bounds abuse>/);
  assert.doesNotMatch(r.stdout, /OK — every/);
});

test('text mode on the repository\'s own convex/ folder prints OK and exits 0', () => {
  const r = spawnSync(process.execPath, [path.join(SCRIPTS_DIR, 'check-convex-auth.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^Convex auth gate\n/);
  assert.match(r.stdout, /violations {17}: 0\n/);
  assert.match(r.stdout, /OK — every public Convex function checks identity or declares itself public\./);
});
