/**
 * Who may read and write the security log.
 *
 * convex/security.ts is the only door to the security events: the dashboard
 * queries and the read/unread mutations must be admin-only, the public
 * logSecurityViolation mutation must refuse any caller without the shared
 * SECURITY_LOG_KEY (and refuse everyone when the key is unset), and retention
 * must delete only expired rows. The admin decision itself lives in
 * convex/users.ts (ADMIN_EMAIL compared with the stored user's email).
 *
 * The real modules are transpiled and run against the in-memory database in
 * scripts/lib/convex-fake.mjs; the security logger is the installed runtime.
 */
import { test, mock, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { fakeDb, loadConvexModule } from "./lib/convex-fake.mjs";

const securityLogger = await import("../convex/lib/securityLogger.ts");
const users = loadConvexModule("convex/users.ts");
const internal = {
  security: { pruneExpiredSecurityEvents: "prune", rebuildSecurityEventCounts: "rebuild" },
};
const security = loadConvexModule("convex/security.ts", {
  "./users": users,
  "./lib/securityLogger": securityLogger,
  "./_generated/api": { internal },
  "./_generated/dataModel": {},
});

const NOW = Date.UTC(2026, 11, 10, 12, 30);
const DAY = 24 * 60 * 60 * 1000;
const ADMIN = { _id: "users:admin", name: "Ada Admin", externalId: "user_admin", email: "Admin@Example.com" };
const MEMBER = { _id: "users:member", name: "Mo Member", externalId: "user_member", email: "mo@example.com" };
const NO_EMAIL = { _id: "users:noemail", name: "Nell", externalId: "user_noemail" };
const LOG_KEY = "test-only-security-log-key-0123456789";

/** ctx for a caller signed in as `externalId` (or anonymous when undefined). */
function makeCtx(externalId, seed = {}) {
  const { db, tables, table } = fakeDb({ users: [ADMIN, MEMBER, NO_EMAIL], ...seed });
  const scheduled = [];
  return {
    db,
    tables,
    table,
    scheduled,
    auth: { getUserIdentity: async () => (externalId ? { subject: externalId } : null) },
    scheduler: { runAfter: async (delay, fn, args) => void scheduled.push({ delay, fn, args }) },
  };
}

const asAdmin = (seed) => makeCtx("user_admin", seed);
const asMember = (seed) => makeCtx("user_member", seed);
const anonymous = (seed) => makeCtx(undefined, seed);

/** Writes an event the way the app does, so the hourly counters stay in step. */
async function logEvent(ctx, overrides = {}) {
  const { userId, eventType = "rate_limit_exceeded", severity = "medium", metadata = { endpoint: "/api/x" } } =
    overrides;
  return securityLogger.logSecurity(ctx, userId, eventType, severity, metadata);
}

const page = { numItems: 50, cursor: null };

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  process.env.ADMIN_EMAIL = "admin@example.com";
  process.env.SECURITY_LOG_KEY = LOG_KEY;
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
});

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
  delete process.env.ADMIN_EMAIL;
  delete process.env.SECURITY_LOG_KEY;
});

// ---------------------------------------------------------------------------
// Admin decision (convex/users.ts)
// ---------------------------------------------------------------------------

test("checkIsAdmin: only the user whose stored email matches ADMIN_EMAIL, case-insensitively", async () => {
  assert.equal(await users.checkIsAdmin.handler(asAdmin(), {}), true);
  assert.equal(await users.checkIsAdmin.handler(asMember(), {}), false);
  assert.equal(await users.checkIsAdmin.handler(anonymous(), {}), false);
  assert.equal(await users.checkIsAdmin.handler(makeCtx("user_noemail"), {}), false);
  // Signed in with Clerk but never synced to the users table: not an admin.
  assert.equal(await users.checkIsAdmin.handler(makeCtx("user_unknown"), {}), false);
});

test("the mutation-side admin check agrees with the query-side one", async () => {
  for (const [ctx, expected] of [
    [asAdmin(), true],
    [asMember(), false],
    [anonymous(), false],
    [makeCtx("user_noemail"), false],
    [makeCtx("user_unknown"), false],
  ]) {
    assert.equal(await users.isCurrentUserAdminMutation(ctx), expected);
  }
});

