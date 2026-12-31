/**
 * `modules.mjs install`, which /add-module and headless installs run on a
 * site the user may already have changed: it must never overwrite their files
 * without --force, must be safe to re-run, and must report what it could not do.
 *
 * Runs the real script inside a tiny synthetic repo (`set` is covered by
 * modules-set.test.mjs).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// "blog" adds a page and a nav link. "pricing" replaces home.txt (declared in
// `overwrites`) and adds a line to the blog page when blog is installed.
function makeRepo(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "modules-install-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  };
  write("scripts/modules.mjs", fs.readFileSync(path.join(here, "modules.mjs")));
  write("templates/modules/blog/module.json", JSON.stringify({
    name: "blog", title: "Blog", description: "posts", marker: "blog/page.txt", overwrites: [],
    edits: [{ file: "nav.txt", anchor: "// modules:nav", position: "before", insert: "blog\n", skipIfContains: "blog" }],
  }));
  write("templates/modules/blog/files/blog/page.txt", "blog page\n// blog:extras\n");
  write("templates/modules/blog/files/shared.txt", "module version\n");
  write("templates/modules/pricing/module.json", JSON.stringify({
    name: "pricing", title: "Pricing", description: "plans", marker: "pricing/page.txt", overwrites: ["home.txt"],
    edits: [{ file: "blog/page.txt", ifInstalled: "blog", anchor: "// blog:extras", position: "after", insert: "see pricing\n", skipIfContains: "see pricing" }],
  }));
  write("templates/modules/pricing/files/pricing/page.txt", "pricing page\n");
  write("templates/modules/pricing/files/home.txt", "pricing home\n");
  write("nav.txt", "home\n// modules:nav\n");
  write("home.txt", "minimal home\n");

  const cli = (...args) => {
    const r = spawnSync(process.execPath, [path.join(root, "scripts", "modules.mjs"), ...args], { cwd: root, encoding: "utf8" });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  return {
    write,
    cli,
    read: (rel) => fs.readFileSync(path.join(root, rel), "utf8"),
    exists: (rel) => fs.existsSync(path.join(root, rel)),
    install: (...args) => {
      const r = cli("install", ...args, "--json");
      return { status: r.status, ...JSON.parse(r.stdout) };
    },
  };
}

test("install copies the module and applies its edits; other modules stay out", (t) => {
  const r = makeRepo(t);
  const { status, success, results } = r.install("blog", "--apply-edits");
  assert.equal(status, 0);
  assert.equal(success, true);
  assert.deepEqual(results[0].copied.sort(), ["blog/page.txt", "shared.txt"]);
  assert.equal(r.read("nav.txt"), "home\nblog\n// modules:nav\n");
  assert.equal(r.exists("pricing/page.txt"), false);
  assert.equal(r.read("home.txt"), "minimal home\n");
});

test("without --apply-edits only files are copied", (t) => {
  const r = makeRepo(t);
  const { results } = r.install("blog");
  assert.deepEqual(results[0].editsApplied, []);
  assert.equal(r.read("nav.txt"), "home\n// modules:nav\n");
});

test("a user's own file is kept and reported as a conflict (exit 2); --force replaces it", (t) => {
  const r = makeRepo(t);
  r.write("shared.txt", "my version\n");
  const { status, success, results } = r.install("blog");
  assert.equal(status, 2);
  assert.equal(success, false);
  assert.deepEqual(results[0].conflicts, ["shared.txt"]);
  assert.equal(r.read("shared.txt"), "my version\n");

  const forced = r.install("blog", "--force");
  assert.equal(forced.status, 0);
  assert.equal(r.read("shared.txt"), "module version\n");
});

test("an identical existing file is not a conflict, and a declared overwrite is replaced", (t) => {
  const r = makeRepo(t);
  r.write("shared.txt", "module version\n");
  const { status, results } = r.install("--all");
  assert.equal(status, 0);
  assert.deepEqual(results.flatMap((m) => m.conflicts), []);
  assert.deepEqual(results.find((m) => m.module === "pricing").overwritten, ["home.txt"]);
  assert.equal(r.read("home.txt"), "pricing home\n");
});

test("re-running install leaves an installed module alone, including the user's later edits", (t) => {
  const r = makeRepo(t);
  r.install("--all", "--apply-edits");
  r.write("blog/page.txt", "my own blog\n");
  const nav = r.read("nav.txt");
  const { status, results } = r.install("--all", "--apply-edits");
  assert.equal(status, 0);
  assert.deepEqual(results.map((m) => m.alreadyInstalled), [true, true]);
  assert.equal(r.read("blog/page.txt"), "my own blog\n");
  assert.equal(r.read("nav.txt"), nav);
});

test("modules install in canonical order, so an edit to another module's page finds it", (t) => {
  const r = makeRepo(t);
  const { results } = r.install("pricing", "blog", "--apply-edits");
  assert.deepEqual(results.map((m) => m.module), ["blog", "pricing"]);
  assert.equal(r.read("blog/page.txt"), "blog page\n// blog:extras\nsee pricing\n");
});

test("edits that do not apply are reported with the reason and change nothing", (t) => {
  const reason = (result) => result.results[0].editsSkipped[0].reason;

  const noBlog = makeRepo(t);
  assert.match(reason(noBlog.install("pricing", "--apply-edits")), /"blog" not installed/);

  const customized = makeRepo(t);
  customized.write("nav.txt", "my own nav\n");
  assert.match(reason(customized.install("blog", "--apply-edits")), /anchor not found.*templates\/modules\/blog\/INSTALL\.md/);
  assert.equal(customized.read("nav.txt"), "my own nav\n");

  const linked = makeRepo(t);
  linked.write("nav.txt", "home\nblog\n// modules:nav\n");
  assert.equal(reason(linked.install("blog", "--apply-edits")), "already applied");
  assert.equal(linked.read("nav.txt"), "home\nblog\n// modules:nav\n");
});

test("an unknown module name installs nothing, even next to a valid one", (t) => {
  const r = makeRepo(t);
  const { status, stderr } = r.cli("install", "blog", "nope");
  assert.equal(status, 1);
  assert.match(stderr, /Unknown module\(s\): nope\. Known modules: blog, pricing/);
  assert.equal(r.exists("blog/page.txt"), false);
  assert.equal(r.cli("install").status, 1);
});
