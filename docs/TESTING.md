# Testing

How the tests in this repo run, how to write new ones, and which parts of the
code have no tests yet.

## Running the tests

```bash
npm test          # node --test scripts/*.test.mjs
npm run lint
npm run typecheck
```

CI runs `npm run test` in the `test` job of `.github/workflows/ci.yml`. The
security and build jobs only start once it passes.

No coverage tool is configured. Gaps are found by comparing source files with
the tests that import them (see [Known gaps](#known-gaps)).

## Writing a test

- Tests live in `scripts/*.test.mjs` and use Node's built-in runner
  (`node:test`, `node:assert/strict`). There is no Jest or Vitest.
- Node 24 strips TypeScript types, so a test can import a `.ts` source
  directly, e.g. `../packages/secure-vibe-runtime/src/convex/redact.ts` in
  `scripts/redact.test.mjs`.
- Files that import `next/server` need a resolve hook first, because `next`
  has no exports map. Copy the `registerHooks` block from
  `scripts/validation.test.mjs` and load the module with `await import(...)`
  after it.
- Scripts that call a CLI (`doppler`, `gh`, `npx`, `vercel`, `npm`) are tested
  as subprocesses with a fake CLI on `PATH`. Build that `PATH` with
  `isolatedTestPath(stubDirs, t)` from `scripts/lib/isolated-test-path.mjs`:
  your stub directories come first, then a scratch folder holding only `node`
  and `npm`, then `/usr/bin:/bin`; stub every CLI the test invokes, because
  anything in `/usr/bin` is still reachable.
  `scripts/vercel-env-doppler.test.mjs` and
  `scripts/convex-setup-doppler.test.mjs` show the pattern.
- Never put a real secret in a test. Use obvious fakes and assert that they do
  not appear in output.

## Known gaps

Code that still has no tests, and the cases to cover, is tracked in
[issue #159](https://github.com/harperaa/secure-vibe-coding-OS/issues/159),
most important first. When you close a gap, update that issue.
