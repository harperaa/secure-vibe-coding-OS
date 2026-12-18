# Clerk dev-instance gotchas for seeded demo users

Two Clerk protections block the old site's demo accounts on a fresh dev instance:

1. **Breached-password check (HIBP).** Demo passwords are usually simple and public, so Clerk rejects them as compromised when you create the user or when the user signs in.
2. **New-device / client-trust verification.** When a password sign-in comes from a device Clerk hasn't seen, Clerk can require an extra email code. Seeded demo users have no inbox you control, so the login demo box stops working, and so does every automated test that logs in.

**Production keeps every protection on.** Everything below applies to the **development instance only**.

## The guard — `sk_test_` only, never print the key

Every seed or config script starts with this check. It reads the key from the environment (Doppler / `.env.local`), checks only the prefix, and prints only a verdict:

```js
// scripts/port/require-dev-clerk.mjs (skeleton)
const key = process.env.CLERK_SECRET_KEY ?? '';
if (!key.startsWith('sk_test_')) {
  console.error('REFUSED: CLERK_SECRET_KEY is not a development key. Demo seeding runs on the dev instance only.');
  process.exit(1);
}
console.log('OK: development Clerk key');
```

Run it by path: `doppler run -- node scripts/port/seed-demo-users.mjs` (the seed script imports the guard first). Never `echo` the key, never log request headers, never write it into evidence.

## 1. HIBP — use the API, no dashboard change

Create demo users through the Clerk Backend API with password checks skipped for those users only:

```js
// in scripts/port/seed-demo-users.mjs, after the guard
import { createClerkClient } from '@clerk/backend';
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
for (const u of demoUsersFromEnv()) {            // emails + passwords from Doppler/.env.local
  await clerk.users.createUser({
    emailAddress: [u.email],
    password: u.password,
    skipPasswordChecks: true,                     // skips strength + breached checks for this user
  });
  console.log(`seeded ${u.label}`);               // label only, never the password
}
```

If sign-in (not creation) is still rejected as breached, the dev instance needs the dashboard step below.

## 2. Client trust / new-device code — test addresses first

Prefer Clerk's **test email addresses** on the dev instance: any address with the `+clerk_test` subaddress (e.g. `demo+clerk_test@example.com`) accepts the fixed verification code `424242` and sends no email. Seed demo users with such addresses, and the new-device step can be completed by tests and by people using the demo box. For Playwright logins, also use Clerk testing tokens (`@clerk/testing`, see the `clerk-testing` skill).

If the demo login must have no extra step at all (parity with the old one-step login), use the dashboard step.

## Dashboard step (DEV instance only)

When no API change is possible:

1. Open the Clerk Dashboard and switch the instance selector to **Development**. Confirm the header says Development before changing anything.
2. **Breached passwords:** *Configure → User & authentication → Password* → turn off the setting that rejects compromised (breached) passwords.
3. **New-device verification:** *Configure → Attack protection* → turn off **Client Trust** (the "verify sign-ins from new devices" protection).
4. Save. Re-run the demo login once to confirm.
5. Record in the plan: date, instance = Development, settings changed. Add a DEVIATIONS.md note that production keeps both on.

Dashboard labels move between Clerk releases; if a label differs, search the dashboard for "compromised" / "breached" and "Client Trust". Never apply these to the Production instance — `/deploy-to-prod` assumes they are on.

## Checklist

- [ ] Every seed/config script runs the `sk_test_` guard first.
- [ ] No key, password or token printed or written to evidence.
- [ ] Demo users seeded with `skipPasswordChecks` (and `+clerk_test` addresses where client trust applies).
- [ ] Any dashboard change made on **Development** only and recorded in the plan.
- [ ] Production instance untouched.
