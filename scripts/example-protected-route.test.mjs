/**
 * app/api/example-protected/route.ts is the reference route users copy when
 * they build their own API: rate limit -> CSRF -> Zod validation/sanitising ->
 * secure error handler. Each layer has its own tests; these check the layers as
 * the route wires them, in that order, through the same lib/ shims the app uses.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Plain Node needs the `@/` tsconfig alias, the `next/server` remap, and (until
// the app installs a runtime release with Node-resolvable ESM, issue #57) the
// extensionless imports inside secure-vibe-runtime/dist.
const root = new URL("../", import.meta.url);
registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    if (/^\.\/[\w/]+$/.test(specifier) && context.parentURL?.includes("/secure-vibe-runtime/dist/")) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

process.env.CSRF_SECRET = "test-only-csrf-secret-0123456789abcdef"; // pragma: allowlist secret
delete process.env.NEXT_PUBLIC_CONVEX_URL; // no security-log network calls
delete process.env.VERCEL;

const { NextRequest } = await import("next/server.js");
const { generateCsrfToken } = await import("../lib/csrf.ts");
const route = await import("../app/api/example-protected/route.ts");

const SESSION = "session-under-test";
const token = await generateCsrfToken(SESSION);

/**
 * POSTs to the route. Every test uses its own client IP, so the module-level
 * rate-limit buckets never leak between tests.
 */
function post(ip, { body = { title: "Hello", content: "World" }, csrf = token, raw } = {}) {
  return route.POST(
    new NextRequest("http://localhost/api/example-protected", {
      method: "POST",
      headers: {
        "x-real-ip": ip,
        "content-type": "application/json",
        ...(csrf ? { "x-csrf-token": csrf } : {}),
        cookie: `temp-session=${SESSION}; XSRF-TOKEN=${token}; __Host-XSRF-TOKEN=${token}`,
      },
      body: raw ?? JSON.stringify(body),
    })
  );
}

const quiet = (t) => t.mock.method(console, "error", () => {});

test("the route runs on Node and only exports POST", () => {
  assert.equal(route.runtime, "nodejs");
  assert.equal(typeof route.POST, "function");
  assert.equal(route.GET, undefined);
});

test("a valid request returns the sanitised data", async () => {
  const res = await post("198.51.100.1", {
    body: { title: '  <b>Launch</b> "day" ', content: "Tom & <i>Jerry</i>", tags: [" news ", "<x>"] },
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.deepEqual(json.data, { title: "bLaunch/b day", content: "Tom  iJerry/i", tags: ["news", "x"] });
});

test("without a CSRF header the request is refused before the body is validated", async (t) => {
  quiet(t);
  // An invalid body would give 400 if validation ran first.
  const res = await post("198.51.100.2", { csrf: null, body: { title: "" } });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "Invalid CSRF token" });
});

test("invalid input gives 400 with per-field errors", async () => {
  const res = await post("198.51.100.3", {
    body: { title: "", content: "x".repeat(5001), tags: ["a", "b", "c", "d", "e", "f"] },
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.equal(json.error, "Validation failed");
  assert.deepEqual(Object.keys(json.fieldErrors).sort(), ["content", "tags", "title"]);
});

test("a body that is not JSON gives a generic 500 that does not leak the parser error", async (t) => {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  t.after(() => {
    if (before === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = before;
  });
  quiet(t);
  const res = await post("198.51.100.4", { raw: "{not json" });
  assert.equal(res.status, 500);
  const json = await res.json();
  assert.equal(json.error, "Internal server error");
  assert.doesNotMatch(JSON.stringify(json), /JSON|position|stack/i);
});

test("the rate limit applies before CSRF: the 6th request in a minute is refused even with a bad token", async (t) => {
  quiet(t);
  const ip = "198.51.100.5";
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await post(ip, { csrf: "forged" })).status);
  statuses.push((await post(ip)).status);
  assert.deepEqual(statuses, [403, 403, 403, 403, 403, 429]);
});
