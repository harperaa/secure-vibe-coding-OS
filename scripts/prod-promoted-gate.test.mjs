/**
 * The production-promoted gate in deploy.mjs.
 *
 * /deploy-to-dev and /deploy-to-prod write to the same Vercel production
 * target. A successful prod run leaves a _PROD_PROMOTED_AT marker (Doppler dev
 * in Doppler mode, Vercel production in legacy mode); a dev run that finds it
 * must stop before changing anything, or real users get a dev build.
 *
 * Runs the real script against the stateful fake CLIs in lib/fake-cli-repo.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeCliRepo } from "./lib/fake-cli-repo.mjs";

const MARKER = "_PROD_PROMOTED_AT";
const ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;

const DEV_ENV_LOCAL = "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_synthetic\nCLERK_SECRET_KEY=sk_test_synthetic\n"; // pragma: allowlist secret
const LEGACY_PROD = ["vercel-env", "--frontend-api-url=https://clerk.my-product.test", "--site-name=My Product"];
const LIVE_KEYS = { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_synthetic", CLERK_SECRET_KEY: "sk_live_synthetic" }; // pragma: allowlist secret

const PRD = {
  ...LIVE_KEYS,
  NEXT_PUBLIC_CLERK_FRONTEND_API_URL: "https://clerk.my-product.test",
  NEXT_PUBLIC_CONVEX_URL: "https://happy-cat-123.convex.cloud",
  NEXT_PUBLIC_SITE_NAME: "My Product",
  CSRF_SECRET: "c".repeat(40),
  SESSION_SECRET: "s".repeat(40),
  SECURITY_LOG_KEY: "l".repeat(40),
  REVALIDATE_TOKEN: "r".repeat(40),
};
const DEV = { CLERK_SECRET_KEY: "sk_test_synthetic", REVALIDATE_TOKEN: "d".repeat(40) }; // pragma: allowlist secret
const DOPPLER_PROD = ["vercel-env-doppler", "--env=production", "--config=prd"];
const DEPLOY_KEY = { CONVEX_PROD_DEPLOY_KEY: "prod:happy-cat-123|synthetic" };

const dopplerRepo = (t, prd = PRD) => fakeCliRepo(t, { dopplerMode: true, state: { doppler: { dev: { ...DEV }, prd: { ...prd } } } });
const withoutCalls = (state) => ({ ...state, calls: null });

// ---------------------------------------------------------------------------
// Legacy mode: the marker is a Vercel production variable
// ---------------------------------------------------------------------------

test("legacy: a dev run works until production is promoted, then stops without changing anything", (t) => {
  const r = fakeCliRepo(t, { envLocal: DEV_ENV_LOCAL });
  const first = r.run("deploy.mjs", ["vercel-env-dev"]);
  assert.equal(first.status, 0, first.text);
  assert.equal(r.state().vercel.production.CLERK_SECRET_KEY, "sk_test_synthetic");

  const prod = r.run("deploy.mjs", LEGACY_PROD, LIVE_KEYS);
  assert.equal(prod.out.success, true, prod.text);
  assert.match(r.state().vercel.production[MARKER], ISO);

  const before = withoutCalls(r.state());
  const refused = r.run("deploy.mjs", ["vercel-env-dev"]);
  assert.equal(refused.status, 1);
  assert.equal(refused.err.error, "production_already_promoted");
  assert.equal(refused.err.promotedAt, before.vercel.production[MARKER]);
  assert.deepEqual(withoutCalls(r.state()), before);
});

test("legacy: only --force-overwrite-prod=true gets past the gate", (t) => {
  const r = fakeCliRepo(t, { envLocal: DEV_ENV_LOCAL, state: { vercel: { production: { [MARKER]: "2026-01-01T00:00:00Z", CLERK_SECRET_KEY: "sk_live_synthetic" } } } });
  assert.equal(r.run("deploy.mjs", ["vercel-env-dev", "--force-overwrite-prod=false"]).status, 1);
  assert.equal(r.state().vercel.production.CLERK_SECRET_KEY, "sk_live_synthetic");

  assert.equal(r.run("deploy.mjs", ["vercel-env-dev", "--force-overwrite-prod=true"]).status, 0);
  assert.equal(r.state().vercel.production.CLERK_SECRET_KEY, "sk_test_synthetic");
});

test("legacy: a prod run that could not set every variable does not mark production as promoted", (t) => {
  const r = fakeCliRepo(t, { envLocal: DEV_ENV_LOCAL });
  r.failOn("vercel env add CSRF_SECRET");
  const { out } = r.run("deploy.mjs", LEGACY_PROD, LIVE_KEYS);
  assert.equal(out.success, false);
  assert.equal(r.state().vercel.production[MARKER], undefined);
});

// ---------------------------------------------------------------------------
// Doppler mode: the marker lives in Doppler dev
// ---------------------------------------------------------------------------

test("Doppler: a prod run swaps in a prd token and marks production; a dev run is then refused", (t) => {
  const r = dopplerRepo(t);
  assert.equal(r.run("deploy.mjs", ["vercel-env-dev"]).out.success, true);
  assert.equal(r.state().vercel.production.DOPPLER_TOKEN, "dp.st.dev.synthetic");

  const prod = r.run("deploy.mjs", DOPPLER_PROD, DEPLOY_KEY);
  assert.equal(prod.out?.success, true, prod.text);
  const { vercel, doppler } = r.state();
  assert.equal(vercel.production.DOPPLER_TOKEN, "dp.st.prd.synthetic");
  assert.equal(vercel.preview.DOPPLER_TOKEN, "dp.st.dev.synthetic");
  assert.match(doppler.dev[MARKER], ISO);
  assert.equal(vercel.production[MARKER], undefined);

  const before = withoutCalls(r.state());
  const refused = r.run("deploy.mjs", ["vercel-env-dev"]);
  assert.equal(refused.status, 1);
  assert.equal(refused.err.error, "production_already_promoted");
  assert.deepEqual(withoutCalls(r.state()), before);
  assert.equal(refused.calls.some((c) => c.startsWith("doppler configs tokens create")), false);
});

test("Doppler: re-running a promoted prod deploy keeps the existing token", (t) => {
  const r = dopplerRepo(t);
  r.run("deploy.mjs", DOPPLER_PROD, DEPLOY_KEY);
  const again = r.run("deploy.mjs", DOPPLER_PROD, DEPLOY_KEY);
  assert.deepEqual(again.out.alreadySet, ["DOPPLER_TOKEN (production)"]);
  assert.equal(again.calls.some((c) => c.startsWith("doppler configs tokens create")), false);
});

test("Doppler: a prod run whose Convex push fails does not mark production as promoted", (t) => {
  const r = dopplerRepo(t);
  r.failOn("npx convex deploy", "npx convex function-spec");
  const { out } = r.run("deploy.mjs", DOPPLER_PROD, DEPLOY_KEY);
  assert.equal(out.error, "convex_push_failed");
  assert.equal(r.state().doppler.dev[MARKER], undefined);
});

test("Doppler: a prod run with an incomplete prd config stops first and names the missing keys", (t) => {
  const r = dopplerRepo(t, { ...PRD, CLERK_SECRET_KEY: undefined, SESSION_SECRET: undefined });
  const before = withoutCalls(r.state());
  const { status, err, text } = r.run("deploy.mjs", DOPPLER_PROD, DEPLOY_KEY);
  assert.equal(status, 1);
  assert.equal(err.error, "doppler_prd_incomplete");
  assert.deepEqual(err.missing, ["CLERK_SECRET_KEY", "SESSION_SECRET"]);
  assert.doesNotMatch(text, /pk_live_synthetic/);
  assert.deepEqual(withoutCalls(r.state()), before);
});

test("an unknown --env or --config is refused before any CLI call", (t) => {
  const r = dopplerRepo(t);
  for (const args of [["--env=staging"], ["--env=production", "--config=stg"]]) {
    const { status, calls } = r.run("deploy.mjs", ["vercel-env-doppler", ...args]);
    assert.equal(status, 1);
    assert.deepEqual(calls, []);
  }
});
