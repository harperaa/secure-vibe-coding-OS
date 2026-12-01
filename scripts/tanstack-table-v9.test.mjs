// Issue #95: the dashboard data table must use @tanstack/react-table v9.
// Checks the declared dependency and that both copies of data-table.tsx use
// the v9 API (useTable + features) instead of the v8 one.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const root = new URL("../", import.meta.url)
const read = (p) => readFileSync(new URL(p, root), "utf8")

const TABLE_FILES = [
  "app/dashboard/data-table.tsx",
  "templates/modules/dashboard-sample/files/app/dashboard/data-table.tsx",
]

test("package.json declares @tanstack/react-table v9", () => {
  const pkg = JSON.parse(read("package.json"))
  const range = pkg.dependencies["@tanstack/react-table"]
  assert.match(range, /^\^?9\./, `declared range is ${range}`)
})

for (const file of TABLE_FILES) {
  test(`${file} uses the v9 table API`, () => {
    const src = read(file)
    assert.doesNotMatch(src, /\buseReactTable\b/, "still calls v8 useReactTable")
    assert.doesNotMatch(src, /\.getState\(\)/, "still calls v8 table.getState()")
    assert.doesNotMatch(
      src,
      /\bget(Core|Filtered|Pagination|Sorted|Faceted)RowModel\s*:/,
      "still passes v8 get*RowModel table options",
    )
    assert.match(src, /\buseTable\b/, "does not call v9 useTable")
  })
}

test("both data-table.tsx copies stay identical", () => {
  assert.equal(read(TABLE_FILES[0]), read(TABLE_FILES[1]))
})
