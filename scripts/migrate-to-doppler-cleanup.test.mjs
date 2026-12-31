/**
 * `setup.mjs migrate-to-doppler`, all three phases in a row.
 *
 * --phase=cleanup deletes secrets from .env.local, Convex and Vercel. It must
 * delete only what the migrate phase really stored in Doppler, keep what
 * Convex functions read at runtime, and leave no cleartext copy behind.
 * A project whose production was already promoted must stay marked as such.
 *
 * Runs the real script against the stateful fake CLIs in lib/fake-cli-repo.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fakeCliRepo } from "./lib/fake-cli-repo.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PROMOTED_AT = "2026-01-01T00:00:00.000Z";
const TEST_SK = "sk_test_synthetic";
const LIVE_SK = "sk_live_synthetic";
const WEBHOOK = "whsec_synthetic";
const DEV_DEPLOY_KEY = "dev:some-animal-1|synthetic-dev-key";

const ENV_LOCAL = `# Clerk
CLERK_SECRET_KEY=sk_test_synthetic
ADMIN_EMAIL=owner@my-product.test

# stays on this machine
CONVEX_DEPLOY_KEY=${DEV_DEPLOY_KEY}
VERCEL_OIDC_TOKEN=synthetic-oidc
`;

function repo(t, { envLocal = ENV_LOCAL, vercel, convex } = {}) {
  const r = fakeCliRepo(t, {
    envLocal,
    dopplerMode: true,
    state: {
      convex: convex ?? { ADMIN_EMAIL: "owner@my-product.test", CLERK_WEBHOOK_SECRET: WEBHOOK, OLD_FLAG: "on" },
      vercel: vercel ?? {
        development: { CLERK_SECRET_KEY: TEST_SK },
        production: { CLERK_SECRET_KEY: TEST_SK, DOPPLER_TOKEN: "dp.st.keep", VERCEL_ENV: "production" },
      },
    },
  });
  const inventoryFile = r.file("inv.json");
  return {
    ...r,
    inventoryFile,
    phase: (name, ...args) => r.run("setup.mjs", ["migrate-to-doppler", `--phase=${name}`, `--inventory-file=${inventoryFile}`, ...args]),
    envLocal: () => fs.readFileSync(r.file(".env.local"), "utf8"),
  };
}

/** Everything cleanup could destroy. */
const sources = (r) => ({ envLocal: r.envLocal(), vercel: r.state().vercel, convex: r.state().convex });

test("cleanup removes the migrated keys and nothing else", (t) => {
  const r = repo(t);
  assert.equal(r.phase("inventory").status, 0);
  assert.equal(r.phase("migrate").status, 0);
  const { status, out, text } = r.phase("cleanup", "--yes");
  assert.equal(status, 0, text);

  // Everything removed below is in Doppler first.
  assert.deepEqual(r.state().doppler.dev, {
    CLERK_SECRET_KEY: TEST_SK,
    ADMIN_EMAIL: "owner@my-product.test",
    CLERK_WEBHOOK_SECRET: WEBHOOK,
    OLD_FLAG: "on",
  });
  assert.equal(r.envLocal(), `# Clerk\n\n# stays on this machine\nCONVEX_DEPLOY_KEY=${DEV_DEPLOY_KEY}\nVERCEL_OIDC_TOKEN=synthetic-oidc\n`);
  assert.equal(out.envLocalDeleted, false);
  // Convex functions read these two at runtime, so they stay.
  assert.deepEqual(r.state().convex, { ADMIN_EMAIL: "owner@my-product.test", CLERK_WEBHOOK_SECRET: WEBHOOK });
  assert.deepEqual(out.removedFromConvex, ["OLD_FLAG"]);
  assert.equal(out.skipped.length, 2);
  // The bootstrap token and platform variables are not ours to remove.
  assert.deepEqual(r.state().vercel, { production: { DOPPLER_TOKEN: "dp.st.keep", VERCEL_ENV: "production" }, preview: {}, development: {} });
  assert.deepEqual(out.removedFromVercel, { production: ["CLERK_SECRET_KEY"], preview: [], development: ["CLERK_SECRET_KEY"] });
});

test("the cleartext inventory is owner-only, and no copy of the secrets survives cleanup", (t) => {
  const r = repo(t);
  const inventory = r.phase("inventory");
  assert.equal(fs.statSync(r.inventoryFile).mode & 0o777, 0o600);
  assert.doesNotMatch(inventory.text, /sk_test_synthetic|whsec_synthetic|synthetic-dev-key/);
  assert.deepEqual(fs.readdirSync(r.env.TMPDIR), [], "`vercel env pull` files are deleted once read");

  r.phase("migrate");
  assert.equal(fs.statSync(r.inventoryFile).mode & 0o777, 0o600);
  const { out, text } = r.phase("cleanup", "--yes");
  assert.equal(out.inventoryFileRemoved, true);
  assert.equal(fs.existsSync(r.inventoryFile), false);
  assert.doesNotMatch(text, /sk_test_synthetic|whsec_synthetic|synthetic-dev-key/);
});

