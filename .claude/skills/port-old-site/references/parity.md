# Parity — Playwright + pixelmatch, desktop and mobile, ≤1% diff

Goal: every ported page **and state** renders within **1% pixel difference** of the old site at **both** desktop and mobile widths, with the only intended deviation (branding) masked and listed.

This file describes the harness. Write the runnable version into the new project as `tests/port/parity.spec.ts` plus `scripts/port/parity-gallery.mjs`. Dev dependencies: `@playwright/test`, `pixelmatch`, `pngjs` (review with the `dependency-security` skill before adding).

## Setup

| Item | Value |
|---|---|
| Old site | `OLD_BASE_URL`, default `http://localhost:<old port>` — **localhost guard enforced** |
| New site | `NEW_BASE_URL`, default `http://localhost:3000` (`npm run dev:doppler`, or `doppler run -- npm run build && npm start` for the final gate) |
| Viewports | desktop `1440×900`, mobile `390×844` (`deviceScaleFactor: 1` on both sides, so pixels compare 1:1) |
| Threshold | pixelmatch `threshold: 0.1` per pixel; page passes when `diffPixels / (width × height) ≤ 0.01` |
| Data | the same deterministic seed on both sites (same products, prices, users, orders) |

## Stabilize before the shot

Apply identically to both sites:

- `page.clock.setFixedTime(<fixed date>)` so rendered dates match.
- Disable animations and transitions (inject `*{animation:none!important;transition:none!important;caret-color:transparent!important}`).
- `await page.evaluate(() => document.fonts.ready)` and wait for network idle; wait for images (`img.complete`).
- Same browser, same locale and timezone (`locale: 'en-US'`, `timezoneId: 'UTC'`).
- Scrollbars hidden; `fullPage: true`.

## Masking

Masks are painted boxes over regions that are *expected* to differ. Keep a per-site mask map, because selectors differ between the old and new DOM:

```ts
// tests/port/parity.masks.ts (skeleton)
export const MASKS = {
  volatile: { // dates, build id, random IDs, live counters
    old: ['#footer-build', '.order-date'],
    new: ['[data-parity="build-id"]', '[data-parity="date"]'],
  },
  branding: { // the single intended visual deviation: store name / logo
    old: ['.site-logo', '.brand-name'],
    new: ['[data-parity="brand"]'],
  },
};
```

Rules:
- Mask **volatile** regions and the **branding** deviation only. Every other mask is a parity failure you are hiding — fix the page instead.
- Each branding mask must have a matching row in `DEVIATIONS.md`.
- Add `data-parity="..."` attributes in the new site for stable selectors.
- If the two screenshots differ in height by more than 1%, that is a failure (layout drift); don't crop to hide it.

## What to shoot

Build the matrix from the route classification table. For each PORT or PORT-AND-STRIP route, every **state** a user can see:

- logged out / logged in as demo user / logged in as demo admin
- empty / populated (cart empty vs with items; no orders vs orders)
- form validation error state; success state
- mobile nav open
- PORT-AND-STRIP pages: the placeholder state (mask the placeholder only if it differs in footprint, and list it)

Name each case `<route-slug>__<state>__<desktop|mobile>`.

## Test skeleton

```ts
// tests/port/parity.spec.ts (skeleton — adapt in the new project)
import { test, expect } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { assertLocalhost } from './guard';
import { CASES, MASKS } from './parity.cases';

const OLD = assertLocalhost(process.env.OLD_BASE_URL ?? 'http://localhost:8080');
const NEW = process.env.NEW_BASE_URL ?? 'http://localhost:3000';

for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
  for (const c of CASES) {
    test(`${c.id}__${vp.name}`, async ({ browser }) => {
      const shot = async (base: string, side: 'old' | 'new') => {
        const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
        await stabilize(page);
        await c.setup?.(page, side);            // log in, add to cart, open nav…
        await page.goto(base + c.path);
        await settle(page);
        const masks = [...MASKS.volatile[side], ...MASKS.branding[side]].map((s) => page.locator(s));
        const buf = await page.screenshot({ fullPage: true, mask: masks, maskColor: '#ff00ff' });
        await page.close();
        return PNG.sync.read(buf);
      };
      const a = await shot(OLD, 'old');
      const b = await shot(NEW, 'new');
      expect(Math.abs(a.height - b.height) / a.height).toBeLessThanOrEqual(0.01);
      const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
      const diff = new PNG({ width: w, height: h });
      const n = pixelmatch(crop(a, w, h), crop(b, w, h), diff.data, w, h, { threshold: 0.1 });
      const ratio = n / (w * h);
      await saveEvidence(c.id, vp.name, a, b, diff, ratio); // → test-results/port/parity/
      expect(ratio).toBeLessThanOrEqual(0.01);
    });
  }
}
```

## Evidence gallery

`scripts/port/parity-gallery.mjs` reads `test-results/port/parity/*.json` and writes `test-results/port/parity/index.html`: one row per case with **old | new | diff** thumbnails, the diff percentage, PASS/FAIL, and the masks applied. Keep it gitignored. For the PR, attach a handful of representative triplets plus the summary table (case, desktop %, mobile %).

## Commands (record the final ones in the plan)

```bash
OLD_BASE_URL=http://localhost:8080 NEW_BASE_URL=http://localhost:3000 npx playwright test tests/port/parity.spec.ts
node scripts/port/parity-gallery.mjs
```

## Done when

- Every case ≤1% at **both** widths.
- Every mask is volatile or branding, and branding masks are in DEVIATIONS.md.
- Gallery generated; summary table in the PR.