test("without ADMIN_EMAIL the admin checks fail closed by throwing, even for the would-be admin", async () => {
  delete process.env.ADMIN_EMAIL;
  await assert.rejects(users.checkIsAdmin.handler(asAdmin(), {}), /ADMIN_EMAIL/);
  await assert.rejects(users.isCurrentUserAdminMutation(asAdmin()), /ADMIN_EMAIL/);
  await assert.rejects(security.listSecurityEvents.handler(asAdmin(), { paginationOpts: page }), /ADMIN_EMAIL/);
});

test("getCurrentUserOrThrowForMutation creates a missing user once and refuses anonymous callers", async () => {
  const ctx = makeCtx("user_new");
  ctx.auth.getUserIdentity = async () => ({ subject: "user_new", email: "new@example.com" });
  const created = await users.getCurrentUserOrThrowForMutation(ctx);
  assert.equal(created.externalId, "user_new");
  assert.equal(created.email, "new@example.com");
  assert.equal(created.name, "new@example.com");
  const again = await users.getCurrentUserOrThrowForMutation(ctx);
  assert.equal(again._id, created._id);
  assert.equal(ctx.tables.users.length, 4);

  await assert.rejects(users.getCurrentUserOrThrowForMutation(anonymous()), /not authenticated/);
});

// ---------------------------------------------------------------------------
// Dashboard reads and writes are admin-only
// ---------------------------------------------------------------------------

test("listSecurityEvents refuses non-admins and anonymous callers", async () => {
  for (const ctx of [asMember(), anonymous(), makeCtx("user_unknown")]) {
    await logEvent(ctx);
    await assert.rejects(
      security.listSecurityEvents.handler(ctx, { paginationOpts: page }),
      /Admin access required/
    );
  }
});

test("listSecurityEvents gives the admin events newest first, with the triggering user's name", async () => {
  const ctx = asAdmin();
  await logEvent(ctx, { userId: MEMBER._id, eventType: "csrf_validation_failed", severity: "critical" });
  mock.timers.tick(60_000);
  await logEvent(ctx); // anonymous

  const result = await security.listSecurityEvents.handler(ctx, { paginationOpts: page });
  assert.equal(result.page.length, 2);
  assert.deepEqual(
    result.page.map((e) => [e.eventType, e.userName, e.userEmail]),
    [
      ["rate_limit_exceeded", "Anonymous", "N/A"],
      ["csrf_validation_failed", "Mo Member", "mo@example.com"],
    ]
  );
});

test("listSecurityEvents filters by status, severity, type and time range", async () => {
  const ctx = asAdmin();
  const first = await logEvent(ctx, { eventType: "csrf_validation_failed", severity: "critical" });
  mock.timers.tick(DAY);
  await logEvent(ctx, { severity: "low" });
  await security.markEventAsRead.handler(ctx, { eventId: first });

  const list = async (args) =>
    (await security.listSecurityEvents.handler(ctx, { paginationOpts: page, ...args })).page.map(
      (e) => e.eventType
    );
  assert.deepEqual(await list({ status: "closed" }), ["csrf_validation_failed"]);
  assert.deepEqual(await list({ status: "open" }), ["rate_limit_exceeded"]);
  assert.deepEqual(await list({ severity: "critical" }), ["csrf_validation_failed"]);
  assert.deepEqual(await list({ eventType: "rate_limit_exceeded" }), ["rate_limit_exceeded"]);
  assert.deepEqual(await list({ startTime: NOW + 1 }), ["rate_limit_exceeded"]);
  assert.deepEqual(await list({ endTime: NOW }), ["csrf_validation_failed"]);
  assert.deepEqual(await list({ severity: "high" }), []);
});

test("getSecuritySummary returns zeros to non-admins and real totals to the admin", async () => {
  const ctx = asMember();
  await logEvent(ctx, { severity: "critical" });
  await logEvent(ctx, { severity: "critical", eventType: "csrf_validation_failed" });
  await logEvent(ctx, { severity: "low" });

  const hidden = await security.getSecuritySummary.handler(ctx, {});
  assert.equal(hidden.totalEvents, 0);
  assert.equal(hidden.criticalCount, 0);
  assert.deepEqual(hidden.eventTypeBreakdown, {});
  assert.equal(hidden.countsFrom, null);

  ctx.auth.getUserIdentity = async () => ({ subject: "user_admin" });
  const summary = await security.getSecuritySummary.handler(ctx, { startTime: NOW });
  assert.equal(summary.totalEvents, 3);
  assert.equal(summary.unreadCount, 3);
  assert.equal(summary.criticalCount, 2);
  assert.equal(summary.lowCount, 1);
  assert.equal(summary.eventTypeBreakdown.csrf_validation_failed, 1);
  assert.equal(summary.countsFrom, Date.UTC(2026, 11, 10, 12)); // floored to the hour

  const later = await security.getSecuritySummary.handler(ctx, { startTime: NOW + 2 * 60 * 60 * 1000 });
  assert.equal(later.totalEvents, 0);
});

