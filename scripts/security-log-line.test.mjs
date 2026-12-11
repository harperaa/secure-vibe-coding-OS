import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// logSecurity writes one console line per event. A value with CR/LF or a quote must not be able
// to end that line or the quoted error value and forge a second "[SECURITY EVENT]" line (CWE-117).
// The escaping lives in a dependency-free helper so it can be tested from the package source.
const { forLogLine } = await import("../packages/secure-vibe-runtime/src/convex/logLine.ts");

test("ordinary values pass through unchanged", () => {
  assert.equal(forLogLine("/api/example-protected"), "/api/example-protected");
  assert.equal(forLogLine("token mismatch"), "token mismatch");
});

test("a missing value prints as before (the old template gave \"undefined\")", () => {
  assert.equal(forLogLine(undefined), "undefined");
});

test("line breaks, quotes and backslashes are escaped", () => {
  assert.equal(forLogLine("a\r\nb"), "a\\r\\nb");
  assert.equal(forLogLine('bad" injected="yes'), 'bad\\" injected=\\"yes');
  assert.equal(forLogLine("a\\b"), "a\\\\b");
  assert.equal(forLogLine("x" + String.fromCharCode(0x2028) + "y"), "x\\u2028y");
  assert.equal(forLogLine("x" + String.fromCharCode(0) + "y"), "x\\u0000y");
});

test("a forged second event cannot reach the console as its own line", () => {
  const forged = "/api/x\r\n[SECURITY EVENT] CRITICAL: forged | user=admin";
  const out = forLogLine(forged);
  assert.doesNotMatch(out, /[\r\n\u2028\u2029]/);
  assert.equal(out, "/api/x\\r\\n[SECURITY EVENT] CRITICAL: forged | user=admin");
});

test("the console line of logSecurity escapes endpoint and errorMessage", () => {
  const src = readFileSync(
    new URL("../packages/secure-vibe-runtime/src/convex/securityLogger.ts", import.meta.url),
    "utf8",
  );
  assert.match(src, /endpoint=\$\{forLogLine\(sanitizedMetadata\.endpoint\)\}/);
  assert.match(src, /error="\$\{forLogLine\(sanitizedMetadata\.errorMessage\)\}"/);
});
