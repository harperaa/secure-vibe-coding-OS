/**
 * Throwaway repo with stateful fake `doppler`, `vercel`, `npx` and `gh` CLIs,
 * for tests that run several setup.mjs / deploy.mjs commands in a row and care
 * about where each value ends up.
 *
 * The fakes share one JSON state file:
 *   { doppler: { dev, prd }, vercel: { production, preview, development },
 *     convex: {}, fail: [], calls: [] }
 * `secrets set`, `env add`, `env rm`, `env unset` … really change it, and
 * every call is recorded as "<bin> <argv…>" (argv only, never stdin). A call
 * that starts with an entry of `fail` exits 1 without changing anything.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isolatedTestPath } from "./isolated-test-path.mjs";

const SCRIPTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const FAKE = (bin) => `#!${process.execPath}
const fs = require('node:fs');
const bin = ${JSON.stringify(bin)};
const argv = process.argv.slice(2);
const call = [bin, ...argv].join(' ');
const s = JSON.parse(fs.readFileSync(process.env.FAKE_STATE, 'utf8'));
const exit = (code) => { fs.writeFileSync(process.env.FAKE_STATE, JSON.stringify(s)); process.exit(code); };
const opt = (name) => argv[argv.indexOf(name) + 1];
const stdin = () => fs.readFileSync(0, 'utf8');
s.calls.push(call);
if (s.fail.some((f) => call.startsWith(f))) exit(1);
if (bin === 'doppler') {
  if (call.startsWith('doppler secrets set')) s.doppler[opt('--config')][argv[2]] = stdin();
  if (call.startsWith('doppler secrets download')) console.log(JSON.stringify(s.doppler[opt('--config')]));
  if (call.startsWith('doppler secrets get')) {
    const value = s.doppler[opt('--config')][argv[2]];
    if (value === undefined) exit(1);
    console.log(value);
  }
  if (call.startsWith('doppler configs tokens create')) console.log('dp.st.' + opt('--config') + '.synthetic');
}
if (bin === 'vercel' && argv[0] === 'env') {
  if (argv[1] === 'pull') fs.writeFileSync(argv[2], Object.entries(s.vercel[opt('--environment')]).map(([k, v]) => k + '="' + v + '"\\n').join(''));
  if (argv[1] === 'add') s.vercel[argv.includes('--environment') ? opt('--environment') : argv[3]][argv[2]] = stdin();
  if (argv[1] === 'rm') delete s.vercel[argv[3]][argv[2]];
  if (argv[1] === 'ls') console.log(JSON.stringify({ envs: Object.entries(s.vercel).flatMap(([t, vars]) => Object.keys(vars).map((key) => ({ key, target: [t] }))) }));
}
if (bin === 'npx') {
  if (call.startsWith('npx convex env list')) console.log(Object.entries(s.convex).map(([k, v]) => k + '=' + v).join('\\n'));
  if (call.startsWith('npx convex env unset')) delete s.convex[argv[3]];
  if (call.startsWith('npx convex env set')) s.convex[argv[3]] = stdin();
  if (call.startsWith('npx convex function-spec')) console.log(JSON.stringify({ functions: [{ identifier: 'users.js:current' }] }));
}
exit(0);
`;

/** @param {import('node:test').TestContext} t */
export function fakeCliRepo(t, { envLocal = null, dopplerMode = false, state = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fake-cli-repo-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = (...p) => path.join(root, ...p);

  fs.mkdirSync(file("scripts"));
  for (const f of ["setup.mjs", "deploy.mjs", "sync-convex-env.mjs"]) fs.copyFileSync(path.join(SCRIPTS_DIR, f), file("scripts", f));
  fs.cpSync(path.join(SCRIPTS_DIR, "lib"), file("scripts", "lib"), { recursive: true });
  // Imported at load time by both scripts; none of the commands under test calls Clerk.
  const clerk = file("node_modules", "@clerk", "backend");
  fs.mkdirSync(clerk, { recursive: true });
  fs.writeFileSync(path.join(clerk, "package.json"), JSON.stringify({ name: "@clerk/backend", type: "module", main: "index.js" }));
  fs.writeFileSync(path.join(clerk, "index.js"), "export function createClerkClient() { return {}; }\n");
  fs.writeFileSync(file("package.json"), JSON.stringify({ name: "my-product" }));
  if (envLocal !== null) fs.writeFileSync(file(".env.local"), envLocal);

  const enableDoppler = () => fs.writeFileSync(file(".doppler.yaml"), "setup:\n  project: my-product\n  config: dev\n");
  if (dopplerMode) enableDoppler();

  fs.mkdirSync(file("bin"));
  fs.mkdirSync(file("tmp"));
  for (const bin of ["doppler", "vercel", "npx", "gh"]) fs.writeFileSync(file("bin", bin), FAKE(bin), { mode: 0o755 });

  const stateFile = file("state.json");
  const readState = () => JSON.parse(fs.readFileSync(stateFile, "utf8"));
  const writeState = (s) => fs.writeFileSync(stateFile, JSON.stringify(s));
  writeState({
    doppler: { dev: {}, prd: {}, ...state.doppler },
    vercel: { production: {}, preview: {}, development: {}, ...state.vercel },
    convex: { ...state.convex },
    fail: [],
    calls: [],
  });

  // Only what the scripts need: nothing from the developer's shell leaks in.
  const env = { PATH: isolatedTestPath([file("bin")], t), HOME: root, TMPDIR: file("tmp"), FAKE_STATE: stateFile };

  return {
    root,
    env,
    file,
    enableDoppler,
    state: readState,
    /** Makes calls starting with any of `prefixes` exit 1 from now on. */
    failOn: (...prefixes) => writeState({ ...readState(), fail: prefixes }),
    /** Runs a script; `calls` holds only the CLI calls made by this run. */
    run(script, args, extraEnv = {}) {
      const before = readState().calls.length;
      const r = spawnSync(process.execPath, [file("scripts", script), ...args], {
        cwd: root,
        encoding: "utf8",
        timeout: 60000,
        env: { ...env, ...extraEnv },
      });
      const json = (s) => (s.includes("{") ? JSON.parse(s.slice(s.indexOf("{"))) : null);
      return { status: r.status, out: json(r.stdout), err: r.status === 0 ? null : json(r.stderr), text: r.stdout + r.stderr, calls: readState().calls.slice(before) };
    },
  };
}
