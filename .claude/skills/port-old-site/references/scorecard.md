# Scorecard template — `docs/port/SCORECARD.md`

One row per challenge in the old site's roadmap, plus the UNPORTED scaffolding rows and the bonus checks. Fill it from the attack-suite evidence (`test-results/port/attack/old|new/*.json`) and the `/security-assessment` report.

Rules:
- **Old** is `EXPLOITED` (with the evidence kind, not the flag value, unless this doc is the designated flag store) or `per roadmap writeup` when the exploit can't run over HTTP.
- **New** is `BLOCKED` with the observed response, or `per roadmap writeup` + the code control when it can't run over HTTP.
- **Control** is a repo path (and function), never a prose claim.
- Every row links its writeup and its test.

```markdown
# Security scorecard: <old site> → <new project>

- **Date:** <YYYY-MM-DD>
- **Attack suite:** `tests/port/attack-suite.spec.ts` (TARGET=old: <n>/<n> exploited · TARGET=new: <n>/<n> blocked)
- **Leak-hunt:** `tests/port/leak-hunt.spec.ts` — source ✅ · bundle ✅ · HTTP ✅
- **/security-assessment:** <date> — critical 0 · high 0 · medium 0 · low <n> (accepted: see plan)

## Challenges

| # | Challenge | Writeup | Old site | New site | Control | Test |
|---|---|---|---|---|---|---|
| C01 | <title> | [C01](roadmap/C01-<slug>.md) | EXPLOITED — <leak kind> | BLOCKED — 404 | `proxy.ts` | `C01 …` |
| C07 | IDOR on order details | [C07](roadmap/C07-<slug>.md) | EXPLOITED — other user's order | BLOCKED — 404 | `convex/orders.ts` `getOrder` identity check | `C07 …` |
| C12 | No login rate limit | [C12](roadmap/C12-<slug>.md) | EXPLOITED — 30/30 accepted | BLOCKED — 429 | `lib/withRateLimit.ts` | `C12 …` |
| C15 | Weak password storage | [C15](roadmap/C15-<slug>.md) | per roadmap writeup | per roadmap writeup — no password hashes stored; Clerk hashes | `convex/schema.ts` (no password field), Clerk | — |

## CTF scaffolding (not ported)

| # | Path | Old site | New site |
|---|---|---|---|
| C03 | `/hints` | EXPLOITED | 404 — exploited-only, not ported |
| C09 | `/.git/` | EXPLOITED | 404 — exploited-only, not ported |

## Bonus checks (shipped OS tooling)

| Check | Tool | Old site | New site |
|---|---|---|---|
| Hybrid PQ key exchange (X25519MLKEM768) | `node scripts/pq-check.mjs` (docs/security/POST-QUANTUM.md) | FAIL — classical (<group>) / no TLS | PASS — X25519MLKEM768 |
| Convex functions have identity checks | `node scripts/check-convex-auth.mjs` | n/a | PASS |
| Dependency audit gate | `node scripts/audit-gate.mjs` | <result> | PASS |

## Deviations

See [DEVIATIONS.md](DEVIATIONS.md).
```
