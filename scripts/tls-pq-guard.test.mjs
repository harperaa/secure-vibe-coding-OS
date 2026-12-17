// Guard: no TLS option or Node flag may replace Node's hybrid post-quantum
// key exchange default (X25519MLKEM768:X25519 on OpenSSL 3.5). In Node, an
// `ecdhCurve` / groups setting REPLACES that list instead of adding to it, so
// one line silently turns hybrid PQ off for every outbound call it covers.
// See docs/security/POST-QUANTUM.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SELF = 'scripts/tls-pq-guard.test.mjs';
const DOC = 'docs/security/POST-QUANTUM.md';

// Directory names skipped anywhere in the tree, plus repo-relative paths.
const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'coverage', 'out', '.vercel', 'docs']);
const SKIP_PATHS = new Set(['.claude/skills/pq-migrate/cookbook', SELF]);

const CODE_EXT = /\.(?:[cm]?[jt]sx?)$/;
// Files that can carry NODE_OPTIONS or node-options besides code.
const CONFIG_FILE = /(?:\.(?:ya?ml|json|sh|toml)|^\.env.*|^\.npmrc|^Dockerfile.*|\.dockerfile)$/i;

// Code: options that replace the default group list.
const CODE_RULES = [
  { re: /\becdh_?[Cc]urves?\b/, why: 'ecdhCurve / ecdh_curve TLS option' },
  { re: /\bDEFAULT_ECDH_CURVE\b/, why: 'tls.DEFAULT_ECDH_CURVE override' },
  // The hybrid group exists only in TLS 1.3, so a cap at 1.2 or lower turns it off.
  {
    re: /\bmaxVersion\s*[:=]\s*['"`]TLSv1(?:\.[0-2])?['"`]|\bsecureProtocol\s*[:=]\s*['"`]TLSv1(?:_[12])?_\w*method/,
    why: 'TLS version capped below 1.3',
  },
];
// A groups list naming a curve. Matched across lines (up to the end of the
// statement or object) so a Prettier-wrapped array is still caught.
const GROUPS_RE = /\bgroups\s*[:=]\s*[[('"`][^;{}]{0,300}?(?:X25519|X448|MLKEM|P-\d{3}|prime\d|secp\d|ffdhe)/gi;
// Node CLI flags: cipher lists, curves/groups, or capping TLS below 1.3.
const FLAG_RE = /--(?:tls-cipher-list|tls-max-v1\.[0-2]|[\w-]*ecdh[\w-]*|[\w-]*curves?|tls[\w-]*groups)\b/;

const isComment = (line) => /^\s*(?:\/\/|\/?\*|#)/.test(line);

export function scanFile(rel, text) {
  const findings = [];
  const name = rel.split('/').pop();
  const lines = text.split('\n');

  if (CODE_EXT.test(rel)) {
    lines.forEach((line, i) => {
      if (isComment(line)) return;
      for (const { re, why } of CODE_RULES) {
        if (re.test(line)) findings.push({ file: rel, line: i + 1, why, text: line.trim() });
      }
    });
    for (const m of text.matchAll(GROUPS_RE)) {
      const i = text.slice(0, m.index).split('\n').length - 1;
      if (!isComment(lines[i])) findings.push({ file: rel, line: i + 1, why: 'TLS groups option', text: lines[i].trim() });
    }
  }

  if (name === 'package.json') {
    let scripts = {};
    try { scripts = JSON.parse(text).scripts ?? {}; } catch { /* not our concern here */ }
    for (const [key, cmd] of Object.entries(scripts)) {
      if (typeof cmd === 'string' && FLAG_RE.test(cmd)) {
        findings.push({ file: rel, line: 0, why: `TLS flag in npm script "${key}"`, text: cmd });
      }
    }
  }

  if (CODE_EXT.test(rel) || CONFIG_FILE.test(name)) {
    lines.forEach((line, i) => {
      if (!isComment(line) && /NODE_OPTIONS|node-options/i.test(line) && FLAG_RE.test(line)) {
        findings.push({ file: rel, line: i + 1, why: 'TLS flag in NODE_OPTIONS', text: line.trim() });
      }
    });
  }
  return findings;
}

export function scanTree(root) {
  const findings = [];
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, ent.name);
      const rel = relative(root, abs).split(sep).join('/');
      if (SKIP_PATHS.has(rel)) continue;
      if (ent.isDirectory()) {
        if (!SKIP_DIRS.has(ent.name)) walk(abs);
      } else if (ent.isFile() && (CODE_EXT.test(ent.name) || CONFIG_FILE.test(ent.name))) {
        findings.push(...scanFile(rel, readFileSync(abs, 'utf8')));
      }
    }
  };
  walk(root);
  return findings;
}

