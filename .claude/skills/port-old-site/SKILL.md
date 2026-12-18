---
name: port-old-site-playbooks
description: Playbooks for /port-old-site — visual parity (Playwright + pixelmatch, desktop and mobile, ≤1% diff), the two-site attack suite (one script, TARGET=old|new, EXPLOITED vs BLOCKED per challenge, leak-hunt), the old-vs-new security scorecard, the port-and-strip rule for leaky routes, and the DEVIATIONS.md template. Use while running /port-old-site, or when porting a deliberately vulnerable or legacy site onto Secure Vibe Coding OS.
---

# Port-old-site playbooks

`/port-old-site` (`.claude/commands/port-old-site.md`) drives the port phase by phase. This skill holds the reference material it points to. Read the matching file when you reach its phase; don't load them all up front.

| File | Phase | What it gives you |
|---|---|---|
| [references/port-and-strip.md](references/port-and-strip.md) | 0.4, 7 | The decision rule: PORT, PORT-AND-STRIP or UNPORTED for every old route |
| [references/parity.md](references/parity.md) | 4 | Playwright + pixelmatch harness design, masking, evidence gallery |
| [references/attack-suite.md](references/attack-suite.md) | 5 | One-script, two-target attack suite and the leak-hunt test |
| [references/scorecard.md](references/scorecard.md) | 6 | `docs/port/SCORECARD.md` template |
| [references/deviations-template.md](references/deviations-template.md) | 8 | `docs/port/DEVIATIONS.md` template |

Past run: `.claude/skills/lessons/port-old-site-realsec/SKILL.md` (what worked, what failed).

## The model in one screen

1. **Independent clone.** New project dir from the latest OS; `origin` = new private repo; `upstream` push disabled. The old site is a gitignored, localhost-only reference clone in `.old-site/`.
2. **`/install`** with Doppler and minimal modules.
3. **Layers, one commit each:** data (Convex) → shell/homepage → auth + profile → admin views → core user flows → remaining pages.
4. **Parity** at desktop and mobile, ≤1% diff, masked, with a gallery.
5. **Attack suite:** one script, `TARGET` picks the site; old = EXPLOITED, new = BLOCKED.
6. **`/security-assessment`**: fix medium+, write the scorecard.
7. **Port-and-strip** audit.
8. **DEVIATIONS.md**: security-positive deviations + branding.
9. **Bonus checks** with shipped tools only (`scripts/pq-check.mjs`).
10. **Local gate → one push → CI → `/deploy-to-dev`.** After CI is green, run /deploy-to-dev as it works today (the dev-keyed Vercel project with dev Clerk/Convex/Doppler keys). Never deploy a port to the real production site, production keys or a production domain; /deploy-to-prod is out of scope for a port and needs the owner. (Final CI/deploy specifics: pending.)

## Shared conventions used by every playbook

- **Docs, not template code.** These files describe the harness and give skeletons. The runnable versions are written into the *new project* (e.g. `tests/port/`, `scripts/port/`), not into the template.
- **Paths in the new project:**
  - `.old-site/` — reference clone (gitignored, lint/type-check excluded, `.vercelignore`d)
  - `tests/port/parity.spec.ts`, `tests/port/attack-suite.spec.ts`, `tests/port/leak-hunt.spec.ts`
  - `scripts/port/*.mjs|sh` — helpers run by path (start old site, seed data, build gallery)
  - `docs/port/SCORECARD.md`, `docs/port/DEVIATIONS.md`, `docs/port/roadmap/` (challenge writeups; the only place flags may appear)
  - `test-results/port/` — gitignored evidence (screenshots, diffs, attack JSON, gallery)
- **Localhost guard.** Any code that can hit the old site calls an `assertLocalhost(url)` that throws unless the hostname is `localhost`, `127.0.0.1` or `::1`.
- **No secrets in output.** Scripts print verdicts (`OK: dev key`) never values. Evidence files and PR bodies never contain keys, tokens, passwords, IPs, user names or home paths. Flag values may appear only in `docs/port/` and in gitignored `test-results/`.
