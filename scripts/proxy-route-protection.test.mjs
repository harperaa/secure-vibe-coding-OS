import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// proxy.ts imports the Clerk SDK dynamically, after ensureSecretsLoaded(). The
// hooks below swap both for fakes that record what happens, so the test runs
// without Clerk keys or a Doppler fetch. Clerk's real createRouteMatcher is kept:
// whether a path counts as protected is decided by the same code as in the app.
const routeMatcher = new URL("../node_modules/@clerk/nextjs/dist/esm/server/routeMatcher.js", import.meta.url).href;

const fakeClerk = `
import { createRouteMatcher } from ${JSON.stringify(routeMatcher)};
const state = globalThis.__proxyTest;
state.events.push("clerk:loaded");
export { createRouteMatcher };
export function clerkMiddleware(callback) {
  state.factoryCalls++;
  return async (req) =>
    callback(
      {
        protect: async () => {
          state.protected.push(req.nextUrl.pathname);
          if (state.protectError) throw state.protectError;
        },
      },
      req
    );
}`;

const fakeSecrets = `
export async function ensureSecretsLoaded() {
  const state = globalThis.__proxyTest;
  state.secretsCalls++;
  state.events.push("secrets:start");
  await new Promise((resolve) => setTimeout(resolve, 10));
  state.events.push("secrets:done");
}`;

const dataUrl = (source) => `data:text/javascript,${encodeURIComponent(source)}`;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier === "@clerk/nextjs/server") return { url: dataUrl(fakeClerk), shortCircuit: true };
    if (specifier === "./lib/secrets" && context.parentURL?.endsWith("/proxy.ts")) {
      return { url: dataUrl(fakeSecrets), shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const state = { events: [], protected: [], factoryCalls: 0, secretsCalls: 0, protectError: null };
globalThis.__proxyTest = state;

// Next's matcher compiler pulls in server modules that expect the global
// AsyncLocalStorage a Next server installs at startup.
await import("next/dist/server/node-environment-baseline.js");
const { NextRequest } = await import("next/server.js");
const { default: proxy, config } = await import("../proxy.ts");
const { getMiddlewareMatchers } = await import("next/dist/build/analysis/get-page-static-info.js");

const ENV_KEYS = ["NODE_ENV", "NEXT_PUBLIC_CLERK_FRONTEND_API_URL", "NEXT_PUBLIC_CONVEX_URL"];

/** Runs `fn` with the given env values (undefined = unset), then restores the env. */
async function withEnv(values, fn) {
  const before = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) {
    if (values[k] === undefined) delete process.env[k];
    else process.env[k] = values[k];
  }
  try {
    return await fn();
  } finally {
    for (const k of ENV_KEYS) {
      if (before[k] === undefined) delete process.env[k];
      else process.env[k] = before[k];
    }
  }
}

const get = (path) => proxy(new NextRequest(`https://app.example${path}`), {});

/** Content-Security-Policy as { directive: [sources] }. */
function csp(response) {
  const header = response.headers.get("content-security-policy");
  assert.ok(header, "a Content-Security-Policy header is set");
  return Object.fromEntries(
    header
      .split(";")
      .map((d) => d.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name, sources])
  );
}

// Runs first, so it sees the cold start.
test("ensureSecretsLoaded() resolves before the Clerk SDK is imported, and both run once", async () => {
  await get("/");
  assert.deepEqual(state.events, ["secrets:start", "secrets:done", "clerk:loaded"]);
  await get("/blog");
  await get("/dashboard");
  assert.equal(state.secretsCalls, 1, "secrets are loaded once per instance");
  assert.equal(state.factoryCalls, 1, "the Clerk handler is built once and cached");
  assert.deepEqual(state.events, ["secrets:start", "secrets:done", "clerk:loaded"]);
});

test("/dashboard and its subpaths call auth.protect(); public pages do not", async () => {
  for (const path of ["/dashboard", "/dashboard/x", "/dashboard/settings/profile"]) {
    state.protected.length = 0;
    await get(path);
    assert.deepEqual(state.protected, [path], path);
  }
  for (const path of ["/", "/blog", "/blog/dashboard", "/pricing", "/api/csrf"]) {
    state.protected.length = 0;
    await get(path);
    assert.deepEqual(state.protected, [], path);
  }
});

test("when auth.protect() refuses the request, no response is produced", async (t) => {
  const refused = new Error("NEXT_REDIRECT sign-in");
  state.protectError = refused;
  t.after(() => (state.protectError = null));
  await assert.rejects(get("/dashboard"), refused);
  // Public pages are unaffected by the refusal.
  assert.equal((await get("/")).status, 200);
});

test("every response gets nosniff, DENY and a CSP", async () => {
  for (const path of ["/", "/blog", "/dashboard", "/api/test"]) {
    const res = await get(path);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(res.headers.get("x-frame-options"), "DENY", path);
    const policy = csp(res);
    assert.deepEqual(policy["default-src"], ["'self'"], path);
  }
});

