#!/usr/bin/env node
/**
 * Post-quantum key exchange check.
 *
 * Opens a real TLS handshake from this Node runtime (default settings, no
 * groups override) to the deployed site and to each vendor host the template
 * talks to, and reports the negotiated key-exchange group. X25519MLKEM768 is
 * hybrid post-quantum; anything else is classical.
 *
 * Exit status:
 *   1  a link WE control is classical: our site's TLS, or this Node runtime
 *      cannot offer the hybrid (OpenSSL below 3.5).
 *   0  otherwise. Classical vendor links (e.g. api.stripe.com) are reported
 *      with the vendor's status link but never fail the check.
 *
 * Usage:
 *   node scripts/pq-check.mjs --site https://your-app.vercel.app [--site <custom domain>]
 *        [--clerk <frontend api host>] [--convex <deployment url>] [--update-status] [--json]
 * --site defaults to PQ_SITE_URLS (space-separated). --clerk and --convex default
 * to NEXT_PUBLIC_CLERK_FRONTEND_API_URL and NEXT_PUBLIC_CONVEX_URL (public values),
 * from the environment or, failing that, from .env.local. Only those three keys
 * are read from .env.local; nothing else in it is touched. --update-status merges the results
 * into docs/security/pq-status.json (see scripts/pq-status.mjs) and prints
 * the delta. --json prints one document, { measurements, delta } (delta is null
 * without --update-status), and the delta text on stderr. Exit 1 only when a
 * link we control is classical. See docs/security/POST-QUANTUM.md.
 * Tests: node --test scripts/pq-check.test.mjs
 */

import tls from 'node:tls';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const HYBRID = 'X25519MLKEM768';

/** Vendor hosts every site built from the template talks to. */
export const VENDOR_TARGETS = [
  { id: 'server-clerk-api', component: 'server -> Clerk Backend API', host: 'api.clerk.com', controller: 'Clerk', statusUrl: 'https://clerk.com/docs/guides/how-clerk-works/security/post-quantum-cryptography' },
  { id: 'server-doppler', component: 'server/build -> Doppler', host: 'api.doppler.com', controller: 'Doppler', statusUrl: 'https://docs.doppler.com/docs/security-fact-sheet' },
  { id: 'browser-turnstile', component: 'browser -> Cloudflare Turnstile', host: 'challenges.cloudflare.com', controller: 'Cloudflare', statusUrl: 'https://developers.cloudflare.com/ssl/post-quantum-cryptography/' },
  { id: 'browser-stripe-js', component: 'browser -> Stripe.js', host: 'js.stripe.com', controller: 'Stripe', statusUrl: 'https://stripe.com/blog/pqc' },
  { id: 'browser-stripe-api', component: 'browser -> Stripe API (card entry)', host: 'api.stripe.com', controller: 'Stripe', statusUrl: 'https://stripe.com/blog/pqc' },
  { id: 'dev-npm-registry', component: 'build -> npm registry', host: 'registry.npmjs.org', controller: 'npm', statusUrl: 'https://docs.npmjs.com/' },
  { id: 'dev-github-https', component: 'dev/CI -> GitHub HTTPS', host: 'github.com', controller: 'GitHub', statusUrl: 'https://blog.github.com/changelog/2026-09-22-security-improvements-for-ssh/' },
];

const hostOf = (v) => {
  if (!v) return null;
  try {
    return new URL(v.includes('://') ? v : `https://${v}`).hostname;
  } catch {
    return null;
  }
};

/** Build the target list from CLI options and the public env values. */
export function buildTargets({ sites = [], clerk, convex } = {}, env = process.env) {
  const targets = [];
  const siteList = sites.length ? sites : (env.PQ_SITE_URLS ?? '').split(/\s+/).filter(Boolean);
  for (const s of siteList) {
    const host = hostOf(s);
    if (host) targets.push({ id: `browser-site-${host}`, component: 'browser -> site TLS', host, controller: 'us', statusUrl: null });
  }
  const clerkHost = hostOf(clerk ?? env.NEXT_PUBLIC_CLERK_FRONTEND_API_URL);
  // The host is part of the id: dev and prod runs track separate rows instead of overwriting one.
  if (clerkHost) targets.push({ id: `browser-clerk-fapi-${clerkHost}`, component: 'browser -> Clerk Frontend API', host: clerkHost, controller: 'Clerk', statusUrl: VENDOR_TARGETS[0].statusUrl });
  const convexHost = hostOf(convex ?? env.NEXT_PUBLIC_CONVEX_URL);
  if (convexHost) targets.push({ id: `browser-convex-${convexHost}`, component: 'browser/server -> Convex (https, wss)', host: convexHost, controller: 'Convex', statusUrl: 'https://docs.convex.dev/' });
  return [...targets, ...VENDOR_TARGETS];
}

/** The only keys read from .env.local: public URLs, never secrets. */
export const PUBLIC_KEYS = ['NEXT_PUBLIC_CLERK_FRONTEND_API_URL', 'NEXT_PUBLIC_CONVEX_URL', 'PQ_SITE_URLS'];

