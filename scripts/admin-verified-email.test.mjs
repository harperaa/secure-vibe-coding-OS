/**
 * Admin access is granted by matching the signed-in user's email against ADMIN_EMAIL. Before this
 * test, the check ignored whether Clerk had verified that address, so a Clerk user holding the
 * admin's address UNVERIFIED (verification not forced at sign-up, or an OAuth provider that does
 * not assert it) became admin. These tests run the real webhook handler and admin checks from
 * convex/users.ts against an in-memory users table.
 *
 * convex/users.ts cannot be imported by node directly (extensionless and type-only imports), so
 * the source is transpiled the same way as in scripts/clerk-user-name.test.mjs.
 */
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function loadUsersModule() {
  const source = readFileSync(join(here, "..", "convex/users.ts"), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const passthrough = (def) => def;
  const stubs = {
    "./_generated/server": { internalMutation: passthrough, mutation: passthrough, query: passthrough },
  };
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (id) => stubs[id] ?? require(id),
    mod,
    mod.exports,
  );
  return mod.exports;
}

const users = loadUsersModule();

/** A ctx with an in-memory users table, signed in as `identity` (or signed out when null). */
function fakeCtx(identity, rows = []) {
  return {
    rows,
    auth: { getUserIdentity: async () => identity },
    db: {
      query: () => ({
        withIndex: (_name, build) => {
          let field, value;
          build({ eq: (f, v) => ((field = f), (value = v)) });
          return { unique: async () => rows.find((r) => r[field] === value) ?? null };
        },
      }),
      insert: async (_table, doc) => {
        const row = { _id: `id_${rows.length}`, ...doc };
        rows.push(row);
        return row._id;
      },
      patch: async (id, fields) => Object.assign(rows.find((r) => r._id === id), fields),
      get: async (id) => rows.find((r) => r._id === id) ?? null,
    },
  };
}

/** Clerk user.created / user.updated payload with one primary email. */
function clerkUser(email, status, updatedAt = 1000) {
  return {
    id: "user_1",
    updated_at: updatedAt,
    first_name: "Ada",
    last_name: null,
    email_addresses: [
      { id: "idn_1", email_address: email, verification: status ? { status, strategy: "email_code" } : null },
    ],
    primary_email_address_id: "idn_1",
  };
}

/** Runs the webhook upsert, then both admin checks as that user. */
async function adminAfterWebhook(data) {
  const ctx = fakeCtx({ subject: data.id });
  await users.upsertFromClerk.handler(ctx, { data });
  return {
    row: ctx.rows[0],
    query: await users.isCurrentUserAdmin(ctx),
    mutation: await users.isCurrentUserAdminMutation(ctx),
  };
}

// node --test runs each file in its own process, so this does not leak.
process.env.ADMIN_EMAIL = "admin@example.com";
afterEach(() => {
  process.env.ADMIN_EMAIL = "admin@example.com";
});

test("unverified primary email equal to ADMIN_EMAIL is not admin", async () => {
  const r = await adminAfterWebhook(clerkUser("admin@example.com", "unverified"));
  assert.equal(r.row.emailVerified, false);
  assert.equal(r.query, false);
  assert.equal(r.mutation, false);
});

test("primary email with no verification object is not admin", async () => {
  const r = await adminAfterWebhook(clerkUser("admin@example.com", null));
  assert.equal(r.row.emailVerified, false);
  assert.equal(r.query, false);
  assert.equal(r.mutation, false);
});

test("verified primary email equal to ADMIN_EMAIL is admin", async () => {
  const r = await adminAfterWebhook(clerkUser("admin@example.com", "verified"));
  assert.equal(r.row.emailVerified, true);
  assert.equal(r.query, true);
  assert.equal(r.mutation, true);
});

test("case-insensitive match still works for a verified email", async () => {
  process.env.ADMIN_EMAIL = "Admin@Example.com";
  const r = await adminAfterWebhook(clerkUser("ADMIN@example.COM", "verified"));
  assert.equal(r.row.emailVerified, true);
  assert.equal(r.query, true);
  assert.equal(r.mutation, true);
});

