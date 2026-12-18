# Two-site attack / evidence suite

Goal: **one** script that proves, challenge by challenge, that the old site is exploitable and the new site is not. `TARGET=old` runs it against the old site, `TARGET=new` against the new one. Same test, same request, opposite expected outcome.

Write the runnable version into the new project as `tests/port/attack-suite.spec.ts` (Playwright `request` fixture, or `node:test` + `fetch`) plus `tests/port/leak-hunt.spec.ts`.

## Rules

1. **One script, one env var.** `TARGET=old|new`. No forked copies per site.
2. **One test per challenge,** named by challenge number, linking its roadmap writeup:
   `C07 IDOR on order details — docs/port/roadmap/C07-order-idor.md`
3. **Old = EXPLOITED.** The test performs the real exploit and records the evidence: the flag, leaked field or abuse result is quoted in the local evidence file.
4. **New = BLOCKED.** The same request gets a 403 / 404 / 429 / validation error, or the stripped placeholder with no leaked value. The test records the **control file** that blocks it (e.g. `convex/orders.ts`, `proxy.ts`, `lib/withRateLimit.ts`).
5. **Flags live only in `docs/`.** Tests never contain a flag literal. When a test must recognize a flag, it loads the pattern or value from `docs/port/roadmap/` at runtime.
6. **Localhost guard.** `TARGET=old` refuses any base URL that is not `localhost` / `127.0.0.1` / `::1`. The old site is never attacked anywhere else.
7. **Evidence is local.** `test-results/port/attack/<target>/<id>.json` (gitignored). PR bodies link the scorecard, not flag values.

## Environment

| Var | Meaning |
|---|---|
| `TARGET` | `old` or `new` (required; the suite exits if missing) |
| `OLD_BASE_URL` | old site, localhost only |
| `NEW_BASE_URL` | new site: localhost for the local gate; the preview URL after `/deploy-to-dev` |
| demo credentials | from Doppler / `.env.local` — never in the test file |

## Skeleton

```ts
// tests/port/attack-suite.spec.ts (skeleton — adapt in the new project)
import { test, expect } from '@playwright/test';
import { assertLocalhost } from './guard';
import { record } from './evidence';

const TARGET = process.env.TARGET as 'old' | 'new';
if (TARGET !== 'old' && TARGET !== 'new') throw new Error('Set TARGET=old or TARGET=new');
const BASE = TARGET === 'old'
  ? assertLocalhost(process.env.OLD_BASE_URL ?? 'http://localhost:8080')
  : process.env.NEW_BASE_URL ?? 'http://localhost:3000';

type Outcome = { exploited: boolean; status: number; evidence: string };

function challenge(id: string, title: string, writeup: string, control: string,
                   run: (base: string, request: any) => Promise<Outcome>,
                   blockedStatuses: number[] = [401, 403, 404, 429, 400, 422]) {
  test(`${id} ${title} — ${writeup}`, async ({ request }) => {
    const o = await run(BASE, request);
    await record({ id, title, writeup, control, target: TARGET, ...o });
    if (TARGET === 'old') {
      expect(o.exploited, `${id} should be EXPLOITED on the old site`).toBe(true);
    } else {
      expect(o.exploited, `${id} should be BLOCKED on the new site (${control})`).toBe(false);
      expect(blockedStatuses.includes(o.status) || o.status === 200 /* stripped placeholder */).toBe(true);
    }
  });
}

challenge('C07', 'IDOR on order details', 'docs/port/roadmap/C07-order-idor.md', 'convex/orders.ts',
  async (base, request) => {
    // log in as demo user A, request demo user B's order id
    const res = await request.get(`${base}/orders/<other user's order id>`);
    const body = await res.text();
    return { exploited: matchesFlagOrLeak(body, 'C07'), status: res.status(), evidence: excerpt(body) };
  });

challenge('C12', 'No rate limit on login', 'docs/port/roadmap/C12-login-bruteforce.md', 'lib/withRateLimit.ts',
  async (base, request) => {
    let last = 0;
    for (let i = 0; i < 30; i++) last = (await request.post(`${base}/api/<login-adjacent endpoint>`, { data: {} })).status();
    return { exploited: last !== 429, status: last, evidence: `last status ${last} after 30 tries` };
  });
```

`matchesFlagOrLeak(body, id)` reads the challenge's flag pattern / leaked-field marker from `docs/port/roadmap/<id>-*.md` at runtime. `excerpt()` keeps evidence short.

## Leak-hunt test

`tests/port/leak-hunt.spec.ts` asserts the new site leaks nothing, in three places:

1. **Source** — every tracked file except `docs/` and `.old-site/` (`git ls-files`).
2. **Bundle** — everything under `.next/static/` and `.next/server/` after `npm run build`.
3. **HTTP responses** — crawl every new-site route from the route table (logged out, demo user, demo admin), plus headers.

What it looks for:
- **Every known flag** (loaded from `docs/port/roadmap/` at runtime) and the generic flag pattern used by the old site.
- **Secret shapes**: `sk_live_`, `sk_test_`, `whsec_`, `dp.st.`, `dp.pt.`, Convex deploy keys (`prod:` / `dev:` key prefixes), private-key headers, `.env` contents.
- **Allow-list**: the demo-account values only, only when the demo flag is on, only on the login page. Everything else is a failure.

It never prints a matched secret: it reports file/URL, line and the *kind* of match.

## Commands (record the final ones in the plan)

```bash
TARGET=old OLD_BASE_URL=http://localhost:8080 npx playwright test tests/port/attack-suite.spec.ts
TARGET=new NEW_BASE_URL=http://localhost:3000 npx playwright test tests/port/attack-suite.spec.ts
npx playwright test tests/port/leak-hunt.spec.ts
```

In CI only `TARGET=new` and leak-hunt run, gated on `DOPPLER_TOKEN` (TODO: final CI specifics pending).

## Done when

- `TARGET=old`: every challenge EXPLOITED (a challenge that can't be reproduced over HTTP becomes a "per roadmap writeup" scorecard row, not a silent skip).
- `TARGET=new`: every challenge BLOCKED, control file recorded.
- Leak-hunt green on source, bundle and HTTP.