/** Extract PUBLIC_KEYS from dotenv text; every other line is ignored. */
export function publicEnv(text) {
  const out = {};
  for (const raw of text.split('\n')) {
    const m = raw.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/);
    if (m && PUBLIC_KEYS.includes(m[1])) out[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** One TLS handshake with Node's defaults. Resolves { group } or { error }. */
export function handshake(host, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port: 443, servername: host }, () => {
      const info = socket.getEphemeralKeyInfo() ?? {};
      const protocol = socket.getProtocol();
      socket.destroy(); // the result is read; don't wait for the server's close or the idle timer
      resolve({ group: info.name ?? null, protocol });
    });
    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      resolve({ error: 'timeout' });
    });
    socket.on('error', (e) => resolve({ error: e.code || e.message }));
  });
}

/** OpenSSL 3.5+ offers X25519MLKEM768 in its default key shares. */
export function opensslOffersHybrid(version = process.versions.openssl) {
  const [maj, min] = String(version).split('.').map(Number);
  return maj > 3 || (maj === 3 && min >= 5);
}

/**
 * Turn a handshake result into a tracker measurement. `clientOffersHybrid` is false when this
 * Node's OpenSSL (< 3.5) cannot offer the hybrid: then a classical result says nothing about the
 * remote host and is reported as unknown, never as classical.
 */
export function classify(target, result, clientOffersHybrid = true) {
  const base = { id: target.id, component: target.component, host: target.host, controller: target.controller };
  if (result.error) {
    return { ...base, group: null, status: 'unknown', action: `handshake failed (${result.error}); re-run` };
  }
  if (result.group === HYBRID) return { ...base, group: result.group, status: 'pq-hybrid', action: null };
  if (!clientOffersHybrid) {
    return { ...base, group: result.group ?? null, status: 'unknown', action: `this Node cannot offer ${HYBRID} (OpenSSL < 3.5); re-run on Node >= 24.19.0` };
  }
  if (!result.group) {
    // Node < 24.19.0 cannot name a hybrid group (nodejs/node#64119): no name is not "classical".
    return { ...base, group: null, status: 'unknown', action: 'group not reported by this Node; re-run on Node >= 24.19.0 to confirm' };
  }
  if (target.controller === 'us') {
    return { ...base, group: result.group, status: 'classical-ours', action: 'serve the domain through Vercel (or a hybrid-capable proxy); see docs/security/POST-QUANTUM.md' };
  }
  return { ...base, group: result.group, status: 'classical-vendor-blocked', action: target.statusUrl };
}

/** The client link: can this Node runtime offer the hybrid at all? */
export function clientMeasurement(version = process.versions.openssl, nodeVersion = process.version) {
  const ok = opensslOffersHybrid(version);
  return {
    id: 'server-node-client',
    component: 'server -> any vendor (this Node TLS client)',
    host: null,
    group: ok ? `offers ${HYBRID} (OpenSSL ${version})` : `classical only (OpenSSL ${version})`,
    status: ok ? 'pq-hybrid' : 'classical-ours',
    controller: 'us',
    action: ok ? null : `upgrade Node (now ${nodeVersion}) to >=24.19.0 (offers the hybrid from 24.5.0; names it in results from 24.19.0)`,
  };
}

/** Run every check. Injectable for tests. Returns { measurements, failed }. */
export async function check(targets, { probe = handshake, openssl = process.versions.openssl, node = process.version } = {}) {
  const measurements = [clientMeasurement(openssl, node)];
  const offers = opensslOffersHybrid(openssl);
  for (const t of targets) measurements.push(classify(t, await probe(t.host), offers));
  const failed = measurements.filter((m) => m.status === 'classical-ours');
  return { measurements, failed };
}

export function formatReport(measurements) {
  const mark = { 'pq-hybrid': 'PQ  ', 'classical-ours': 'FAIL', 'classical-vendor-blocked': 'VEND', unknown: '??  ', 'not-applicable': 'n/a ' };
  return measurements
    .map((m) => `${mark[m.status] ?? '    '} ${m.component}${m.host ? ` (${m.host})` : ''}: ${m.group ?? 'no result'}${m.status === 'pq-hybrid' ? '' : m.action ? `  -> ${m.action}` : ''}`)
    .join('\n');
}

export function parseArgs(argv) {
  const opts = { sites: [], updateStatus: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--site') opts.sites.push(value());
    else if (a === '--clerk') opts.clerk = value();
    else if (a === '--convex') opts.convex = value();
    else if (a === '--update-status') opts.updateStatus = true;
    else if (a === '--json') opts.json = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return opts;
}

async function main(argv) {
  const opts = parseArgs(argv);
  const fileEnv = existsSync('.env.local') ? publicEnv(readFileSync('.env.local', 'utf8')) : {};
  const targets = buildTargets(opts, { ...fileEnv, ...process.env });
  const { measurements, failed } = await check(targets);
  let result = null;
  if (opts.updateStatus) {
    const { update } = await import('./pq-status.mjs');
    result = update(measurements);
  }
  if (opts.json) {
    // One JSON document on stdout: the measurements and, with --update-status, the structured delta.
    console.log(JSON.stringify({ measurements, delta: result?.delta ?? null }, null, 2));
    if (result) console.error(result.text);
  } else {
    console.log(`Post-quantum key exchange check (Node ${process.version}, OpenSSL ${process.versions.openssl})`);
    if (!targets.some((t) => t.controller === 'us')) console.log('No --site or PQ_SITE_URLS: checking vendors and this runtime only.');
    console.log(formatReport(measurements));
    if (result) console.log('\n' + result.text);
  }
  if (failed.length) console.error(`\n${failed.length} link(s) we control are classical. See docs/security/POST-QUANTUM.md.`);
  return failed.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (err) => {
      console.error(err.message);
      process.exitCode = 2;
    }
  );
}