test("verified email that is not ADMIN_EMAIL is not admin", async () => {
  const r = await adminAfterWebhook(clerkUser("someone@example.com", "verified"));
  assert.equal(r.row.emailVerified, true);
  assert.equal(r.query, false);
  assert.equal(r.mutation, false);
});

test("missing primary email is not admin and is stored as not verified", async () => {
  const r = await adminAfterWebhook({
    id: "user_1", first_name: "Ada", last_name: null,
    email_addresses: [], primary_email_address_id: null,
  });
  assert.equal(r.row.email, undefined);
  assert.equal(r.row.emailVerified, false);
  assert.equal(r.query, false);
  assert.equal(r.mutation, false);
});

test("a later user.updated with the address verified grants admin", async () => {
  const ctx = fakeCtx({ subject: "user_1" });
  await users.upsertFromClerk.handler(ctx, { data: clerkUser("admin@example.com", "unverified", 1000) });
  assert.equal(await users.isCurrentUserAdmin(ctx), false);
  await users.upsertFromClerk.handler(ctx, { data: clerkUser("admin@example.com", "verified", 2000) });
  assert.equal(ctx.rows.length, 1);
  assert.equal(await users.isCurrentUserAdmin(ctx), true);
});

test("a stale unverified snapshot delivered late does not revoke a verified admin", async () => {
  const ctx = fakeCtx({ subject: "user_1" });
  await users.upsertFromClerk.handler(ctx, { data: clerkUser("admin@example.com", "verified", 2000) });
  await users.upsertFromClerk.handler(ctx, { data: clerkUser("admin@example.com", "unverified", 1000) });
  assert.equal(ctx.rows[0].emailVerified, true);
  assert.equal(ctx.rows[0].clerkUpdatedAt, 2000);
  assert.equal(await users.isCurrentUserAdmin(ctx), true);
  assert.equal(await users.isCurrentUserAdminMutation(ctx), true);
});

test("a newer unverified snapshot does replace a verified one", async () => {
  const ctx = fakeCtx({ subject: "user_1" });
  await users.upsertFromClerk.handler(ctx, { data: clerkUser("admin@example.com", "verified", 1000) });
  await users.upsertFromClerk.handler(ctx, { data: clerkUser("admin@example.com", "unverified", 2000) });
  assert.equal(ctx.rows[0].emailVerified, false);
  assert.equal(await users.isCurrentUserAdmin(ctx), false);
});

test("auto-created row from a token without email_verified: true is not admin", async () => {
  for (const emailVerified of [undefined, false]) {
    const ctx = fakeCtx({ subject: "user_1", email: "admin@example.com", emailVerified });
    const row = await users.getCurrentUserOrThrowForMutation(ctx);
    assert.equal(row.emailVerified, false);
    assert.equal(await users.isCurrentUserAdminMutation(ctx), false);
  }
});

test("row written before emailVerified existed keeps admin (no silent lockout)", async (t) => {
  t.mock.method(console, "warn", () => {});
  const ctx = fakeCtx({ subject: "user_1" }, [
    { _id: "id_0", name: "Admin", externalId: "user_1", email: "admin@example.com" },
  ]);
  assert.equal(await users.isCurrentUserAdmin(ctx), true);
  assert.equal(await users.isCurrentUserAdminMutation(ctx), true);
  assert.equal(console.warn.mock.callCount(), 2);
});

test("signed out is not admin", async () => {
  const ctx = fakeCtx(null);
  assert.equal(await users.isCurrentUserAdmin(ctx), false);
  assert.equal(await users.isCurrentUserAdminMutation(ctx), false);
});

test("ADMIN_EMAIL unset still throws", async () => {
  delete process.env.ADMIN_EMAIL;
  const ctx = fakeCtx({ subject: "user_1" });
  await assert.rejects(users.isCurrentUserAdmin(ctx), /ADMIN_EMAIL environment variable is not configured/);
  await assert.rejects(users.isCurrentUserAdminMutation(ctx), /ADMIN_EMAIL environment variable is not configured/);
});