test("markEventAsRead / markEventAsUnread: non-admins are refused and the event is unchanged", async () => {
  const ctx = asMember();
  const id = await logEvent(ctx);
  await assert.rejects(security.markEventAsRead.handler(ctx, { eventId: id }), /Admin access required/);
  await assert.rejects(security.markEventAsUnread.handler(anonymous(), { eventId: id }), /Admin access required/);
  assert.equal((await ctx.db.get(id)).isRead, false);
});

test("markEventAsRead / markEventAsUnread: the admin toggles the event and the unread counter follows", async () => {
  const ctx = asAdmin();
  const id = await logEvent(ctx);
  const unread = async () => (await security.getSecuritySummary.handler(ctx, {})).unreadCount;

  await security.markEventAsRead.handler(ctx, { eventId: id });
  assert.equal((await ctx.db.get(id)).isRead, true);
  assert.equal(await unread(), 0);

  await security.markEventAsUnread.handler(ctx, { eventId: id });
  assert.equal((await ctx.db.get(id)).isRead, false);
  assert.equal(await unread(), 1);

  await ctx.db.delete(id);
  await assert.rejects(security.markEventAsRead.handler(ctx, { eventId: id }), /Event not found/);
});

test("securityLogKeyConfigured tells only the admin whether the key is set", async () => {
  assert.equal(await security.securityLogKeyConfigured.handler(asAdmin(), {}), true);
  delete process.env.SECURITY_LOG_KEY;
  assert.equal(await security.securityLogKeyConfigured.handler(asAdmin(), {}), false);
  assert.equal(await security.securityLogKeyConfigured.handler(asMember(), {}), true);
  assert.equal(await security.securityLogKeyConfigured.handler(anonymous(), {}), true);
});

// ---------------------------------------------------------------------------
// logSecurityViolation: the shared-key-gated public write
// ---------------------------------------------------------------------------

const violation = (key, metadata = { endpoint: "/api/login", ipAddress: "203.0.113.9" }) => ({
  key,
  eventType: "csrf_validation_failed",
  severity: "critical",
  metadata,
});

test("logSecurityViolation refuses every call while SECURITY_LOG_KEY is unset", async () => {
  delete process.env.SECURITY_LOG_KEY;
  const ctx = anonymous();
  for (const key of ["", LOG_KEY, "anything"]) {
    await assert.rejects(security.logSecurityViolation.handler(ctx, violation(key)), /SECURITY_LOG_KEY is not set/);
  }
  assert.equal(ctx.table("securityEvents").length, 0);
});

test("logSecurityViolation refuses a wrong key, including prefixes, extensions and case changes", async () => {
  const ctx = anonymous();
  for (const key of ["", "wrong", LOG_KEY.slice(0, -1), `${LOG_KEY}x`, LOG_KEY.toUpperCase(), ` ${LOG_KEY}`]) {
    await assert.rejects(
      security.logSecurityViolation.handler(ctx, violation(key)),
      /Invalid SECURITY_LOG_KEY/,
      `key ${JSON.stringify(key)} must be refused`
    );
  }
  assert.equal(ctx.table("securityEvents").length, 0);
  assert.equal(ctx.table("securityEventCounts").length, 0);
});

test("logSecurityViolation with the right key stores an anonymous event when nobody is signed in", async () => {
  const ctx = anonymous();
  const id = await security.logSecurityViolation.handler(ctx, violation(LOG_KEY));
  const stored = await ctx.db.get(id);
  assert.equal(stored.userId, undefined);
  assert.equal(stored.eventType, "csrf_validation_failed");
  assert.equal(stored.severity, "critical");
  assert.equal(stored.metadata.endpoint, "/api/login");
  assert.equal(stored.metadata.ipAddress, "203.0.113.9");
  assert.equal(stored.timestamp, NOW);
  assert.equal(stored.isRead, false);
});

