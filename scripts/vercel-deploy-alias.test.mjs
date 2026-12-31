/**
 * `deploy.mjs vercel-deploy` must report the public production alias, not the
 * team-scoped one (`<project>-<scope>.vercel.app`), which shows visitors a
 * Vercel login page. These tests run the real script against a stub `vercel`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isolatedTestPath } from "./lib/isolated-test-path.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

const bin = fs.mkdtempSync(path.join(os.tmpdir(), "vercel-stub-"));
process.on("exit", () => fs.rmSync(bin, { recursive: true, force: true }));
fs.writeFileSync(
  path.join(bin, "vercel"),
  `#!${process.execPath}
const [cmd] = process.argv.slice(2);
if (cmd === "deploy") console.log(process.env.STUB_DEPLOY_URL);
else if (cmd === "inspect") console.log(JSON.stringify({ aliases: JSON.parse(process.env.STUB_ALIASES) }));
else process.exit(1);
`,
  { mode: 0o755 }
);
const testPath = isolatedTestPath([bin]);

function productionUrl(deployHost, aliases) {
  const r = spawnSync(process.execPath, [path.join(here, "deploy.mjs"), "vercel-deploy"], {
    env: { ...process.env, PATH: testPath, STUB_DEPLOY_URL: `https://${deployHost}`, STUB_ALIASES: JSON.stringify(aliases) },
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).productionUrl;
}

test("vercel-deploy skips a team-scoped alias listed first", () => {
  assert.equal(
    productionUrl("news1-abc123def-acme.vercel.app", ["news1-acme.vercel.app", "news1-lime.vercel.app"]),
    "https://news1-lime.vercel.app"
  );
});

test("vercel-deploy skips the team-scoped alias when the project name has a 9-letter word", () => {
  assert.equal(
    productionUrl("my-dashboard-abc123def-acme.vercel.app", ["my-dashboard-acme.vercel.app", "my-dashboard-lime.vercel.app"]),
    "https://my-dashboard-lime.vercel.app"
  );
});

test("vercel-deploy skips the team-scoped alias when the team scope has a 9-letter word", () => {
  for (const scope of ["marketing-team", "acme-marketing", "marketing"]) {
    assert.equal(
      productionUrl(`my-dashboard-abc123def-${scope}.vercel.app`, [`my-dashboard-${scope}.vercel.app`, "my-dashboard-lime.vercel.app"]),
      "https://my-dashboard-lime.vercel.app",
      scope
    );
  }
});
