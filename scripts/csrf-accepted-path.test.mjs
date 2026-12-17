/**
 * What withCsrf does when a request PASSES the check, and that a rejected
 * request never reaches the wrapped handler.
 *
 * csrf-error-paths.test.mjs and csrf-session-binding.test.mjs cover the status
 * codes; these tests pin the rest of the contract: the handler runs exactly once
 * on success, the CSRF cookie is cleared on the way out (with `Secure` when it
 * is a `__Host-` cookie, or browsers ignore the clear), the handler's own
 * cookies survive, and the `session` cookie is an accepted fallback for
 * `temp-session`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Package sources use NodeNext-style `.js` specifiers for their sibling `.ts` files.
registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (
      specifier.startsWith("./") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/secure-vibe-runtime/src/")
    ) {
      return nextResolve(specifier.replace(/\.js$/, ".ts"), context);
    }
    return nextResolve(specifier, context);
  },
});

process.env.CSRF_SECRET = "test-only-csrf-secret-0123456789abcdef"; // pragma: allowlist secret
delete process.env.NEXT_PUBLIC_CONVEX_URL; // no security-log network calls

const { NextRequest, NextResponse } = await import("next/server.js");
const { withCsrf } = await import("../packages/secure-vibe-runtime/src/withCsrf.ts");
const { generateCsrfToken } = await import("../packages/secure-vibe-runtime/src/csrf.ts");

/** A wrapped handler that records each call and sets a cookie of its own. */
function spyHandler() {
  const calls = [];
  const wrapped = withCsrf(async (request) => {
    calls.push(request);
    const res = NextResponse.json({ ok: true });
    res.cookies.set("app-pref", "dark", { path: "/" });
    return res;
  });
  return { calls, wrapped };
}

const send = (wrapped, { url = "http://localhost/api/test", token, cookie }) =>
  wrapped(
    new NextRequest(url, {
      method: "POST",
      headers: { ...(token ? { "x-csrf-token": token } : {}), cookie },
    })
  );

const quiet = (t) => t.mock.method(console, "error", () => {});

function withNodeEnv(t, value) {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = value;
  t.after(() => {
    if (before === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = before;
  });
}

test("an accepted request runs the handler once and clears the CSRF cookie", async (t) => {
  withNodeEnv(t, "development");
  const { calls, wrapped } = spyHandler();
  const token = await generateCsrfToken("s1");
  const res = await send(wrapped, { token, cookie: `temp-session=s1; XSRF-TOKEN=${token}` });

  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.length, 1);

  const cleared = res.cookies.get("XSRF-TOKEN");
  assert.equal(cleared?.value, "");
  assert.equal(cleared.maxAge, 0);
  assert.equal(cleared.path, "/");
  assert.notEqual(cleared.secure, true); // plain cookie over http in development
  // The handler's own cookie is kept alongside the clear.
  assert.equal(res.cookies.get("app-pref")?.value, "dark");
});

test("in production the __Host- cookie is cleared with Secure, so the browser accepts the clear", async (t) => {
  withNodeEnv(t, "production");
  const { calls, wrapped } = spyHandler();
  const token = await generateCsrfToken("s1");
  const res = await send(wrapped, {
    url: "https://app.example/api/test",
    token,
    cookie: `temp-session=s1; __Host-XSRF-TOKEN=${token}`,
  });

  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  const cleared = res.cookies.get("__Host-XSRF-TOKEN");
  assert.equal(cleared?.value, "");
  assert.equal(cleared.maxAge, 0);
  assert.equal(cleared.path, "/");
  assert.equal(cleared.secure, true);
  assert.equal(cleared.domain, undefined); // __Host- cookies must not carry a Domain
  assert.equal(res.cookies.get("XSRF-TOKEN"), undefined);
});

test("a rejected request never reaches the handler and clears nothing", async (t) => {
  withNodeEnv(t, "development");
  quiet(t);
  const { calls, wrapped } = spyHandler();
  const token = await generateCsrfToken("s1");
  const other = await generateCsrfToken("s1");

  const rejected = [
    { cookie: `temp-session=s1; XSRF-TOKEN=${token}` }, // no header
    { token, cookie: "temp-session=s1" }, // no cookie
    { token, cookie: `temp-session=s1; XSRF-TOKEN=${other}` }, // header and cookie differ
    { token, cookie: `XSRF-TOKEN=${token}` }, // no session cookie
    { token, cookie: `temp-session=s2; XSRF-TOKEN=${token}` }, // another session
  ];
  for (const request of rejected) {
    const res = await send(wrapped, request);
    assert.equal(res.status, 403, JSON.stringify(request));
    assert.equal(res.cookies.get("XSRF-TOKEN"), undefined, JSON.stringify(request));
  }
  assert.equal(calls.length, 0);
});

test("the `session` cookie is accepted when there is no temp-session cookie", async (t) => {
  withNodeEnv(t, "development");
  const { calls, wrapped } = spyHandler();
  const token = await generateCsrfToken("long-lived");
  const res = await send(wrapped, { token, cookie: `session=long-lived; XSRF-TOKEN=${token}` });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
});

test("temp-session takes precedence over session, matching the route that issues the token", async (t) => {
  withNodeEnv(t, "development");
  quiet(t);
  const { calls, wrapped } = spyHandler();
  const forSession = await generateCsrfToken("long-lived");
  const forTemp = await generateCsrfToken("temp");
  const both = (token) => ({ token, cookie: `temp-session=temp; session=long-lived; XSRF-TOKEN=${token}` });

  assert.equal((await send(wrapped, both(forTemp))).status, 200);
  assert.equal((await send(wrapped, both(forSession))).status, 403);
  assert.equal(calls.length, 1);
});