test("logSecurityViolation attributes the event to the signed-in caller and defaults the endpoint", async () => {
  const ctx = asMember();
  const id = await security.logSecurityViolation.handler(ctx, violation(LOG_KEY, {}));
  const stored = await ctx.db.get(id);
  assert.equal(stored.userId, MEMBER._id);
  assert.equal(stored.metadata.endpoint, "unknown");
});

// ---------------------------------------------------------------------------
// Retention and counter rebuild
// ---------------------------------------------------------------------------

test("pruneExpiredSecurityEvents deletes only rows older than 90 days and keeps counters exact", async () => {
  const ctx = asAdmin();
  mock.timers.setTime(NOW - 91 * DAY);
  await logEvent(ctx, { eventType: "csrf_validation_failed" });
  mock.timers.setTime(NOW - 89 * DAY);
  await logEvent(ctx);
  mock.timers.setTime(NOW);

  assert.equal(await security.pruneExpiredSecurityEvents.handler(ctx, {}), 1);
  assert.deepEqual(
    ctx.table("securityEvents").map((e) => e.eventType),
    ["rate_limit_exceeded"]
  );
  const summary = await security.getSecuritySummary.handler(ctx, {});
  assert.equal(summary.totalEvents, 1);
  assert.equal(summary.eventTypeBreakdown.csrf_validation_failed, undefined);
  assert.deepEqual(ctx.scheduled, []);
  assert.equal(await security.pruneExpiredSecurityEvents.handler(ctx, {}), 0);
});

test("pruneExpiredSecurityEvents works in batches of 200 and reschedules itself while rows remain", async () => {
  const ctx = asAdmin();
  mock.timers.setTime(NOW - 100 * DAY);
  for (let i = 0; i < 201; i++) await logEvent(ctx);
  mock.timers.setTime(NOW);

  assert.equal(await security.pruneExpiredSecurityEvents.handler(ctx, {}), 200);
  assert.deepEqual(ctx.scheduled, [{ delay: 0, fn: "prune", args: {} }]);
  assert.equal(await security.pruneExpiredSecurityEvents.handler(ctx, {}), 1);
  assert.equal(ctx.scheduled.length, 1);
  assert.equal(ctx.table("securityEvents").length, 0);
});

test("pruneExpiredSecurityEvents skips its run while a counter rebuild is in progress", async () => {
  const ctx = asAdmin({ securityCountsRebuild: [{ runId: "r1", upTo: NOW, startedAt: NOW }] });
  mock.timers.setTime(NOW - 100 * DAY);
  await ctx.db.insert("securityEvents", {
    eventType: "rate_limit_exceeded",
    severity: "low",
    metadata: {},
    timestamp: Date.now(),
    isRead: false,
  });
  mock.timers.setTime(NOW);
  assert.equal(await security.pruneExpiredSecurityEvents.handler(ctx, {}), 0);
  assert.equal(ctx.table("securityEvents").length, 1);
});

test("rebuildSecurityEventCounts reproduces the live counters from the event rows", async () => {
  const ctx = asAdmin();
  await logEvent(ctx, { severity: "critical" });
  const readId = await logEvent(ctx, { eventType: "csrf_validation_failed" });
  await security.markEventAsRead.handler(ctx, { eventId: readId });
  mock.timers.tick(3 * 60 * 60 * 1000);
  await logEvent(ctx, { severity: "low" });

  const live = await security.getSecuritySummary.handler(ctx, {});
  // Corrupt the counters, then rebuild.
  for (const b of [...ctx.table("securityEventCounts")]) await ctx.db.delete(b._id);
  await ctx.db.insert("securityEventCounts", { hour: 0, counts: { bogus: 9 }, unread: 9 });

  await security.rebuildSecurityEventCounts.handler(ctx, {});
  assert.deepEqual(await security.getSecuritySummary.handler(ctx, {}), live);
  assert.equal(ctx.table("securityCountsRebuild").length, 0, "marker removed when done");
});

test("a rebuild chain that has been superseded by a newer run stops without touching counters", async () => {
  const ctx = asAdmin({ securityCountsRebuild: [{ runId: "newer", upTo: NOW, startedAt: NOW }] });
  await logEvent(ctx);
  const before = structuredClone(ctx.table("securityEventCounts"));
  await security.rebuildSecurityEventCounts.handler(ctx, { cursor: null, upTo: NOW, runId: "older" });
  assert.deepEqual(ctx.table("securityEventCounts"), before);
  assert.equal(ctx.table("securityCountsRebuild").length, 1);
  assert.deepEqual(ctx.scheduled, []);
});