export function report(findings) {
  return [
    `${findings.length} TLS setting(s) would replace Node's hybrid post-quantum key exchange (X25519MLKEM768):`,
    ...findings.map((f) => `  ${f.file}${f.line ? `:${f.line}` : ''}  ${f.why}: ${f.text}`),
    `Setting ecdhCurve, ecdh_curve or TLS groups, or curve/cipher flags, replaces the default group list instead of adding to it; capping TLS below 1.3 (maxVersion, secureProtocol, --tls-max-v1.x) removes it.`,
    `Remove the setting. If one host truly needs it, scope it to that host and read ${DOC} first.`,
  ].join('\n');
}

function plant(files) {
  const dir = mkdtempSync(join(tmpdir(), 'tls-pq-guard-'));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  return dir;
}

test('current tree sets no TLS option that disables hybrid post-quantum key exchange', () => {
  const findings = scanTree(ROOT);
  assert.equal(findings.length, 0, report(findings));
});

test('guard fails on a planted ecdhCurve and points to POST-QUANTUM.md', () => {
  const dir = plant({
    'lib/agent.ts': "import https from 'node:https';\nexport const agent = new https.Agent({ ecdhCurve: 'X25519:P-256' });\n",
  });
  try {
    const findings = scanTree(dir);
    assert.equal(findings.length, 1);
    assert.deepEqual([findings[0].file, findings[0].line], ['lib/agent.ts', 2]);
    assert.ok(report(findings).includes(DOC));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('guard catches groups options, DEFAULT_ECDH_CURVE, npm script flags and NODE_OPTIONS', () => {
  const dir = plant({
    'convex/http.js': "tls.connect({ host, groups: ['X25519'] });\n",
    'lib/wrapped.ts': "tls.connect({\n  host,\n  groups: [\n    'X25519MLKEM768',\n    'X25519',\n  ],\n});\n",
    'infra/Dockerfile': 'ENV NODE_OPTIONS=--tls-max-v1.2\n',
    'packages/secure-vibe-runtime/src/net.ts': "tls.DEFAULT_ECDH_CURVE = 'prime256v1';\n",
    'scripts/py.mjs': "const opts = { ecdh_curve: 'secp384r1' };\n",
    'lib/legacy.ts': "new https.Agent({ maxVersion: 'TLSv1.2' });\n",
    'lib/proto.js': "tls.createSecureContext({ secureProtocol: 'TLSv1_2_method' });\n",
    'package.json': JSON.stringify({ scripts: { start: 'node --tls-cipher-list=ECDHE-RSA-AES128-GCM-SHA256 server.js' } }),
    '.github/workflows/ci.yml': 'env:\n  NODE_OPTIONS: --tls-max-v1.2\n',
    '.env.example': 'NODE_OPTIONS="--max-old-space-size=4096 --tls-cipher-list=AES128"\n',
  });
  try {
    const files = scanTree(dir).map((f) => f.file).sort();
    assert.deepEqual(files, [
      '.env.example',
      '.github/workflows/ci.yml',
      'convex/http.js',
      'infra/Dockerfile',
      'lib/legacy.ts',
      'lib/proto.js',
      'lib/wrapped.ts',
      'package.json',
      'packages/secure-vibe-runtime/src/net.ts',
      'scripts/py.mjs',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('guard ignores excluded paths, comments and unrelated "groups"', () => {
  const pin = "new https.Agent({ ecdhCurve: 'X25519' });\n";
  const dir = plant({
    'node_modules/undici/lib/tls.js': pin,
    'docs/example.js': pin,
    '.claude/skills/pq-migrate/cookbook/bun.mjs': pin,
    [SELF]: pin,
    'lib/notes.ts': "// never set ecdhCurve: it replaces the hybrid default\n",
    'components/nav.tsx': "const sections = { groups: ['Account', 'Billing'] };\n",
    'lib/modern.ts': "new https.Agent({ minVersion: 'TLSv1.2', maxVersion: 'TLSv1.3' });\n",
    'package.json': JSON.stringify({ scripts: { dev: 'NODE_OPTIONS=--max-old-space-size=4096 next dev' } }),
  });
  try {
    assert.deepEqual(scanTree(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
