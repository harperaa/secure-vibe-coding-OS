/**
 * Test helpers for running Convex function handlers under plain `node --test`.
 *
 * loadConvexModule transpiles a convex/*.ts file (extensionless and type-only
 * imports stop Node from importing it directly) and evaluates it with the
 * given stubs for its relative imports. `query`, `mutation`, `internalMutation`
 * and `httpAction` are passthroughs, so each export is `{ args, handler }` and
 * the handler can be called with a fake ctx.
 *
 * fakeDb is an in-memory stand-in for ctx.db covering the calls these modules
 * make: get/insert/patch/delete and query(...).withIndex(...) with
 * eq/gt/gte/lt/lte, order, take, first, unique and paginate. Index names are
 * not checked against the schema; the range is applied to whatever fields the
 * index callback names.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

const passthrough = (def) => def;
export const serverStub = {
  query: passthrough,
  mutation: passthrough,
  internalQuery: passthrough,
  internalMutation: passthrough,
  httpAction: (handler) => handler,
};

/**
 * @param {string} relPath path from the repo root, e.g. "convex/security.ts"
 * @param {Record<string, unknown>} stubs module objects keyed by import specifier
 */
export function loadConvexModule(relPath, stubs = {}) {
  const source = readFileSync(join(repoRoot, relPath), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const all = { './_generated/server': serverStub, ...stubs };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (id) => {
      if (id in all) return all[id];
      if (id.startsWith('.')) throw new Error(`${relPath}: no stub for ${id}`);
      return require(id);
    },
    mod,
    mod.exports,
  );
  return mod.exports;
}

const field = (doc, path) => path.split('.').reduce((v, k) => v?.[k], doc);

/** @param {Record<string, object[]>} [seed] initial rows per table (ids are assigned) */
export function fakeDb(seed = {}) {
  const tables = {};
  let nextId = 1;
  let clock = 1;
  const table = (name) => (tables[name] ??= []);
  const locate = (id) => {
    for (const rows of Object.values(tables)) {
      const i = rows.findIndex((r) => r._id === id);
      if (i !== -1) return { rows, i };
    }
    return null;
  };

  const db = {
    get: async (id) => {
      const hit = locate(id);
      return hit ? hit.rows[hit.i] : null;
    },
    insert: async (name, doc) => {
      const _id = `${name}:${nextId++}`;
      table(name).push({ _id, _creationTime: clock++, ...doc });
      return _id;
    },
    patch: async (id, fields) => {
      const hit = locate(id);
      if (!hit) throw new Error(`patch: no document ${id}`);
      hit.rows[hit.i] = { ...hit.rows[hit.i], ...fields };
    },
    delete: async (id) => {
      const hit = locate(id);
      if (!hit) throw new Error(`delete: no document ${id}`);
      hit.rows.splice(hit.i, 1);
    },
    query: (name) => queryOf(name, []),
  };

  function queryOf(name, preds, sortField, desc = false) {
    const rows = () => {
      const out = table(name).filter((r) => preds.every((p) => p(r)));
      const key = sortField ?? '_creationTime';
      out.sort((a, b) => (field(a, key) ?? 0) - (field(b, key) ?? 0));
      return desc ? out.reverse() : out;
    };
    return {
      withIndex: (_index, build) => {
        const next = [...preds];
        let rangeField;
        const q = {
          eq: (f, v) => (next.push((r) => field(r, f) === v), q),
          gt: (f, v) => ((rangeField = f), next.push((r) => field(r, f) > v), q),
          gte: (f, v) => ((rangeField = f), next.push((r) => field(r, f) >= v), q),
          lt: (f, v) => ((rangeField = f), next.push((r) => field(r, f) < v), q),
          lte: (f, v) => ((rangeField = f), next.push((r) => field(r, f) <= v), q),
        };
        build?.(q);
        const guess = ['timestamp', 'hour'].find((f) => table(name).some((r) => f in r));
        return queryOf(name, next, rangeField ?? guess, desc);
      },
      order: (dir) => queryOf(name, preds, sortField, dir === 'desc'),
      take: async (n) => rows().slice(0, n),
      first: async () => rows()[0] ?? null,
      collect: async () => rows(),
      unique: async () => {
        const hits = rows();
        if (hits.length > 1) throw new Error(`unique: ${hits.length} rows in ${name}`);
        return hits[0] ?? null;
      },
      paginate: async ({ cursor, numItems }) => {
        const all = rows();
        const start = cursor ? Number(cursor) : 0;
        const end = start + numItems;
        return { page: all.slice(start, end), isDone: end >= all.length, continueCursor: String(end) };
      },
    };
  }

  for (const [name, docs] of Object.entries(seed)) {
    for (const doc of docs) {
      const _id = doc._id ?? `${name}:${nextId++}`;
      table(name).push({ _creationTime: clock++, ...doc, _id });
    }
  }
  return { db, tables, table };
}
