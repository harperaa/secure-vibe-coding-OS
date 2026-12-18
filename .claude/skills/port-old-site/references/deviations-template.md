# DEVIATIONS.md template — `docs/port/DEVIATIONS.md`

The port aims for parity. Every place the new site *intentionally* differs from the old one is listed here. There are only two kinds:

1. **The branding deviation** — store name / logo. The single intended visual difference; masked in parity.
2. **Security-positive deviations** — the new site is stricter than the old one. Never list a weakening here; a weakening is a defect to fix, or (with explicit owner approval) an entry in the plan's deviations log with a mitigation.

Each row cites the control file and the evidence (parity case, attack-suite test or scorecard row).

```markdown
# Deviations from the old site

Parity target: ≤1% pixel diff at desktop and mobile on every ported page and state.
Everything below is an intentional difference.

## Visual

| # | Where | Old | New | Why | Parity mask |
|---|---|---|---|---|---|
| V1 | Header logo, footer, `<title>` | <old store name> | <new store name> | Branding of the new project | `branding` mask (`[data-parity="brand"]`) |

## Security-positive

| # | Area | Old behavior | New behavior | Control | Evidence |
|---|---|---|---|---|---|
| S1 | Monitoring page at `<old path>` | Readable by anyone | Same path and look; admin-only SIEM view, gated server-side | `app/<path>/page.tsx`, `convex/users.ts` `checkIsAdmin` | attack `C0x`, scorecard row |
| S2 | Admin sign-in | Password only | Admin SSO + MFA | Clerk instance settings, `proxy.ts` | scorecard row |
| S3 | `<leaky page>` | Showed <sensitive field> | Same page; field replaced by "Contact support for details."; auth server-side | `<file>` | attack `C0x`, parity `<case>` |
| S4 | Passwords | Stored by the app | No password hashes stored; Clerk hashes | `convex/schema.ts` | scorecard row |
| S5 | Demo accounts | Always on | Behind the demo flag: on for local/preview, off by default | `<demo flag file>` | — |

## Not ported (CTF scaffolding)

| Path | Reason |
|---|---|
| `/hints` | Pure CTF scaffolding, no legitimate page (port-and-strip rule) |
```
