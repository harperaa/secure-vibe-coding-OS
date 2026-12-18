# Parity — screenshots, pixel diff, desktop and mobile, ≤1%

Goal: every ported page **and state** renders within **1% pixel difference** of the old site at **both** desktop and mobile widths. The only differences allowed are masked volatile regions and the rows in the plan's Deviations log.

Write the runnable version into the new project as `scripts/port/parity.mjs` (plus `scripts/port/gallery.mjs`) and run it by path. Dev dependencies: `playwright`, `pixelmatch`, `pngjs` — review them with the `dependency-security` skill before adding.

## Setup

| Item | Value |
|---|---|
| Old site | `OLD_BASE_URL`, e.g. `http://localhost:4000` — guarded by `assertAllowedOld`; shot once with `--baseline`, then read from `test-results/port/parity/old/`. Public asset hosts it needs (fonts, CDNs) go in `OLD_ASSET_HOSTS` only with the user's approval; every other request is blocked |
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

Name each case `<page-slug>__<state>__<desktop|mobile>`. During the baseline, `node scripts/port/parity.mjs --baseline` shoots the old site only and saves the files in `test-results/port/parity/old/`. Every later run compares the new site against those saved files, so a change on the old site after the baseline can't move the reference.

## Runner skeleton

```js
// scripts/port/parity.mjs (skeleton — adapt in the new project)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { assertAllowedOld } from './guard.mjs';
import { CASES, MASKS } from './parity.cases.mjs';

const BASELINE = process.argv.includes('--baseline');      // shoot the old site once and save it
const PERMITTED = process.env.OLD_PERMITTED_HOST;
const OLD = BASELINE ? assertAllowedOld(process.env.OLD_BASE_URL ?? 'http://localhost:4000', PERMITTED) : null;
const NEW = process.env.NEW_BASE_URL ?? 'http://localhost:3000';
const OLD_DIR = 'test-results/port/parity/old';
const VIEWPORTS = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }];

// Public asset hosts (fonts, CDNs) the user approved for the old site, HTTPS only. Anything else is blocked;
// a missing approved host shows up as a parity failure, not as an unchecked request.
const ASSET_HOSTS = (process.env.OLD_ASSET_HOSTS ?? '').split(',').filter(Boolean);
const allowed = (url, nav) => {
  try { assertAllowedOld(url, PERMITTED); return true; } catch {}
  const u = new URL(url);
  return !nav && u.protocol === 'https:' && ASSET_HOSTS.includes(u.hostname);
};

// Old side only: every request (navigation, popup, subresource) and every redirect hop is checked
// BEFORE it is sent. Redirects are followed here, hop by hop, and only the final response is fulfilled.
const guard = (context) => context.route('**/*', async (route) => {
  const req = route.request(), nav = req.isNavigationRequest();
  let url = req.url();
  if (!allowed(url, nav)) return route.abort('blockedbyclient');
  let res = await route.fetch({ maxRedirects: 0 });
  for (let hops = 0; res.status() >= 300 && res.status() < 400 && res.headers()['location']; hops++) {
    url = new URL(res.headers()['location'], url).href;
    if (hops >= 10 || !allowed(url, nav)) return route.abort('blockedbyclient');
    res = await route.fetch({ url, maxRedirects: 0 });
  }
  return route.fulfill({ response: res });
});

const browser = await chromium.launch();
mkdirSync(OLD_DIR, { recursive: true });
let failed = 0;
for (const vp of VIEWPORTS) for (const c of CASES) {
  const shot = async (base, side) => {
    // Service workers are blocked: they could answer or send requests outside the route handler.
    const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    if (side === 'old') await guard(context);  // on the context, so popups are guarded from their first request
    const page = await context.newPage();
    await stabilize(page);
    await c.auth?.(page, side);               // only what must precede navigation (sign-in)
    await page.goto(base + c.path);
    await c.setup?.(page, side);              // page state after navigation: open nav, fill a form…
    await settle(page);
    const mask = [...MASKS.volatile[side], ...MASKS.deviations[side]].map((s) => page.locator(s));
    const png = PNG.sync.read(await page.screenshot({ fullPage: true, mask, maskColor: '#ff00ff' }));
    await context.close();
    return png;
  };
  const oldFile = `${OLD_DIR}/${c.id}__${vp.name}.png`;
  if (BASELINE) { writeFileSync(oldFile, PNG.sync.write(await shot(OLD, 'old'))); continue; }
  const a = PNG.sync.read(readFileSync(oldFile)), b = await shot(NEW, 'new');   // saved baseline vs fresh new
  const drift = Math.abs(a.height - b.height) / a.height;
  const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
  const W = Math.max(a.width, b.width), H = Math.max(a.height, b.height);
  const diff = new PNG({ width: w, height: h });
  const inOverlap = pixelmatch(crop(a, w, h), crop(b, w, h), diff.data, w, h, { threshold: 0.1 });
  const ratio = (inOverlap + (W * H - w * h)) / (W * H);   // pixels outside the overlap count as changed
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
