import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHmac } from "node:crypto";

// Loading package .ts sources under Node: relative imports use NodeNext-style
// `.js` specifiers that must map back to `.ts` files on disk.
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

const SECRET = "test-only-csrf-secret-0123456789abcdef"; // pragma: allowlist secret
process.env.CSRF_SECRET = SECRET;
process.env.NEXT_PUBLIC_CONVEX_URL = "https://example.convex.cloud";
delete process.env.SECURITY_LOG_KEY;

const { NextRequest, NextResponse } = await import("next/server.js");
const { withCsrf } = await import("../packages/secure-vibe-runtime/src/withCsrf.ts");
const { generateCsrfToken, validateCsrfToken } = await import("../packages/secure-vibe-runtime/src/csrf.ts");

const ok = withCsrf(async () => NextResponse.json({ ok: true }));
const settle = () => new Promise((r) => setTimeout(r, 50)); // violation logging is fire-and-forget

/** Records the Convex mutations sent through fetch; `fail` makes each one reject. */
function interceptConvex(t, { fail = false } = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    if (fail) throw new Error("network down");
    return new Response(JSON.stringify({ status: "success", value: "id" }), {
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

function setLogKey(t, value) {
  const before = process.env.SECURITY_LOG_KEY;
  if (value === undefined) delete process.env.SECURITY_LOG_KEY;
  else process.env.SECURITY_LOG_KEY = value;
  t.after(() => {
    if (before === undefined) delete process.env.SECURITY_LOG_KEY;
    else process.env.SECURITY_LOG_KEY = before;
  });
}

const errors = (t) => t.mock.method(console, "error", () => {});
const logged = (spy) => spy.mock.calls.map((c) => c.arguments.map(String).join(" "));

// The CSRF cookie is sent under both names, so the tests do not depend on
// whether NODE_ENV selects the `__Host-` prefix.
const csrfCookie = (token) => `XSRF-TOKEN=${token}; __Host-XSRF-TOKEN=${token}`;

const post = (headers = {}, cookie = "") =>
  ok(new NextRequest("http://localhost/api/test", { method: "POST", headers: { ...headers, cookie } }));

test("a missing header gives 403 and logs 'Missing CSRF token in header'", async (t) => {
  setLogKey(t, "test-key");
  errors(t);
  const calls = interceptConvex(t);
  const token = await generateCsrfToken("s1");
  const res = await post({}, `temp-session=s1; ${csrfCookie(token)}`);
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Invalid CSRF token" });
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.args[0].metadata.errorMessage, "Missing CSRF token in header");
});

test("a missing cookie gives 403 and logs 'Missing CSRF cookie'", async (t) => {
  setLogKey(t, "test-key");
  errors(t);
  const calls = interceptConvex(t);
  const token = await generateCsrfToken("s1");
  const res = await post({ "x-csrf-token": token }, "temp-session=s1");
  assert.equal(res.status, 403);
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.args[0].metadata.errorMessage, "Missing CSRF cookie");
});

test("without SECURITY_LOG_KEY the violation is not sent and the missing key is named", async (t) => {
  setLogKey(t, undefined);
  const spy = errors(t);
  const calls = interceptConvex(t);
  assert.equal((await post()).status, 403);
  await settle();
  assert.equal(calls.length, 0);
  assert.ok(logged(spy).some((line) => line.includes("SECURITY_LOG_KEY is not set")), logged(spy).join("\n"));
});

test("with the Convex URL and key set, the violation is sent once as a critical CSRF event", async (t) => {
  setLogKey(t, "test-key");
  errors(t);
  const calls = interceptConvex(t);
  const res = await ok(
    new NextRequest("http://localhost/api/orders", {
      method: "POST",
      headers: { "x-csrf-token": "forged", cookie: `temp-session=s1; ${csrfCookie("forged")}`, origin: "https://evil.example" },
    })
  );
  assert.equal(res.status, 403);
  await settle();
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/example\.convex\.cloud\/api\/mutation/);
  const { path, args } = calls[0].body;
  assert.equal(path, "security:logSecurityViolation");
  assert.equal(args[0].key, "test-key");
  assert.equal(args[0].eventType, "csrf_validation_failed");
  assert.equal(args[0].severity, "critical");
  assert.equal(args[0].metadata.endpoint, "/api/orders");
  assert.equal(args[0].metadata.origin, "https://evil.example");
  assert.equal(args[0].metadata.errorMessage, "CSRF token mismatch or not valid for this session");
});

