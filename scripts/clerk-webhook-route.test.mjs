/**
 * The Clerk webhook route (convex/http.ts) and the writes it drives.
 *
 * The route is the only unauthenticated path that changes the users and
 * paymentAttempts tables, so it must refuse anything not signed with
 * CLERK_WEBHOOK_SECRET (including when the secret is unset), dispatch each
 * event type to the right internal mutation, and those mutations must be safe
 * under Clerk's at-least-once delivery: a retried paymentAttempt.updated or
 * user.updated updates the existing row instead of adding a second one.
 *
 * convex/http.ts, convex/users.ts and convex/paymentAttempts.ts are transpiled
 * and run against the in-memory database in scripts/lib/convex-fake.mjs.
 * Webhooks are signed locally with svix and a synthetic secret; no network.
 */
import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { Webhook } from "svix";
import { fakeDb, loadConvexModule } from "./lib/convex-fake.mjs";

const clerkWebhook = await import("../convex/lib/clerkWebhook.ts");
const paymentAttemptTypes = await import("../convex/paymentAttemptTypes.ts");

const users = loadConvexModule("convex/users.ts");
const paymentAttempts = loadConvexModule("convex/paymentAttempts.ts", {
  "./paymentAttemptTypes": paymentAttemptTypes,
});

const internal = {
  users: { upsertFromClerk: users.upsertFromClerk, deleteFromClerk: users.deleteFromClerk },
  paymentAttempts: { savePaymentAttempt: paymentAttempts.savePaymentAttempt },
};

// convex/http.ts registers its route on an httpRouter; capture it.
const routes = [];
loadConvexModule("convex/http.ts", {
  "./_generated/api": { internal },
  "./lib/clerkWebhook": clerkWebhook,
  "./paymentAttemptTypes": paymentAttemptTypes,
  "convex/server": { httpRouter: () => ({ route: (r) => void routes.push(r) }) },
});
const route = routes.find((r) => r.path === "/clerk-users-webhook");

// Synthetic signing secret, generated for this test only.
const SECRET = "whsec_" + Buffer.from("synthetic-route-secret-32-bytes!").toString("base64");

function signedRequest(event, secret = SECRET) {
  const body = JSON.stringify(event);
  const id = "msg_route_test";
  const ts = new Date();
  return new Request("https://example.convex.site/clerk-users-webhook", {
    method: "POST",
    body,
    headers: {
      "svix-id": id,
      "svix-timestamp": String(Math.floor(ts.getTime() / 1000)),
      "svix-signature": new Webhook(secret).sign(id, ts, body),
    },
  });
}

/** An action ctx whose runMutation runs the real handler against `db`. */
function actionCtx(seed) {
  const store = fakeDb(seed);
  const calls = [];
  const ctx = {
    runMutation: async (fn, args) => {
      calls.push({ fn, args });
      return fn.handler({ db: store.db }, args);
    },
  };
  return { ctx, calls, ...store };
}

const send = (ctx, request) => route.handler(ctx, request);

const userEvent = (type, overrides = {}) => ({
  type,
  data: {
    id: "user_42",
    first_name: "Ada",
    last_name: "Lovelace",
    primary_email_address_id: "idn_1",
    email_addresses: [
      { id: "idn_0", email_address: "old@example.com" },
      { id: "idn_1", email_address: "ada@example.com" },
    ],
    ...overrides,
  },
});

const money = (amount) => ({
  amount,
  amount_formatted: (amount / 100).toFixed(2),
  currency: "USD",
  currency_symbol: "$",
});

function paymentEvent(overrides = {}) {
  return {
    type: "paymentAttempt.updated",
    data: {
      billing_date: 1764000000000,
      charge_type: "recurring",
      created_at: 1764000000001,
      invoice_id: "inv_1",
      payment_id: "pay_1",
      statement_id: "stmt_1",
      status: "pending",
      updated_at: 1764000000004,
      payer: { email: "ada@example.com", first_name: "Ada", last_name: "Lovelace", user_id: "user_42" },
      payment_source: { card_type: "visa", last4: "4242" },
      subscription_items: [],
      totals: { grand_total: money(1900), subtotal: money(1900), tax_total: money(0) },
      ...overrides,
    },
  };
}

process.env.CLERK_WEBHOOK_SECRET = SECRET;

afterEach(() => {
  process.env.CLERK_WEBHOOK_SECRET = SECRET;
  mock.restoreAll();
});

const quiet = () => {
  mock.method(console, "error", () => {});
  mock.method(console, "log", () => {});
  mock.method(console, "warn", () => {});
};

// ---------------------------------------------------------------------------
// Signature gate
// ---------------------------------------------------------------------------

test("the route is a POST on /clerk-users-webhook", () => {
  assert.equal(route?.method, "POST");
});

test("an unsigned, wrongly signed or tampered webhook gets 400 and changes nothing", async () => {
  quiet();
  const { ctx, calls } = actionCtx();
  const event = userEvent("user.created");

  const unsigned = new Request("https://x/clerk-users-webhook", { method: "POST", body: JSON.stringify(event) });
  assert.equal((await send(ctx, unsigned)).status, 400);

  const otherSecret = "whsec_" + Buffer.from("another-synthetic-secret-32bytes").toString("base64");
  assert.equal((await send(ctx, signedRequest(event, otherSecret))).status, 400);

  const genuine = signedRequest(event);
  const tampered = new Request(genuine.url, {
    method: "POST",
    headers: genuine.headers,
    body: JSON.stringify(userEvent("user.created", { email_addresses: [], first_name: "Mallory" })),
  });
  assert.equal((await send(ctx, tampered)).status, 400);

  assert.deepEqual(calls, []);
});

