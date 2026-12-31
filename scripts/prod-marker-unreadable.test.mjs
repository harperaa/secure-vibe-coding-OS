/**
 * `deploy.mjs vercel-env-dev` when the _PROD_PROMOTED_AT marker can't be read:
 * "unknown" must stop the run like "promoted" does, not count as "never
 * promoted" and put dev credentials on production.
 *
 * Runs the real script against the stateful fake CLIs in lib/fake-cli-repo.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeCliRepo } from "./lib/fake-cli-repo.mjs";

const DEV_KEY = "synthetic-dev-key";
const LIVE_KEY = "synthetic-live-key";
const PROMOTED = { _PROD_PROMOTED_AT: "2026-01-01T00:00:00Z", CLERK_SECRET_KEY: LIVE_KEY };

const legacyRepo = (t, production = {}) => fakeCliRepo(t, { envLocal: `CLERK_SECRET_KEY=${DEV_KEY}\n`, state: { vercel: { production } } });

test("legacy: a promoted project is untouched when `vercel env pull` fails", (t) => {
  const r = legacyRepo(t, PROMOTED);
  r.failOn("vercel env pull");
  const { status, err, text, calls } = r.run("deploy.mjs", ["vercel-env-dev"]);
  assert.deepEqual(r.state().vercel.production, PROMOTED);
  assert.equal(status, 1, text);
  assert.equal(err.error, "prod_marker_unreadable");
  assert.equal(calls.some((c) => c.startsWith("vercel env add")), false);
});

test("legacy: stops when Vercel can't be read at all", (t) => {
  const r = legacyRepo(t);
  r.failOn("vercel env pull", "vercel env ls");
  const { status, err } = r.run("deploy.mjs", ["vercel-env-dev"]);
  assert.equal(status, 1);
  assert.equal(err.error, "prod_marker_unreadable");
  assert.deepEqual(r.state().vercel.production, {});
});

test("legacy: a newly linked project with no variables passes, even if there is nothing to pull", (t) => {
  for (const fail of [[], ["vercel env pull"]]) {
    const r = legacyRepo(t);
    r.failOn(...fail);
    const { status, text } = r.run("deploy.mjs", ["vercel-env-dev"]);
    assert.equal(status, 0, text);
    assert.equal(r.state().vercel.production.CLERK_SECRET_KEY, DEV_KEY);
  }
});

test("legacy: --force-overwrite-prod=true still overrides an unreadable marker", (t) => {
  const r = legacyRepo(t, PROMOTED);
  r.failOn("vercel env pull");
  assert.equal(r.run("deploy.mjs", ["vercel-env-dev", "--force-overwrite-prod=true"]).status, 0);
  assert.equal(r.state().vercel.production.CLERK_SECRET_KEY, DEV_KEY);
});

test("Doppler: stops at the gate when the dev config can't be downloaded", (t) => {
  const r = fakeCliRepo(t, { dopplerMode: true, state: { doppler: { dev: { ...PROMOTED } } } });
  r.failOn("doppler secrets download");
  const { status, err, calls } = r.run("deploy.mjs", ["vercel-env-dev"]);
  assert.equal(status, 1);
  assert.equal(err?.error, "prod_marker_unreadable");
  // Stopped by the gate itself, not by a later download failing too.
  assert.equal(calls.filter((c) => c.startsWith("doppler secrets download")).length, 1);
  assert.equal(calls.some((c) => c.startsWith("vercel")), false);
});