test("a rejected log mutation is swallowed and the 403 still returns", async (t) => {
  setLogKey(t, "test-key");
  const spy = errors(t);
  const calls = interceptConvex(t, { fail: true });
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  t.after(() => process.off("unhandledRejection", onUnhandled));

  assert.equal((await post()).status, 403);
  await settle();
  assert.equal(calls.length, 1);
  assert.deepEqual(unhandled, []);
  assert.ok(logged(spy).some((line) => line.includes("Failed to log CSRF violation")), logged(spy).join("\n"));
});

test("a handler that throws gives 500 'Server error' without leaking the message", async (t) => {
  errors(t);
  const handler = withCsrf(async () => {
    throw new Error("db password is hunter2");
  });
  const token = await generateCsrfToken("s1");
  const res = await handler(
    new NextRequest("http://localhost/api/test", {
      method: "POST",
      headers: { "x-csrf-token": token, cookie: `temp-session=s1; ${csrfCookie(token)}` },
    })
  );
  assert.equal(res.status, 500);
  const body = await res.text();
  assert.deepEqual(JSON.parse(body), { error: "Server error" });
  assert.doesNotMatch(body, /hunter2/);
});

// Tokens built by hand with a correct MAC, so each case below fails only on the
// shape check it is about, not on the signature.
const mac = (random, sessionId) => createHmac("sha256", SECRET).update(random + sessionId).digest("hex");
const craft = (random, sessionId) => `${random}.${mac(random, sessionId)}`;
const valid = (token, sessionId) => validateCsrfToken(token, token, sessionId);

test("validateCsrfToken accepts a well-formed token signed for the session (control)", () => {
  assert.equal(valid(craft("a".repeat(64), "s1"), "s1"), true);
});

test("validateCsrfToken rejects a token with an extra '.' segment", async () => {
  const token = await generateCsrfToken("s1");
  assert.equal(valid(token, "s1"), true);
  assert.equal(valid(`${token}.extra`, "s1"), false);
  assert.equal(valid(`${token}.`, "s1"), false);
});

test("validateCsrfToken rejects a non-hex, uppercase or short random part", () => {
  assert.equal(valid(craft("g".repeat(64), "s1"), "s1"), false);
  assert.equal(valid(craft("A".repeat(64), "s1"), "s1"), false);
  assert.equal(valid(craft("a".repeat(62), "s1"), "s1"), false);
  assert.equal(valid(craft("a".repeat(66), "s1"), "s1"), false);
});

test("validateCsrfToken rejects a missing MAC or an empty session id", () => {
  assert.equal(valid("a".repeat(64), "s1"), false);
  assert.equal(valid(`${"a".repeat(64)}.`, "s1"), false);
  assert.equal(valid(craft("a".repeat(64), ""), ""), false);
});

test("generateCsrfToken and validateCsrfToken throw when CSRF_SECRET is shorter than 32 characters", async (t) => {
  t.after(() => (process.env.CSRF_SECRET = SECRET));
  const token = await generateCsrfToken("s1");
  for (const weak of ["x".repeat(31), ""]) {
    process.env.CSRF_SECRET = weak;
    await assert.rejects(generateCsrfToken("s1"), /CSRF_SECRET is not set/);
    assert.throws(() => validateCsrfToken(token, token, "s1"), /CSRF_SECRET is not set/);
  }
  delete process.env.CSRF_SECRET;
  await assert.rejects(generateCsrfToken("s1"), /CSRF_SECRET is not set/);
  // Exactly 32 characters is enough.
  process.env.CSRF_SECRET = "x".repeat(32);
  assert.match(await generateCsrfToken("s1"), /^[0-9a-f]{64}\.[0-9a-f]{64}$/);
});
