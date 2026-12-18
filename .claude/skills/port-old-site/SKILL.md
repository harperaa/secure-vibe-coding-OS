---
name: port-old-site
description: Playbooks for /port-old-site — visual parity between the old and new site (Playwright screenshots + pixelmatch, desktop and mobile, ≤1% diff, masked volatile regions, screenshot gallery) and running the same security checks against the old and the new site (headers, access control, input validation, rate limiting, secrets/leak scan, /security-assessment). Use while running /port-old-site, or when proving a ported site looks the same and is more secure.
---

# Port-old-site playbooks

`/port-old-site` (`.claude/commands/port-old-site.md`) drives the port. It runs after `/install` and before `/deploy-to-dev`, entirely on the local machine, with one milestone commit per phase on one working branch. This skill holds the two playbooks it points to. Read each when you reach its phase.

| File | When | What it gives you |
|---|---|---|
| [references/parity.md](references/parity.md) | Baseline (old screenshots), then the parity phase | Screenshot matrix, stabilizing, masking, pixel diff, gallery |
| [references/security-testing.md](references/security-testing.md) | Baseline (old site), then the security phase (new site) | The checks to run against both sites and how to report them |

Lessons from earlier ports: `.claude/skills/lessons/port-old-site-local-first/SKILL.md`.

## Shared conventions

- **Helpers are files, run by path.** Write the runnable harness into the *new project* under `scripts/port/` (e.g. `scripts/port/parity.mjs`, `scripts/port/security-checks.mjs`, `scripts/port/gallery.mjs`) and run them with `node scripts/port/<name>.mjs`. No long inline one-liners.
- **Evidence stays local.** Screenshots, diffs and raw reports go to `test-results/port/` (gitignored). Summary tables go into `docs/PORT-PLAN.md`; itemized security findings about the old site stay local.
- **Deviations in one place.** Every deliberate difference (branding, the regenerated hero, each vulnerability fixed instead of ported) is a row in the plan's **Deviations log**. Parity masks and security results point at those rows.
- **The old site is a reference, not part of the repo.** It runs from its own directory on localhost. Hit it only on localhost, or on a live URL with the site owner's permission (who and when in the local `test-results/port/permission.md`; the plan notes only the date). Never copy it into the repo, commit it or deploy it. Helpers that can reach the old site refuse any other host:

  ```js
  // scripts/port/guard.mjs
  export function assertAllowedOld(url, permittedHost) {
    const { protocol, hostname } = new URL(url);
    if (permittedHost) {                                                     // live run: that host, HTTPS only
      if (hostname === permittedHost && protocol === 'https:') return url;
    } else if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {     // local run: loopback only
      return url;
    }
    throw new Error(`Refusing to test ${hostname}: outside this run's scope`);
  }
  ```
  A live run (`OLD_PERMITTED_HOST` set) refuses loopback, so a redirect from the live site can't reach a local service. The guard checks one URL at a time, so run it on every hop before it is requested. In `fetch`, use `{ redirect: 'manual' }` and run `assertAllowedOld` on every `Location`. In Playwright, route every request on the browser context (so popups are covered), block service workers, and follow redirects inside the handler with `route.fetch({ maxRedirects: 0 })`, checking each `Location` before fetching it (see the runner in `references/parity.md`); checking `page.url()` afterwards is too late. Because a live host needs HTTPS on every hop, signed-in checks never send credentials or session cookies in clear text. Use literal `localhost` / `127.0.0.1` / `[::1]` for local runs; anything else must be the one permitted host. For a permitted live host, also resolve it (`dns.promises.lookup(host, { all: true })`) and refuse if any address is private, loopback, link-local (including `169.254.169.254`) or unspecified (`0.0.0.0`, `::`), so the scans can't be pointed at internal services. That check happens once and doesn't stop DNS rebinding, so only accept a host the site owner controls.
- **No secrets in output.** Scripts print verdicts (`PASS: no secret-shaped strings in bundle`), never values. Reports never contain keys, tokens, passwords, IPs, user names or home paths.
