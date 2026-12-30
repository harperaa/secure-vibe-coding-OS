/**
 * The payment gate must fail closed (issue #151): a session whose plan is unknown (Clerk Billing
 * not enabled, or a free plan with another slug) sees the upgrade card, not the paid content.
 *
 * The real page source is transpiled and rendered with Clerk's own `has()` implementation;
 * only <Show> (which needs a request) and the pricing table are stubbed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createCheckAuthorization } from "@clerk/shared/authorization";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);

/** Renders the page for a user (signed in unless `userId` is null) whose session token has this `pla` claim. */
function render(file, plans, userId = "user_1") {
  const has = createCheckAuthorization({ userId, plans });
  const stubs = {
    // Same rule as @clerk/nextjs app-router <Show>.
    "@clerk/nextjs": {
      Show: ({ when, fallback, children }) =>
        userId && (typeof when === "function" ? when(has) : has(when)) ? children : fallback,
    },
    "../../../components/custom-clerk-pricing": { default: () => null, __esModule: true },
  };
  const { outputText } = ts.transpileModule(readFileSync(root + file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)((id) => stubs[id] ?? require(id), mod, mod.exports);
  return renderToStaticMarkup(createElement(mod.exports.default));
}

const PAGE = "app/dashboard/payment-gated/page.tsx";
for (const file of [PAGE, `templates/modules/pricing/files/${PAGE}`]) {
  for (const [name, plans] of [
    ["no plan claim", undefined],
    ["a free plan with another slug", "u:basic_free"],
    ["the free_user plan", "u:free_user"],
  ]) {
    test(`${file}: ${name} sees the upgrade card`, () => {
      const html = render(file, plans);
      assert.match(html, /Upgrade to a paid plan/);
      assert.doesNotMatch(html, /Advanced features/);
    });
  }

  test(`${file}: a signed-out visitor sees the upgrade card`, () => {
    assert.doesNotMatch(render(file, "u:pro", null), /Advanced features/);
  });

  test(`${file}: a paid plan sees the paid content`, () => {
    assert.match(render(file, "u:pro"), /Advanced features/);
  });

  // The gate is enforced only while <Show> runs on the server. In a 'use client' page the
  // paid markup ships to every visitor's browser and the check merely hides it.
  test(`${file}: stays a Server Component`, () => {
    assert.doesNotMatch(readFileSync(root + file, "utf8"), /^\s*['"]use client['"]/m);
  });
}

test("no skill or doc example grants access when the plan is unknown", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", "*.md", "*.mdx"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const failOpen = /!\s*has\(\s*\{\s*plan:\s*['"]free|\bplan\s*===?\s*['"]free/;
  const hits = files.flatMap((file) =>
    readFileSync(root + file, "utf8")
      .split("\n")
      .flatMap((line, i) => (failOpen.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
  );
  assert.deepEqual(hits, []);
});
