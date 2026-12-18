# Parity — screenshots, pixel diff, desktop and mobile, ≤1%

Goal: every ported page **and state** renders within **1% pixel difference** of the old site at **both** desktop and mobile widths. The only differences allowed are masked volatile regions and the rows in the plan's Deviations log.

Write the runnable version into the new project as `scripts/port/parity.mjs` (plus `scripts/port/gallery.mjs`) and run it by path. Dev dependencies: `playwright`, `pixelmatch`, `pngjs` — review them with the `dependency-security` skill before adding.

## Setup

| Item | Value |
|---|---|
| Old site | `OLD_BASE_URL`, e.g. `http://localhost:4000` — guarded by `assertAllowedOld` |
| New site | `NEW_BASE_URL`, default `http://localhost:3000` (`npm run dev:doppler` / `npm run dev`; use the production build for the final gate) |
| Viewports | desktop `1440×900`, mobile `390×844`, `deviceScaleFactor: 1` on both sides |
| Threshold | pixelmatch `threshold: 0.1` per pixel; a case passes when `diffPixels / (width × height) ≤ 0.01` |
| Data | the same content on both sites (same records and timestamps) |

## Stabilize before the shot

Apply identically to both sites:

- Fix the clock (`page.clock.setFixedTime(<date>)`) so rendered dates match.
- Disable animations and transitions (inject `*{animation:none!important;transition:none!important;caret-color:transparent!important}`).
- Wait for fonts (`document.fonts.ready`), network idle and images (`img.complete`).
- Same browser, `locale: 'en-US'`, `timezoneId: 'UTC'`, scrollbars hidden, `fullPage: true`.

## Masking

Masks paint over regions that are *expected* to differ. Keep a per-site map, because selectors differ between the old and new DOM:

```js
// scripts/port/parity.cases.mjs (skeleton)
export const MASKS = {
  volatile: { // dates, build ids, random ids, live counters
    old: ['#footer-build', '.post-date'],
    new: ['[data-parity="build-id"]', '[data-parity="date"]'],
  },
  deviations: { // only what the Deviations log lists, e.g. branding, the regenerated hero
    old: ['.site-logo', '.hero-image'],
    new: ['[data-parity="brand"]', '[data-parity="hero"]'],
  },
};
```

Rules:
- Mask volatile regions and logged deviations only. Any other mask hides a parity bug — fix the page instead.
- Every `deviations` mask has a matching row in the Deviations log.
- Add `data-parity="..."` attributes in the new site for stable selectors.
- A height difference over 1% is a failure (layout drift); don't crop to hide it.

## What to shoot

Build the matrix from the page list in the plan's old-site summary. For each page, every **state** a user can see:

- signed out / signed in as a member / signed in as an admin (where the old site has those roles)
- empty / populated; first page / paginated
- form validation error; success
- mobile nav open

Name each case `<page-slug>__<state>__<desktop|mobile>`. During the baseline, shoot the old site only and keep the files in `test-results/port/parity/old/`.

## Runner skeleton

```js
// scripts/port/parity.mjs (skeleton — adapt in the new project)
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { assertAllowedOld } from './guard.mjs';
import { CASES, MASKS } from './parity.cases.mjs';

const OLD = assertAllowedOld(process.env.OLD_BASE_URL ?? 'http://localhost:4000', process.env.OLD_PERMITTED_HOST);
const NEW = process.env.NEW_BASE_URL ?? 'http://localhost:3000';
const VIEWPORTS = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }];

const browser = await chromium.launch();
let failed = 0;
for (const vp of VIEWPORTS) for (const c of CASES) {
  const shot = async (base, side) => {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC' });
    await stabilize(page);
    await c.setup?.(page, side);              // sign in, open nav, fill a form…
    await page.goto(base + c.path);
    await settle(page);
    const mask = [...MASKS.volatile[side], ...MASKS.deviations[side]].map((s) => page.locator(s));
    const png = PNG.sync.read(await page.screenshot({ fullPage: true, mask, maskColor: '#ff00ff' }));
    await page.close();
    return png;
  };
  const a = await shot(OLD, 'old'), b = await shot(NEW, 'new');
  const drift = Math.abs(a.height - b.height) / a.height;
  const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
  const diff = new PNG({ width: w, height: h });
  const ratio = pixelmatch(crop(a, w, h), crop(b, w, h), diff.data, w, h, { threshold: 0.1 }) / (w * h);
  const pass = drift <= 0.01 && ratio <= 0.01;
  await saveEvidence(c.id, vp.name, a, b, diff, { ratio, drift, pass }); // → test-results/port/parity/
  console.log(`${pass ? 'PASS' : 'FAIL'} ${c.id}__${vp.name} ${(ratio * 100).toFixed(2)}%`);
  if (!pass) failed++;
}
await browser.close();
process.exit(failed ? 1 : 0);
```

## Gallery

`scripts/port/gallery.mjs` reads `test-results/port/parity/*.json` and writes `test-results/port/parity/index.html`: one row per case with **old | new | diff** images, the diff percentage, PASS/FAIL and the masks applied. It stays local. Paste the summary table (page, state, desktop %, mobile %, masks) into the plan's Parity section.

## Done when

- Every case ≤1% at **both** widths, with no height drift over 1%.
- Every mask is volatile or a logged deviation.
- Gallery built; summary table in the plan.
