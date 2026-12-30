// Issue #156: the animation components must run on motion 15.
// Checks the declared and installed version, and that everything we import
// from motion/react still exists there. How it renders needs a browser.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as motionReact from "motion/react"

const root = new URL("../", import.meta.url)
const read = (p) => readFileSync(new URL(p, root), "utf8")

// Homepage-content components are read from the module's copy, which exists on
// every install; the installed copy must match it (CI checks this).
const HOMEPAGE = "templates/modules/homepage-content/files/"
const COMPONENTS = [
  `${HOMEPAGE}components/kokonutui/attract-button.tsx`,
  `${HOMEPAGE}components/magicui/animated-list.tsx`,
  `${HOMEPAGE}components/motion-primitives/infinite-slider.tsx`,
  `${HOMEPAGE}components/motion-primitives/progressive-blur.tsx`,
  `${HOMEPAGE}components/react-bits/text-cursor.tsx`,
  "components/ui/animated-group.tsx",
  "components/ui/text-effect.tsx",
]
// Type-only names, erased at build time and covered by `npm run typecheck`.
const TYPES = new Set(["HTMLMotionProps", "Variants"])

test("motion 15 is declared, and motion and its engine are locked to 15", () => {
  const pkg = JSON.parse(read("package.json"))
  const lock = JSON.parse(read("package-lock.json"))
  assert.match(pkg.dependencies.motion, /^\^?15\./)
  for (const name of ["motion", "framer-motion", "motion-dom", "motion-utils"]) {
    assert.match(lock.packages[`node_modules/${name}`].version, /^15\./, name)
  }
})

for (const file of COMPONENTS) {
  test(`${file} only imports what motion/react exports`, () => {
    const names = [...read(file).matchAll(/import\s*\{([^}]*)\}\s*from\s*["']motion\/react["']/g)]
      .flatMap((m) => m[1].split(","))
      .map((s) => s.trim())
      .filter((s) => s && !TYPES.has(s))
    assert.ok(names.length > 0, "found no motion/react import")
    assert.deepEqual(names.filter((n) => !(n in motionReact)), [])
  })
}
