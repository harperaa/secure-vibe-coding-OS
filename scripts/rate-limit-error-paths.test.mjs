import { test } from "node:test";
import assert from "node:assert/strict";
import { RateLimiterMemory } from "rate-limiter-flexible";

process.env.NEXT_PUBLIC_CONVEX_URL = "https://example.convex.cloud";
delete process.env.SECURITY_LOG_KEY;
delete process.env.VERCEL;

// Package sources import `next/server.js`, which plain Node can resolve.
const { NextRequest, NextResponse } = await import("next/server.js");
const { withRateLimit } = await import("../packages/secure-vibe-runtime/src/withRateLimit.ts");

// Each test uses its own IP so the module-level buckets do not leak between tests.
const request = (ip, path = "/api/test") =>
  new NextRequest(`http://localhost${path}`, { headers: ip ? { "x-real-ip": ip } : {} });

function counted() {
  const handler = async () => {
    handler.calls++;
    return NextResponse.json({ ok: true });
  };
  handler.calls = 0;
  return handler;
}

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

const quiet = (t) => ({
  warn: t.mock.method(console, "warn", () => {}),
  error: t.mock.method(console, "error", () => {}),
});
const logged = (spy) => spy.mock.calls.map((c) => c.arguments.map(String).join(" "));

async function exhaust(wrapped, ip, points, path) {
  for (let i = 0; i < points; i++) assert.equal((await wrapped(request(ip, path))).status, 200);
}

test("a request with no trusted client IP is refused with 429 and never reaches the handler", async (t) => {
  const { warn } = quiet(t);
  const handler = counted();
  const res = await withRateLimit(handler)(request(null));
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: "Too many requests, please try again later" });
  assert.equal(handler.calls, 0);
  assert.ok(logged(warn).some((l) => l.includes("could not resolve a trusted client IP")));
});

test("without SECURITY_LOG_KEY an over-limit request is not sent to Convex and the missing key is named", async (t) => {
  setLogKey(t, undefined);
  const { error } = quiet(t);
  const calls = interceptConvex(t);
  const wrapped = withRateLimit(counted());
  await exhaust(wrapped, "192.0.2.21", 5);
  assert.equal((await wrapped(request("192.0.2.21"))).status, 429);
  assert.equal(calls.length, 0);
  assert.ok(logged(error).some((l) => l.includes("SECURITY_LOG_KEY is not set")), logged(error).join("\n"));
});

test("with the Convex URL and key set, an over-limit request is logged once as a medium rate-limit event", async (t) => {
  setLogKey(t, "test-key");
  const { warn } = quiet(t);
  const calls = interceptConvex(t);
  const handler = counted();
  const wrapped = withRateLimit(handler);
  await exhaust(wrapped, "192.0.2.22", 5, "/api/orders");
  const res = await wrapped(request("192.0.2.22", "/api/orders"));
  assert.equal(res.status, 429);
  assert.equal(handler.calls, 5, "the over-limit request never reaches the handler");
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/example\.convex\.cloud\/api\/mutation/);
  const { path, args } = calls[0].body;
  assert.equal(path, "security:logSecurityViolation");
  assert.deepEqual(args[0], {
    key: "test-key",
    eventType: "rate_limit_exceeded",
    severity: "medium",
    metadata: {
      endpoint: "/api/orders",
      ipAddress: "192.0.2.22",
      errorMessage: "Rate limit exceeded: 5 requests per minute",
    },
  });
  assert.ok(logged(warn).some((l) => l.includes("Rate limit exceeded for IP: 192.0.2.22 on /api/orders")));
});

test("a custom window is described in seconds in the logged message", async (t) => {
  setLogKey(t, "test-key");
  quiet(t);
  const calls = interceptConvex(t);
  const wrapped = withRateLimit(counted(), { points: 2, duration: 30 });
  await exhaust(wrapped, "192.0.2.23", 2);
  assert.equal((await wrapped(request("192.0.2.23"))).status, 429);
  assert.equal(calls[0].body.args[0].metadata.errorMessage, "Rate limit exceeded: 2 requests per 30 seconds");
});

test("a rejected log mutation is swallowed and the 429 still returns", async (t) => {
  setLogKey(t, "test-key");
  const { error } = quiet(t);
  const calls = interceptConvex(t, { fail: true });
  const wrapped = withRateLimit(counted());
  await exhaust(wrapped, "192.0.2.24", 5);
  assert.equal((await wrapped(request("192.0.2.24"))).status, 429);
  assert.equal(calls.length, 1);
  assert.ok(logged(error).some((l) => l.includes("Failed to log rate limit violation")), logged(error).join("\n"));
});

// The module's documented behaviour for anything that is not a RateLimiterRes
// is "Re-throw any other errors": the request is not served (fail closed), and
// Next turns the rejection into a 500.
test("a limiter that throws fails closed: the error propagates and the handler is not called", async (t) => {
  const { error } = quiet(t);
  const broken = new Error("limiter store unavailable");
  t.mock.method(RateLimiterMemory.prototype, "consume", async () => {
    throw broken;
  });
  const handler = counted();
  await assert.rejects(withRateLimit(handler)(request("192.0.2.25")), broken);
  assert.equal(handler.calls, 0);
  assert.ok(logged(error).some((l) => l.includes("Rate limiting error: limiter store unavailable")));
});

test("a limiter that throws a non-Error value is rethrown as is and logged as 'Unknown error'", async (t) => {
  const { error } = quiet(t);
  t.mock.method(RateLimiterMemory.prototype, "consume", async () => {
    throw "boom";
  });
  await assert.rejects(withRateLimit(counted())(request("192.0.2.26")), (err) => err === "boom");
  assert.ok(logged(error).some((l) => l.includes("Rate limiting error: Unknown error")));
});

test("an error thrown by the wrapped handler is rethrown, not turned into a 429", async (t) => {
  quiet(t);
  const calls = interceptConvex(t);
  const failure = new Error("handler failed");
  const wrapped = withRateLimit(async () => {
    throw failure;
  });
  await assert.rejects(wrapped(request("192.0.2.27")), failure);
  assert.equal(calls.length, 0, "not logged as a rate-limit violation");
});