test("the CSP allows the Clerk origin and the Convex https and wss origins from env", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_CLERK_FRONTEND_API_URL: "https://clerk.app.example/some/path",
      NEXT_PUBLIC_CONVEX_URL: "https://happy-cat-123.convex.cloud",
    },
    async () => {
      const policy = csp(await get("/"));
      for (const directive of ["script-src", "connect-src", "frame-src"]) {
        assert.ok(policy[directive].includes("https://clerk.app.example"), directive);
        assert.ok(!policy[directive].some((s) => s.includes("/some/path")), `${directive} uses the origin only`);
      }
      assert.ok(policy["connect-src"].includes("https://happy-cat-123.convex.cloud"));
      assert.ok(policy["connect-src"].includes("wss://happy-cat-123.convex.cloud"));
    }
  );
});

test("with the Clerk and Convex variables unset the CSP has no empty-host sources", async () => {
  await withEnv({ NEXT_PUBLIC_CLERK_FRONTEND_API_URL: undefined, NEXT_PUBLIC_CONVEX_URL: undefined }, async () => {
    const policy = csp(await get("/"));
    for (const [directive, sources] of Object.entries(policy)) {
      for (const source of sources) {
        assert.ok(!/undefined|null/.test(source), `${directive}: ${source}`);
        if (source.includes("://")) {
          assert.match(source, /^[a-z]+:\/\/[^/\s]+/, `${directive}: ${source} has a host`);
        }
      }
    }
    assert.ok(!policy["connect-src"].some((s) => s.startsWith("wss:")), "no bare wss source");
  });
});

test("the production CSP has no 'unsafe-eval' and locks down base-uri, object-src, form-action and frame-ancestors", async () => {
  await withEnv({ NODE_ENV: "production" }, async () => {
    const policy = csp(await get("/"));
    for (const [directive, sources] of Object.entries(policy)) {
      assert.ok(!sources.includes("'unsafe-eval'"), `${directive} has no 'unsafe-eval'`);
    }
    assert.deepEqual(policy["base-uri"], ["'self'"]);
    assert.deepEqual(policy["object-src"], ["'none'"]);
    assert.deepEqual(policy["form-action"], ["'self'"]);
    assert.deepEqual(policy["frame-ancestors"], ["'none'"]);
  });
});

test("outside production the CSP keeps 'unsafe-eval' (React dev tooling) and the new directives", async () => {
  for (const env of ["development", "test", undefined]) {
    await withEnv({ NODE_ENV: env }, async () => {
      const policy = csp(await get("/"));
      assert.ok(policy["script-src"].includes("'unsafe-eval'"), String(env));
      assert.deepEqual(policy["base-uri"], ["'self'"], String(env));
      assert.deepEqual(policy["object-src"], ["'none'"], String(env));
      assert.deepEqual(policy["form-action"], ["'self'"], String(env));
      assert.deepEqual(policy["frame-ancestors"], ["'none'"], String(env));
    });
  }
});

test("HSTS is sent only when NODE_ENV is production", async () => {
  await withEnv({ NODE_ENV: "production" }, async () => {
    assert.equal(
      (await get("/")).headers.get("strict-transport-security"),
      "max-age=31536000; includeSubDomains"
    );
  });
  for (const env of ["development", "test", undefined]) {
    await withEnv({ NODE_ENV: env }, async () => {
      assert.equal((await get("/")).headers.get("strict-transport-security"), null, String(env));
    });
  }
});

test("X-Robots-Tag noindex is set only on protected routes", async () => {
  assert.equal((await get("/dashboard")).headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal((await get("/dashboard/x")).headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal((await get("/")).headers.get("x-robots-tag"), null);
  assert.equal((await get("/blog")).headers.get("x-robots-tag"), null);
});

test("the matcher skips static assets and always matches /api routes", () => {
  // Compiled by Next's own matcher compiler, as at build time.
  const matchers = getMiddlewareMatchers(config.matcher, { i18n: null }).map((m) => new RegExp(m.regexp));
  const runs = (path) => matchers.some((re) => re.test(path));

  for (const path of ["/", "/dashboard", "/dashboard/x", "/blog/some-post", "/api/csrf", "/api/data.json", "/trpc/x"]) {
    assert.ok(runs(path), `runs on ${path}`);
  }
  for (const path of [
    "/_next/static/chunks/main.js",
    "/_next/image",
    "/favicon.ico",
    "/logo.png",
    "/styles/site.css",
    "/fonts/inter.woff2",
    "/site.webmanifest",
    "/docs/file.pdf.zip",
  ]) {
    assert.ok(!runs(path), `skips ${path}`);
  }
  // An /api route is matched even when it looks like a static file.
  assert.ok(runs("/api/export.csv"));
  assert.ok(runs("/api/script.js"));
});