test("with CLERK_WEBHOOK_SECRET unset every webhook is refused", async () => {
  quiet();
  delete process.env.CLERK_WEBHOOK_SECRET;
  const { ctx, calls } = actionCtx();
  assert.equal((await send(ctx, signedRequest(userEvent("user.created")))).status, 400);
  assert.deepEqual(calls, []);
});

// ---------------------------------------------------------------------------
// User sync
// ---------------------------------------------------------------------------

test("user.created stores the user with the primary email; user.updated updates the same row", async () => {
  const { ctx, table } = actionCtx();
  assert.equal((await send(ctx, signedRequest(userEvent("user.created")))).status, 200);
  assert.equal(table("users").length, 1);
  assert.equal(table("users")[0].externalId, "user_42");
  assert.equal(table("users")[0].email, "ada@example.com");
  assert.equal(table("users")[0].name, "Ada Lovelace");

  const updated = userEvent("user.updated", { primary_email_address_id: "idn_0", last_name: null });
  assert.equal((await send(ctx, signedRequest(updated))).status, 200);
  assert.equal(table("users").length, 1);
  assert.equal(table("users")[0].email, "old@example.com");
  assert.equal(table("users")[0].name, "Ada");

  // A redelivered user.created does not duplicate the user.
  assert.equal((await send(ctx, signedRequest(userEvent("user.created")))).status, 200);
  assert.equal(table("users").length, 1);
});

test("user.deleted erases only that user, and a delete for an unknown user is a no-op", async () => {
  quiet();
  const { ctx, table } = actionCtx({
    users: [
      { name: "Ada", externalId: "user_42", email: "ada@example.com" },
      { name: "Bob", externalId: "user_7", email: "bob@example.com" },
    ],
  });
  const del = (id) => send(ctx, signedRequest({ type: "user.deleted", data: { id, deleted: true } }));

  assert.equal((await del("user_42")).status, 200);
  assert.deepEqual(table("users").map((u) => u.externalId), ["user_7"]);

  assert.equal((await del("user_missing")).status, 200);
  assert.deepEqual(table("users").map((u) => u.externalId), ["user_7"]);
  assert.match(console.warn.mock.calls[0].arguments[0], /user_missing/);
});

test("an event type the route does not handle is acknowledged without any write", async () => {
  quiet();
  const { ctx, calls } = actionCtx();
  const res = await send(ctx, signedRequest({ type: "session.created", data: { id: "sess_1" } }));
  assert.equal(res.status, 200);
  assert.deepEqual(calls, []);
});

// ---------------------------------------------------------------------------
// Payment attempts
// ---------------------------------------------------------------------------

test("paymentAttempt.updated stores the mapped attempt linked to the paying user", async () => {
  const { ctx, calls, table } = actionCtx({
    users: [{ _id: "users:ada", name: "Ada", externalId: "user_42", email: "ada@example.com" }],
  });
  assert.equal((await send(ctx, signedRequest(paymentEvent()))).status, 200);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].fn, paymentAttempts.savePaymentAttempt);
  assert.deepEqual(
    calls[0].args.paymentAttemptData,
    paymentAttemptTypes.transformWebhookData(paymentEvent().data)
  );
  const [row] = table("paymentAttempts");
  assert.equal(row.payment_id, "pay_1");
  assert.equal(row.status, "pending");
  assert.equal(row.userId, "users:ada");
  assert.equal(row.totals.grand_total.amount, 1900);
});

test("a payment from a payer with no users row is still recorded, unlinked", async () => {
  const { ctx, table } = actionCtx();
  assert.equal((await send(ctx, signedRequest(paymentEvent()))).status, 200);
  assert.equal(table("paymentAttempts").length, 1);
  assert.equal(table("paymentAttempts")[0].userId, undefined);
});

test("repeated paymentAttempt.updated for one payment_id updates a single row", async () => {
  const { ctx, table } = actionCtx({
    users: [{ _id: "users:ada", name: "Ada", externalId: "user_42", email: "ada@example.com" }],
  });
  await send(ctx, signedRequest(paymentEvent()));
  await send(ctx, signedRequest(paymentEvent({ status: "paid", paid_at: 1764000000500 })));
  await send(ctx, signedRequest(paymentEvent({ status: "paid", paid_at: 1764000000500 }))); // redelivery

  assert.equal(table("paymentAttempts").length, 1);
  assert.equal(table("paymentAttempts")[0].status, "paid");
  assert.equal(table("paymentAttempts")[0].paid_at, 1764000000500);

  await send(ctx, signedRequest(paymentEvent({ payment_id: "pay_2", status: "failed" })));
  assert.deepEqual(
    table("paymentAttempts").map((p) => [p.payment_id, p.status]),
    [
      ["pay_1", "paid"],
      ["pay_2", "failed"],
    ]
  );
});