test("cleanup deletes .env.local when only comments are left", (t) => {
  const r = repo(t, { envLocal: "# Clerk\nCLERK_SECRET_KEY=sk_test_synthetic\n\n" });
  r.phase("inventory");
  r.phase("migrate");
  assert.equal(r.phase("cleanup", "--yes").out.envLocalDeleted, true);
  assert.equal(fs.existsSync(r.file(".env.local")), false);
});

test("cleanup without --yes changes nothing", (t) => {
  const r = repo(t);
  r.phase("inventory");
  r.phase("migrate");
  const before = sources(r);
  const { status, err, calls } = r.phase("cleanup");
  assert.equal(status, 1);
  assert.match(err.error, /destructive/);
  assert.deepEqual(calls, []);
  assert.deepEqual(sources(r), before);
  assert.equal(fs.existsSync(r.inventoryFile), true);
});

test("when Doppler rejects a value, migrate fails and a later cleanup removes nothing", (t) => {
  const r = repo(t, { vercel: { development: { CLERK_SECRET_KEY: TEST_SK } } });
  r.phase("inventory");
  const before = sources(r);
  r.failOn("doppler secrets set ADMIN_EMAIL");
  const failed = r.phase("migrate");
  assert.equal(failed.status, 1);
  assert.equal(failed.err.step, "doppler-set-dev");
  assert.doesNotMatch(failed.text, /sk_test_synthetic/);

  const { out } = r.phase("cleanup", "--yes");
  assert.deepEqual(out.removedFromEnvLocal, []);
  assert.deepEqual(out.removedFromConvex, []);
  assert.deepEqual(sources(r), before);
});

test("a deploy key that cannot be removed from Vercel is reported, by name only", (t) => {
  const r = repo(t, { vercel: { production: { CONVEX_DEPLOY_KEY: "prod:happy-cat-1|synthetic-prod-key" }, preview: { CONVEX_DEPLOY_KEY: "prod:happy-cat-1|synthetic-prod-key" } } });
  r.phase("inventory");
  r.phase("migrate");
  r.failOn("vercel env rm CONVEX_DEPLOY_KEY production");
  const { out, text } = r.phase("cleanup", "--yes");
  assert.deepEqual(out.deployKeyNotRemovedFromVercel, ["CONVEX_DEPLOY_KEY (production)"]);
  assert.deepEqual(out.removedFromVercel.preview, ["CONVEX_DEPLOY_KEY"]);
  assert.match(out.warnings[0], /rotate the key/);
  assert.doesNotMatch(text, /synthetic-prod-key/);
});

test("migrate and cleanup refuse to run without Doppler mode, an inventory or a known phase", (t) => {
  const r = repo(t);
  for (const phase of ["migrate", "cleanup"]) {
    const missing = r.phase(phase, "--yes");
    assert.equal(missing.status, 1);
    assert.match(missing.err.error, /Inventory file not found/);
  }
  r.phase("inventory");
  assert.match(r.phase("clean").err.error, /Unknown --phase "clean"/);

  fs.rmSync(r.file(".doppler.yaml"));
  const before = sources(r);
  const legacy = r.phase("cleanup", "--yes");
  assert.equal(legacy.status, 1);
  assert.match(legacy.err.error, /Doppler is not enabled/);
  assert.deepEqual(sources(r), before);
});

// ---------------------------------------------------------------------------
// A project whose production was promoted before the migration
// ---------------------------------------------------------------------------

function promotedRepo(t, production = {}) {
  const r = repo(t, {
    vercel: {
      development: { CLERK_SECRET_KEY: TEST_SK },
      production: { CLERK_SECRET_KEY: LIVE_SK, _PROD_PROMOTED_AT: PROMOTED_AT, ...production },
    },
  });
  for (const args of [["inventory"], ["migrate"], ["cleanup", "--yes"]]) assert.equal(r.phase(...args).status, 0);
  return r;
}

test("production values go to prd, and the promoted marker to dev, where the deploy gate reads it", (t) => {
  const { doppler, vercel } = promotedRepo(t).state();
  assert.deepEqual(doppler.prd, { CLERK_SECRET_KEY: LIVE_SK });
  assert.equal(doppler.dev.CLERK_SECRET_KEY, TEST_SK);
  assert.equal(doppler.dev._PROD_PROMOTED_AT, `${PROMOTED_AT} (migrated)`);
  assert.deepEqual(vercel.production, {});
});

