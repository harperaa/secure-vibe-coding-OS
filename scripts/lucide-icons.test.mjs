import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

// lucide-react 1.x removed every brand icon (Twitter, Linkedin, Github, ...).
// Guard that we are on 1.x and that every icon we import still exists there.
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..");
const SOURCE_DIRS = ["app", "components", "templates", "lib", "hooks"];
const IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*["']lucide-react["']/g;

function* sourceFiles(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(p);
    else if (/\.(t|j)sx?$/.test(entry.name)) yield p;
  }
}

function importedIcons() {
  const icons = new Map();
  for (const dir of SOURCE_DIRS) {
    for (const file of sourceFiles(path.join(root, dir))) {
      for (const m of fs.readFileSync(file, "utf8").matchAll(IMPORT_RE)) {
        for (const spec of m[1].split(",")) {
          const name = spec.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0];
          if (!name) continue;
          if (!icons.has(name)) icons.set(name, []);
          icons.get(name).push(path.relative(root, file));
        }
      }
    }
  }
  return icons;
}

test("lucide-react is on the 1.x line", () => {
  const { version } = require("lucide-react/package.json");
  assert.ok(Number(version.split(".")[0]) >= 1, `installed lucide-react is ${version}`);
});

test("every imported lucide-react icon exists in the installed version", () => {
  const lucide = require("lucide-react");
  const icons = importedIcons();
  assert.ok(icons.size > 0, "found no lucide-react imports");
  const missing = [...icons].filter(([name]) => !(name in lucide)).map(([n, f]) => `${n} (${f.join(", ")})`);
  assert.deepEqual(missing, []);
});
