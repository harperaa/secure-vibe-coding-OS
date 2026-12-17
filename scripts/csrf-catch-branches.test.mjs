import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import CryptoJS from 'crypto-js';

// Two loaders, as in csrf-error-paths and csrf-session-binding:
// - package sources: NodeNext `.js` specifiers map back to the `.ts` files;
// - app/api/csrf/route.ts: the `@/` alias, next/server and the package's
//   extensionless dist imports (issue #57).
const shim = new URL('../lib/csrf.ts', import.meta.url).href;
registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier.startsWith('./') && specifier.endsWith('.js') && context.parentURL?.includes('/secure-vibe-runtime/src/')) {
      return nextResolve(specifier.replace(/\.js$/, '.ts'), context);
    }
    if (specifier === 'next/server') return nextResolve('next/server.js', context);
    if (specifier === '@/lib/csrf') return nextResolve(shim, context);
    if (/^\.\/[\w/]+$/.test(specifier) && context.parentURL?.includes('/secure-vibe-runtime/dist/')) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const SECRET = 'test-only-csrf-secret-0123456789abcdef'; // pragma: allowlist secret
process.env.CSRF_SECRET = SECRET;
delete process.env.NEXT_PUBLIC_CONVEX_URL; // no security-log network calls

const { NextRequest, NextResponse } = await import('next/server.js');
const { generateCsrfToken, validateCsrfToken, generateUUID } = await import('../packages/secure-vibe-runtime/src/csrf.ts');
const { withCsrf } = await import('../packages/secure-vibe-runtime/src/withCsrf.ts');
const { GET: issueToken } = await import('../app/api/csrf/route.ts');

const errors = (t) => t.mock.method(console, 'error', () => {});
const logged = (spy) => spy.mock.calls.map((c) => c.arguments.map(String).join(' '));

test('a failure while generating is rethrown as a generic error', async (t) => {
  const spy = errors(t);
  t.mock.method(CryptoJS.lib.WordArray, 'random', () => {
    throw new Error('entropy source unavailable');
  });
  await assert.rejects(generateCsrfToken('s1'), { message: 'Failed to generate CSRF token' });
  assert.deepEqual(logged(spy), ['CSRF token generation error: entropy source unavailable']);
});

test('an exception during validation returns false instead of throwing', async (t) => {
  const token = await generateCsrfToken('s1');
  assert.equal(validateCsrfToken(token, token, 's1'), true);
  const spy = errors(t);
  t.mock.method(CryptoJS, 'HmacSHA256', () => {
    throw new Error('hmac exploded');
  });
  assert.equal(validateCsrfToken(token, token, 's1'), false);
  assert.deepEqual(logged(spy), ['CSRF validation error: hmac exploded']);
});

test('generateUUID returns distinct v4 UUIDs', () => {
  const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const ids = Array.from({ length: 20 }, generateUUID);
  for (const id of ids) assert.match(id, v4);
  assert.equal(new Set(ids).size, ids.length);
});

test('GET /api/csrf returns 500 without details when the token cannot be generated', async (t) => {
  const spy = errors(t);
  const before = process.env.CSRF_SECRET;
  delete process.env.CSRF_SECRET;
  t.after(() => (process.env.CSRF_SECRET = before));

  const res = await issueToken(new NextRequest('http://localhost/api/csrf'));
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'Failed to generate security token' });
  assert.equal(res.headers.get('set-cookie'), null);
  // The cause is logged on the server only.
  assert.equal(spy.mock.calls.length, 1);
  assert.match(logged(spy)[0], /^CSRF generation error: CSRF_SECRET is not set/);
});

// withCsrf's docs call tokens "single-use", but nothing on the server records a
// used token: it only clears the cookie in the response. A client (or attacker)
// that replays the same header + cookie pair within the cookie's lifetime is
// accepted again. Nothing may rely on server-side single use.
test('replaying the same header + cookie pair is accepted; single use is only the cookie being cleared', async () => {
  const handler = withCsrf(async () => NextResponse.json({ ok: true }));
  const token = await generateCsrfToken('s1');
  const send = () =>
    handler(
      new NextRequest('http://localhost/api/test', {
        method: 'POST',
        headers: { 'x-csrf-token': token, cookie: `temp-session=s1; XSRF-TOKEN=${token}; __Host-XSRF-TOKEN=${token}` },
      })
    );

  const first = await send();
  assert.equal(first.status, 200);
  assert.match(first.headers.get('set-cookie') ?? '', /XSRF-TOKEN=;.*Max-Age=0/i);

  const replay = await send();
  assert.equal(replay.status, 200);
});