test("after migrating a promoted project, a dev deploy still refuses to touch production", (t) => {
  const r = promotedRepo(t);
  const { status, err } = r.run("deploy.mjs", ["vercel-env-dev"]);
  assert.equal(status, 1);
  assert.equal(err?.error, "production_already_promoted");
  assert.deepEqual(r.state().vercel.production, {});
});

// Migration leaves DOPPLER_TOKEN in Vercel alone, so a leftover dev-scoped one can
// still be on production. The migrated marker says nothing about its scope.
const LEFTOVER = "dp.st.dev.leftover";
const PRD_TOKEN = "dp.st.prd.synthetic"; // what the fake `doppler configs tokens create --config prd` prints

test("after migrating a promoted project, the first prod deploy replaces a leftover dev token, later ones keep it", (t) => {
  const r = promotedRepo(t, {
    DOPPLER_TOKEN: LEFTOVER,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_synthetic",
    NEXT_PUBLIC_CLERK_FRONTEND_API_URL: "https://clerk.my-product.test",
    NEXT_PUBLIC_CONVEX_URL: "https://happy-cat-123.convex.cloud",
    NEXT_PUBLIC_SITE_NAME: "My Product",
    CSRF_SECRET: "c".repeat(40),
    SESSION_SECRET: "s".repeat(40),
    SECURITY_LOG_KEY: "l".repeat(40),
  });
  assert.equal(r.state().vercel.production.DOPPLER_TOKEN, LEFTOVER, "precondition: migration keeps the token");
  const deployProd = () => r.run("deploy.mjs", ["vercel-env-doppler", "--env=production", "--config=prd"], { CONVEX_PROD_DEPLOY_KEY: "prod:happy-cat-123|synthetic" });
  const refusedDev = () => r.run("deploy.mjs", ["vercel-env-dev"]).err?.error;

  assert.equal(refusedDev(), "production_already_promoted");
  const first = deployProd();
  assert.equal(first.out?.success, true, first.text);
  assert.equal(r.state().vercel.production.DOPPLER_TOKEN, PRD_TOKEN);

  // That run put the token there itself, so its own marker does vouch for the scope.
  assert.deepEqual(deployProd().out.alreadySet, ["DOPPLER_TOKEN (production)"]);
  assert.equal(refusedDev(), "production_already_promoted");
});

const COMMAND = fs.readFileSync(path.join(here, "..", ".claude", "commands", "migrate-to-doppler.md"), "utf8");

test("/migrate-to-doppler gives promoted production a prd token even when one is already set", (t) => {
  const block = COMMAND.match(/```bash\n(if \[ "\$PROD_PROMOTED"[\s\S]*?)```/)[1];
  // DEV_TOKEN is only created when Vercel has no DOPPLER_TOKEN at all.
  const run = (r, vars) => spawnSync("/bin/sh", ["-c", `${vars}\n${block}`], { env: r.env, cwd: r.root, encoding: "utf8" });

  const promoted = promotedRepo(t, { DOPPLER_TOKEN: LEFTOVER });
  assert.equal(run(promoted, "PROD_PROMOTED=yes").status, 0);
  assert.equal(promoted.state().vercel.production.DOPPLER_TOKEN, PRD_TOKEN);

  const notPromoted = repo(t);
  run(notPromoted, "PROD_PROMOTED=no");
  assert.equal(notPromoted.state().vercel.production.DOPPLER_TOKEN, "dp.st.keep", "an existing token is not blanked");
  run(notPromoted, "PROD_PROMOTED=no; DEV_TOKEN=dp.st.dev.new");
  assert.equal(notPromoted.state().vercel.production.DOPPLER_TOKEN, "dp.st.dev.new");
  // The prose must not make the production step depend on the token being missing.
  assert.match(COMMAND, /Run this for promoted production even if `DOPPLER_TOKEN` is already set/);
});

test("/migrate-to-doppler's promotion check says exactly yes or no", (t) => {
  // The command compares the result with "yes" to choose production's token scope.
  const doc = COMMAND;
  const line = doc.match(/^PROD_PROMOTED=.*$/m)[0];
  const check = (r) => spawnSync("/bin/sh", ["-c", `${line}\nprintf '%s' "$PROD_PROMOTED"`], { env: r.env, cwd: r.root, encoding: "utf8" }).stdout;
  assert.equal(check(promotedRepo(t)), "yes");
  assert.equal(check(repo(t)), "no");
});
