import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTargets, check, classify, clientMeasurement, opensslOffersHybrid, parseArgs, formatReport, publicEnv, VENDOR_TARGETS } from './pq-check.mjs';

// Fake handshake results, shaped like the 2026-12-15 measurements.
const MEASURED = {
  'example.vercel.app': { group: 'X25519MLKEM768' },
  'old-proxy.example.com': { group: 'X25519' },
  'api.stripe.com': { group: 'X25519' },
  'github.com': { group: 'X25519' },
  'unreachable.example.com': { error: 'ENOTFOUND' },
};
const fakeProbe = async (host) => MEASURED[host] ?? { group: 'X25519MLKEM768' };

test('OpenSSL 3.5+ offers the hybrid, 3.0 does not', () => {
  assert.equal(opensslOffersHybrid('3.5.5'), true);
  assert.equal(opensslOffersHybrid('3.5.9'), true);
  assert.equal(opensslOffersHybrid('4.0.1'), true);
  assert.equal(opensslOffersHybrid('3.0.16'), false);
});

test('targets come from --site and the public env values, hosts only', () => {
  const t = buildTargets(
    { sites: ['https://example.vercel.app/dashboard'] },
    { NEXT_PUBLIC_CLERK_FRONTEND_API_URL: 'https://x.clerk.accounts.dev', NEXT_PUBLIC_CONVEX_URL: 'https://happy-cat-1.convex.cloud' }
  );
  assert.deepEqual(t.slice(0, 3).map((x) => x.host), ['example.vercel.app', 'x.clerk.accounts.dev', 'happy-cat-1.convex.cloud']);
  assert.equal(t.length, 3 + VENDOR_TARGETS.length);
});

test('all hybrid: exit clean', async () => {
  const { failed, measurements } = await check(buildTargets({ sites: ['example.vercel.app'] }, {}), { probe: fakeProbe, openssl: '3.5.5' });
  assert.equal(failed.length, 0);
  assert.equal(measurements.find((m) => m.host === 'example.vercel.app').status, 'pq-hybrid');
});

test('classical vendor links are reported, never fail', async () => {
  const { failed, measurements } = await check(buildTargets({}, {}), { probe: fakeProbe, openssl: '3.5.5' });
  assert.equal(failed.length, 0);
  const stripe = measurements.find((m) => m.host === 'api.stripe.com');
  assert.equal(stripe.status, 'classical-vendor-blocked');
  assert.equal(stripe.action, 'https://stripe.com/blog/pqc');
});

test('our site classical fails the check', async () => {
  const { failed } = await check(buildTargets({ sites: ['old-proxy.example.com'] }, {}), { probe: fakeProbe, openssl: '3.5.5' });
  assert.deepEqual(failed.map((m) => m.host), ['old-proxy.example.com']);
});

test('an old Node runtime (OpenSSL 3.0) fails as ours', async () => {
  const { failed } = await check([], { probe: fakeProbe, openssl: '3.0.16', node: 'v24.4.1' });
  assert.equal(failed[0].id, 'server-node-client');
  assert.match(failed[0].action, /24\.5\.0/);
});

test('handshake errors are unknown, not a failure', () => {
  const m = classify({ id: 's', component: 'browser -> site TLS', host: 'unreachable.example.com', controller: 'us' }, { error: 'ENOTFOUND' });
  assert.equal(m.status, 'unknown');
});

test('a hybrid group Node < 24.19 cannot name is unknown, never classical', () => {
  const m = classify({ id: 's', component: 'browser -> site TLS', host: 'example.vercel.app', controller: 'us' }, { group: null, protocol: 'TLSv1.3' });
  assert.equal(m.status, 'unknown');
  assert.match(m.action, /24\.19\.0/);
});

test('client measurement is pq-hybrid on a current runtime', () => {
  assert.equal(clientMeasurement('3.5.9', 'v24.22.1').status, 'pq-hybrid');
});

test('report marks each status', async () => {
  const { measurements } = await check(buildTargets({ sites: ['old-proxy.example.com'] }, {}), { probe: fakeProbe, openssl: '3.5.5' });
  const text = formatReport(measurements);
  assert.match(text, /^FAIL browser -> site TLS \(old-proxy\.example\.com\): X25519/m);
  assert.match(text, /^VEND browser -> Stripe API/m);
});

test('.env.local parsing keeps only the public URL keys', () => {
  const env = publicEnv('CLERK_SECRET_KEY=sk_test_x\nNEXT_PUBLIC_CONVEX_URL="https://a-b-1.convex.cloud"\n# c\nPQ_SITE_URLS=https://s.example\n');
  assert.deepEqual(env, { NEXT_PUBLIC_CONVEX_URL: 'https://a-b-1.convex.cloud', PQ_SITE_URLS: 'https://s.example' });
});

test('PQ_SITE_URLS supplies sites when --site is absent', () => {
  const t = buildTargets({}, { PQ_SITE_URLS: 'https://a.example https://b.example' });
  assert.deepEqual(t.filter((x) => x.controller === 'us').map((x) => x.host), ['a.example', 'b.example']);
});

test('unknown arguments are rejected', () => {
  assert.throws(() => parseArgs(['--sites', 'x']), /unknown argument/);
  assert.deepEqual(parseArgs(['--site', 'a', '--update-status']).sites, ['a']);
});

test('an OpenSSL < 3.5 client reports remote classical results as unknown, never classical', async () => {
  const { failed, measurements } = await check(buildTargets({ sites: ['old-proxy.example.com'] }, {}), { probe: fakeProbe, openssl: '3.0.16', node: 'v24.4.1' });
  assert.deepEqual(failed.map((m) => m.id), ['server-node-client']);
  const siteRow = measurements.find((m) => m.host === 'old-proxy.example.com');
  const stripeRow = measurements.find((m) => m.host === 'api.stripe.com');
  assert.equal(siteRow.status, 'unknown');
  assert.equal(stripeRow.status, 'unknown');
  assert.match(siteRow.action, /cannot offer/);
});

test('Clerk and Convex ids include the host, so dev and prod rows stay separate', () => {
  const dev = buildTargets({ clerk: 'dev.clerk.accounts.dev', convex: 'https://dev-1.convex.cloud' }, {});
  const prod = buildTargets({ clerk: 'clerk.example.com', convex: 'https://prod-2.convex.cloud' }, {});
  const ids = (t) => t.filter((x) => /clerk-fapi|convex/.test(x.id)).map((x) => x.id);
  assert.deepEqual(ids(dev), ['browser-clerk-fapi-dev.clerk.accounts.dev', 'browser-convex-dev-1.convex.cloud']);
  assert.notDeepEqual(ids(dev), ids(prod));
});

test('options that need a value reject a missing one', () => {
  assert.throws(() => parseArgs(['--site']), /--site needs a value/);
  assert.throws(() => parseArgs(['--site', '--json']), /--site needs a value/);
  assert.throws(() => parseArgs(['--clerk']), /--clerk needs a value/);
});
