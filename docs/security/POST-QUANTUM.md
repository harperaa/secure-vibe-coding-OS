# Post-Quantum Cryptography Plan

**Status:** plan, measured 2026-12-15. **Re-measure:** before relying on any row older than 60 days.

## Summary

The threat that matters today is **harvest now, decrypt later (HNDL)**. An attacker records TLS traffic now and decrypts it once a cryptographically relevant quantum computer (or a future classical break) recovers the session keys. Only **key exchange** decides whether recorded traffic stays confidential. The fix is a **hybrid** key exchange such as `X25519MLKEM768`: classical X25519 plus ML-KEM-768 ([FIPS 203](https://csrc.nist.gov/news/2024/postquantum-cryptography-fips-approved)), so the connection stays secure unless *both* are broken.

Measured state of a Secure Vibe Coding OS site on 2026-12-15:

- **Already hybrid PQ:**
  - every browser link to Vercel, Clerk, Convex (including `wss`), Turnstile and Stripe.js/Checkout;
  - every server-side call our code makes from Node 24 (Clerk, Convex, Doppler);
  - the npm registry.

  We changed nothing for this: Vercel and the vendors turned it on, and our Node floor (`>=24.15.0`, OpenSSL 3.5.5) offers it by default.
- **Still classical X25519, vendor-controlled:**
  - `api.stripe.com`, which carries the card entry from Stripe.js and anything a site adds with the Stripe server SDK;
  - all of GitHub's HTTPS hosts (git over HTTPS, `gh`, the API).
- **Classical, under our control:** SSH from macOS to GitHub picks `ecdh-sha2-nistp256` by default; a one-line `~/.ssh/config` change fixes it. macOS `/usr/bin/curl` and Apple Git can't offer hybrid at all. Developer steps: [Post-quantum SSH for GitHub](../../README.md#post-quantum-ssh-for-github).
- **Signatures and tokens** (Clerk RS256 session JWTs, TLS certificates) are not an HNDL problem. They matter only once a quantum attacker exists, and the vendors own them. We track them.
- **Our own crypto** (CSRF HMAC-SHA256, 256-bit random secrets) is symmetric and already PQ-adequate.

## Why key exchange first, signatures later

| Primitive | Quantum risk | When it matters | Our position |
|---|---|---|---|
| Key exchange (ECDHE X25519, RSA kex) | Shor's algorithm recovers session keys | **Now.** Traffic recorded today can be decrypted later | Use hybrid `X25519MLKEM768` on every link |
| Signatures (RSA, ECDSA: TLS certs, JWT RS256, SSH host keys) | Shor's algorithm forges signatures | Only after a cryptographically relevant attacker exists; a recorded signature cannot be forged retroactively | Vendors migrate (ML-DSA, [FIPS 204](https://csrc.nist.gov/news/2024/postquantum-cryptography-fips-approved)); we track |
| Symmetric and hashes (AES-256, HMAC-SHA256, SHA-256) | Grover's algorithm at most halves the security level | Not a practical concern at 256-bit key sizes | No change |

## Claims check (from the video that prompted this)

| Claim | Finding | Source |
|---|---|---|
| "Frontier AI labs found weaknesses in RSA/ECC" | **Unverified: no primary source names RSA or ECC.** Two separate things happened. (1) Anthropic and OpenAI's joint statement (2026-12-05) says their models found weaknesses that "are in the underlying mathematics and have always existed", that they "do not affect NIST's post-quantum standards and they aren't an immediate threat", and moves their own migration to the first half of 2027. It does not name the affected algorithms. (2) Separately, in late November 2026 Anthropic published theoretical results on Module-LWE, the lattice problem behind ML-KEM and ML-DSA. NCSC and Cloudflare say those do not threaten deployed systems. | [Anthropic/OpenAI joint statement](https://www.anthropic.com/news/joint-statement-cryptography) (2026-12-05), [NCSC](https://www.ncsc.gov.uk/news/ncsc-statement-on-recent-post-quantum-cryptography-research) (2026-12-01), [Cloudflare](https://blog.cloudflare.com/pq-is-still-safe/) (2026-12-01) |
| "Industry urged immediate PQ migration" | **True.** ONCD/NSA/CISA joint statement (2026-12-02): speed up PQC readiness, with no "immediate and widespread threat". Industry joint statement from Amazon, Anthropic, Apple, Cloudflare, Google, Meta, Microsoft, OpenAI and Oracle: "accelerate the migration as soon as possible". NIST: a more aggressive deprecation timeline is coming "soon". | [CISA](https://www.cisa.gov/news-events/news/joint-statement-recent-advances-cryptographic-and-cybersecurity-capabilities), [industry statement](https://www.anthropic.com/news/joint-statement-post-quantum-cryptography), [NIST pqc-forum](https://groups.google.com/a/list.nist.gov/g/pqc-forum/c/Aq0IjvQM0yg/m/0D7l-sDIDgAJ) (2026-12-03) |
| "Chromium shipped hybrid PQ" | **True.** On by default from Chrome 124 (Kyber); Chrome 131 switched to ML-KEM. Firefox 132+ and Apple OS 26 also offer `X25519MLKEM768`. | [blink-dev intent](https://groups.google.com/a/chromium.org/g/blink-dev/c/6xfaov3Z4yo), [Google security blog](https://security.googleblog.com/2024/09/a-new-path-for-kyber-on-web.html), [Apple](https://support.apple.com/en-us/122756) |
| "Cloudflare plans full PQ by end of 2027" | **True.** The target moved from 2029 to 2027, including authentication. | [Project Quantum Leap](https://blog.cloudflare.com/project-quantum-leap/) (2026-12-03), [Cloudflare docs](https://developers.cloudflare.com/ssl/post-quantum-cryptography/) |

Timelines for context:
- [NIST IR 8547](https://www.nist.gov/news-events/news/2026/10/nist-report-provides-guidelines-transition-post-quantum-cryptography) (final, 2026-10-27).
- [NCSC](https://www.ncsc.gov.uk/guidance/pqc-migration-timelines): plan by 2028, priority systems by 2031, done by 2035.
- The protocol standards are final: [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024.html) (hybrid ML-KEM in TLS 1.3, `X25519MLKEM768` = `0x11EC`), [RFC 10042](https://www.rfc-editor.org/info/rfc10042/) (`mlkem768x25519-sha256` for SSH) and [RFC 9964](https://www.rfc-editor.org/info/rfc9964) (ML-DSA for JOSE/COSE).

## Exposure map

"Measured" means a real handshake on 2026-12-15 (method below). The "hybrid+X25519" probe sends both key shares, as browsers do. "Inferred" means it follows from a measured fact plus a cited vendor statement. Hosts in the repo are placeholders, so `secure-vibe-coding-os.vercel.app` (the reference site) stands in for "our site", and `example.convex.cloud` / `example.clerk.accounts.dev` stand in for per-project hosts. Those resolve to the same vendor edge as every project.

| # | Link / component | Current algorithm | Hybrid-PQ status | Who controls it | Action for us | Priority |
|---|---|---|---|---|---|---|
| 1 | Browser → our site on Vercel (`*.vercel.app`, custom domains) | **Measured:** `X25519MLKEM768` (hybrid-only and hybrid+X25519 offers). Cert signature `rsa_pss_rsae_sha256` | ✅ Hybrid | Vercel ([changelog](https://vercel.com/changelog/post-quantum-crypto), on since 2025-11-07) | Measure each custom domain after deploy (issue 1) | Low |
| 2 | Browser → Clerk Frontend API (`*.clerk.accounts.dev`, `clerk.<domain>`), `clerk-telemetry.com` | **Measured:** `X25519MLKEM768` on `example.clerk.accounts.dev`, `clerk.clerk.com`, `clerk-telemetry.com` | ✅ Hybrid | Clerk ([PQ page](https://clerk.com/docs/guides/how-clerk-works/security/post-quantum-cryptography)) | Measure your production `clerk.<domain>` (issue 1) | Low |
| 3 | Browser → Convex (`https://` and `wss://<deployment>.convex.cloud`) | **Measured:** `X25519MLKEM768` on `example.convex.cloud`. WebSocket upgrade runs over the same TLS handshake | ✅ Hybrid | Convex | None | Low |
| 4 | Browser → Cloudflare Turnstile (`challenges.cloudflare.com`, used by Clerk bot protection) | **Measured:** `X25519MLKEM768` | ✅ Hybrid | Cloudflare | None | Low |
| 5 | Browser → Stripe.js / Checkout (`js.stripe.com`, `checkout.stripe.com`, `m.stripe.com`) | **Measured:** `X25519MLKEM768` | ✅ Hybrid | Stripe | None | Low |
| 6 | Browser → Stripe API (`api.stripe.com`, which Stripe.js calls for card entry; allowed in our CSP `connect-src`) | **Measured:** hybrid-only offer refused (alert 40); falls back to `X25519` | ❌ Classical | Stripe ([blog](https://stripe.com/blog/pqc): PQ on API and Dashboard "by end of 2026") | Track; re-measure in January 2027 (issue 4) | **High** (payment data), vendor-blocked |
| 7 | Browser → `hooks.stripe.com` (3-D Secure frames, CSP `frame-src`) | **Measured, inconsistent across Stripe's edges:** a hybrid-only offer was accepted in 1 of 3 runs and refused (alert 40) in 2; whenever `X25519` was also offered, it **picked `X25519`** | ⚠️ Partial | Stripe | Track with row 6 | Medium, vendor-blocked |
| 8 | Vercel Function (Node 24) → Clerk Backend API (`api.clerk.com`) | **Measured** with Node 24.22.1 default client: `X25519MLKEM768`. Vercel runtime itself: **inferred** (below) | ✅ Hybrid | Us (Node version) + Clerk | Keep the Node floor (issue 3) | Medium |
| 9 | Vercel Function / build → Doppler (`api.doppler.com`; `lib/secrets.ts` runtime fetch, `scripts/vercel-prebuild.mjs`) | **Measured** (Node 24 client): `X25519MLKEM768` | ✅ Hybrid | Us (Node) + Doppler | None; this link carries every secret, so keep it in `pq-check` | Medium |
| 10 | Vercel Function → Convex (`ConvexHttpClient`, `fetchQuery`) | **Measured** (Node 24 client): `X25519MLKEM768` | ✅ Hybrid | Us (Node) + Convex | None | Low |
| 11 | Server → Stripe API (not in the template: billing goes through Clerk Billing; a site that adds the `stripe` SDK creates this link) | **Measured** (Node 24 client): `X25519` | ❌ Classical | Stripe | Track (issue 4); minimise data in `metadata`/`description` | Medium (only if added) |
| 12 | Convex backend → outside (JWKS fetch from Clerk for auth; any `fetch` in actions) | Not measurable from outside. Template has no `"use node"` actions and no outbound `fetch` in `convex/` | ❓ Unknown | Convex (default runtime). [`"use node"` actions run Node 24 by default](https://docs.convex.dev/functions/runtimes) | Ask Convex for a statement (issue 6) | Low |
| 13 | Clerk/Svix → our webhook (`<deployment>.convex.site/clerk-users-webhook`) | Our endpoint **measured** `X25519MLKEM768` (`example.convex.site`); the Svix sender's client stack is unknown | ❓ Unknown (sender side) | Svix/Clerk | Track | Low |
| 14 | Clerk Billing → Stripe (vendor to vendor) | Not observable | ❓ Unknown | Clerk + Stripe | Track with row 6 | Low |
| 15 | Clerk session JWT (`RS256`), verified by Convex and `@clerk/nextjs` | **Measured** JWKS (`clerk.clerk.com`): two `RS256` keys, RSA 2048 and RSA 3072. Convex JWT template lifetime 300 s (`scripts/setup.mjs`) | Signature; not HNDL | Clerk ([PQ session tokens planned Q1 2027](https://clerk.com/docs/guides/how-clerk-works/security/post-quantum-cryptography); [RSA 3072 for new apps](https://clerk.com/changelog/2026-12-04-rsa-3072-signing-keys)) | Don't pin `CLERK_JWT_KEY`; keep tokens short-lived; track (issue 5) | Low now |
| 16 | Webhook signatures: Svix (Clerk) `v1` HMAC-SHA256 ([docs](https://docs.svix.com/receiving/verifying-payloads/how)); Stripe `Stripe-Signature` v1 HMAC-SHA256 ([docs](https://docs.stripe.com/webhooks/signature)) | Symmetric | ✅ PQ-adequate | Vendors + us (secret storage) | Keep `whsec_` secrets out of code and logs. Doppler is the source of truth, but Convex verifies Clerk webhooks with `CLERK_WEBHOOK_SECRET` from its **own** environment (`convex/http.ts`), so the secret must also be mirrored to Convex (`/install` and `scripts/sync-convex-env.mjs` do this) | None |
| 17 | TLS certificates (all hosts above) | **Measured** signatures: RSA-PSS (Vercel, Stripe, GitHub objects), ECDSA P-256 (Clerk, Convex, Cloudflare, npm, GitHub), ECDSA P-384 (Doppler) | Signature; not HNDL | CAs and vendors. Chrome stops trusting P-256 *CA* keys on [2027-03-15](https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o) (leaf keys unaffected) | None; track WebPKI ML-DSA | Low |
| 18 | App crypto: CSRF token (`packages/secure-vibe-runtime/src/csrf.ts`) | HMAC-SHA256 over a 32-byte random nonce; `CSRF_SECRET` must be ≥32 chars, generated as 32 random bytes (`scripts/deploy.mjs`) | ✅ PQ-adequate | Us | None | None |
| 19 | App secrets (`SECURITY_LOG_KEY`, `SESSION_SECRET`, revalidate token) | `crypto.randomBytes(32)` = 256 bits; constant-time comparison (`convex/security.ts`) | ✅ PQ-adequate | Us | None | None |
| 20 | Dev: SSH to GitHub from macOS | **Measured:** `ecdh-sha2-nistp256`. `/etc/ssh/crypto/apple.conf:9` sets `KexAlgorithms ^ecdh-sha2-nistp256` on OpenSSH 10.3. With `^mlkem768x25519-sha256,…` prepended: `mlkem768x25519-sha256` | ❌ Classical by default; fixable | Us (developer config) + Apple | SSH config guidance (issue 2) | **High** (source code, deploy keys) |
| 21 | Dev/CI: git over HTTPS, `gh`, GitHub API (`github.com`, `api.github.com`, `codeload.github.com`) | **Measured:** hybrid-only refused (alert 40); `X25519` | ❌ Classical | GitHub ([SSH is PQ](https://blog.github.com/changelog/2026-09-22-security-improvements-for-ssh/); no HTTPS statement) | Prefer git over SSH on laptops; track (issue 7) | Medium, vendor-blocked |
| 22 | Dev: macOS `/usr/bin/curl` and Apple Git (LibreSSL 3.3.6) | **Measured:** `kex=X25519` against Cloudflare's trace endpoint, which supports hybrid | ❌ Classical client | Apple | Use SSH for git; don't build tooling on `/usr/bin/curl` | Medium |
| 23 | Dev/CI: npm registry (`registry.npmjs.org`) via npm on Node 24 | **Measured:** `X25519MLKEM768` (OpenSSL and Node 24 clients) | ✅ Hybrid | npm + us (Node) | None | Low |
| 24 | Dev: Doppler CLI | Server **measured** `X25519MLKEM768`. Local CLI 3.76.5 built with go1.25.13; Go ≥1.24 offers `X25519MLKEM768` by default ([Go 1.24 notes](https://go.dev/doc/go1.24)): **inferred** hybrid | ✅ Hybrid (inferred client) | Doppler + us (CLI version) | Keep the CLI current | Low |
| 25 | Dev: Vercel CLI | Runs on the developer's Node; with Node 24 it is the same client as row 8 against `api.vercel.com` (**measured** `X25519MLKEM768`) | ✅ Hybrid | Vercel + us (Node) | None | Low |

**Vercel Functions outbound (rows 8 to 11).** Our measurement used Node 24.22.1 on a workstation. On Vercel:
- `engines.node` is `>=24.15.0 <26`, so Vercel runs Node 24.x.
- The [Node release index](https://nodejs.org/dist/index.json) lists 24.15.0 with OpenSSL 3.5.5. [Node 24.5.0](https://nodejs.org/en/blog/release/v24.5.0) was the first 24.x with OpenSSL 3.5.
- [OpenSSL 3.5's default key shares are `X25519MLKEM768` and `X25519`](https://openssl-library.org/news/openssl-3.5-notes).
- Vercel [says](https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography) (2026-12-03) it is "gradually enabling" hybrid outbound for its managed Node runtimes and has patched earlier Node 22/24 builds.

So outbound from our functions is **expected** to be hybrid, but that is not confirmed: Vercel's rollout is still in progress, and we have not run a handshake from inside a Vercel Function. Until a probe route in a preview deployment (issue 1) or Vercel's completed rollout confirms it, treat rows 8 to 11 on Vercel as "expected hybrid, unconfirmed". Only the workstation measurement is confirmed.

**Mesh.** This framework and its docs use no Tailscale, WireGuard or service mesh (`grep -rilE 'tailscale|wireguard|istio|linkerd' --exclude-dir=.claude --exclude-dir=node_modules --exclude-dir=.git .` lists only this file; `.claude/` is excluded because the vendored pq-migrate cookbooks describe those tools for other people's infrastructure). The practical meaning of "mesh" here is *hybrid PQ on every link in the table above*. Teams that add Tailscale get hybrid ML-KEM peer handshakes from v1.106 ([Tailscale](https://tailscale.com/docs/concepts/post-quantum-cryptography)).

## Changes we can make in this repo

| Change | Size | Notes |
|---|---|---|
| Keep `engines.node` at `>=24.15.0` (OpenSSL 3.5.5), never lower than 24.5.0 / 22.20.0; add a `.nvmrc` with `24` so local machines match | Small | Already true; this documents *why* the floor is a PQ control. No `ecdhCurve`/groups option anywhere (setting one replaces Node's hybrid default) |
| `scripts/pq-check.mjs`: real handshakes to the deployed site and each vendor host, reporting the negotiated group. Non-zero exit only for classical links we control; vendor links are reported | Medium | No new dependencies. `node:tls` `getEphemeralKeyInfo()` names the hybrid group (`{"type":"TLSGroup","name":"X25519MLKEM768"}`) only from [Node 24.19.0](https://github.com/nodejs/node/pull/64119) ("tls: report negotiated TLS groups"). On Node 24.15 to 24.18 (our floor is 24.15.0) it cannot name a hybrid group, so the check must report such a result as "unknown: run on Node ≥24.19 to confirm", never as classical |
| SSH guidance for developers: check the client first with `ssh -V` (or `ssh -Q kex`). On OpenSSH 9.9 or later, add `KexAlgorithms ^mlkem768x25519-sha256,sntrup761x25519-sha512` in a `Host github.com` block placed above any `Host *` block in `~/.ssh/config` (SSH takes the first value it finds; scoping to GitHub leaves other servers alone; macOS overrides Apple's `apple.conf` order). Both names are new in [9.9](https://www.openssh.org/txt/release-9.9); an older client rejects the whole config and cannot connect. On 9.0 to 9.8 use `KexAlgorithms ^sntrup761x25519-sha512@openssh.com` instead (hybrid since [8.5](https://www.openssh.org/txt/release-8.5), default since [9.0](https://www.openssh.org/txt/release-9.0)); below 9.0, upgrade OpenSSH. Verify with `ssh -v -T git@github.com 2>&1 \| grep 'kex: algorithm'`. Steps: [README](../../README.md#post-quantum-ssh-for-github) | Small | Developer opt-in doc change; we never edit a user's SSH config automatically |
| Prefer git over SSH for GitHub remotes in setup docs | Small | GitHub HTTPS is classical; SSH is hybrid |
| CSP, HSTS, security headers | None | Unaffected by key exchange |
| CSRF/HMAC, secret generation | None | Already 256-bit symmetric |

Not proposed (speculative or not ours): forcing hybrid-only on outbound calls (breaks Stripe and GitHub today), custom TLS stacks, application-layer ML-KEM encryption of payloads, rotating Clerk keys ourselves.

## New sites

A site built from this template uses hybrid post-quantum key exchange (`X25519MLKEM768`) where the platform supports it. Some links still depend on vendors, so a new site is **not** fully protected against harvest-now-decrypt-later yet.

**Hybrid by default** (measured 2026-12-15; nothing to configure):
- Browser → your site on Vercel (`*.vercel.app` and custom domains served by Vercel's edge).
- Browser → Clerk Frontend API, Convex (`.convex.cloud`, `.convex.site`), Cloudflare Turnstile, Stripe.js (`js.stripe.com`).
- Server and build (Node 24, OpenSSL 3.5) → Clerk Backend API, Convex, Doppler, npm registry. Node's default client offers the hybrid with an X25519 fallback, so nothing breaks against classical hosts.

**What the template pins:** `engines.node` `>=24.15.0 <26` (it overrides the Node version in Vercel's Project Settings, [Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), so Vercel runs 24.x) and `.nvmrc` `24` for local machines. No TLS groups or `ecdhCurve` setting is added: Vercel exposes none for its edge, and setting one in Node replaces the hybrid default instead of adding to it.

**Measured after every deploy:** `/deploy-to-dev` and `/deploy-to-prod` run `node scripts/pq-check.mjs` after deploying. It reports each link and records it in `docs/security/pq-status.json` (gitignored; private repos may commit it). It exits non-zero only when a link you control is classical; vendor links are reported, never blocking. Naming the negotiated hybrid group needs Node 24.19 or later; on older 24.x a link shows as unknown and keeps its last known status.

**Depends on vendors** (classical today; see the [track list](#track-list-vendor-blocked)):
- Stripe API (`api.stripe.com`): X25519. [Stripe](https://stripe.com/blog/pqc) plans hybrid "by end of 2026".
- GitHub HTTPS (`github.com`, `api.github.com`): X25519. Use git over SSH, which is hybrid with the client setting under [Changes we can make in this repo](#changes-we-can-make-in-this-repo) ([GitHub](https://blog.github.com/changelog/2026-09-22-security-improvements-for-ssh/)).
- Vercel Functions outbound, Convex outbound and the Svix webhook sender: not confirmed ([Vercel](https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography)).

**Limits:** visitors on browsers without hybrid support still negotiate X25519; certificates and session tokens are still RSA/ECDSA (a future forgery risk, not HNDL); and nothing here protects data at rest. See [What this does not protect](#what-this-does-not-protect).

## Track list (vendor-blocked)

| Item | Vendor status | Re-check |
|---|---|---|
| Stripe API hybrid key exchange (`api.stripe.com`; `files.stripe.com` and `hooks.stripe.com` behave inconsistently across edges) | [stripe.com/blog/pqc](https://stripe.com/blog/pqc): "by end of 2026" | January 2027 |
| Clerk PQ session-token signatures | [Clerk PQ page](https://clerk.com/docs/guides/how-clerk-works/security/post-quantum-cryptography): planned Q1 2027 | Q1 2027; confirm Convex accepts the new `alg` |
| GitHub HTTPS hybrid key exchange | None published; SSH done ([changelog](https://blog.github.com/changelog/2026-09-22-security-improvements-for-ssh/)) | Quarterly |
| Vercel Functions outbound rollout; PQ certificates (2027) | [Vercel NSA response](https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography) | Quarterly |
| Convex runtime outbound; Svix webhook sender | No public statement | Ask vendors |
| Cloudflare fully PQ including authentication (2027) | [Project Quantum Leap](https://blog.cloudflare.com/project-quantum-leap/) | 2027 |
| NIST revised deprecation timeline | [NIST pqc-forum](https://groups.google.com/a/list.nist.gov/g/pqc-forum/c/Aq0IjvQM0yg/m/0D7l-sDIDgAJ) | When published |

## What this does not protect

- **Data at rest and endpoints.** Hybrid TLS protects data in transit only. It does nothing for a compromised server, a stolen database export, leaked secrets or XSS.
- **Traffic already recorded** over classical links (Stripe API, GitHub HTTPS, older clients) stays exposed to future decryption. Rotating long-lived secrets that crossed those links limits the damage.
- **Classical clients.** A visitor on an old browser negotiates X25519 even with a hybrid server. Hybrid servers protect only hybrid clients.
- **Authentication.** Certificates, JWTs and SSH host keys stay RSA/ECDSA until vendors ship ML-DSA. That is a future forgery risk, not an HNDL risk.
- **Vendor-internal links** (Clerk→Stripe, Convex→Clerk, Svix sender) are outside our view.
- **Payload sensitivity.** None of this reduces how much data you send; minimising data sent to classical links (row 6/11) still matters.

## Proposed GitHub issues (not created)

1. **feat: add `scripts/pq-check.mjs` to verify hybrid PQ key exchange after deploy.** Perform real TLS handshakes from Node 24 to the deployed site (custom domain and `*.vercel.app`), `clerk.<domain>`, the Convex deployment, Doppler and Turnstile, and print the negotiated group per host. Exit non-zero only when a link we control (our domains, our Node client) negotiates classical; vendor links print as "vendor-blocked" with their status URL. No new dependencies; tests with fake handshake results. Optionally document a one-off preview probe route that reports `process.versions.openssl` from inside Vercel.
2. **docs: guide developers to post-quantum SSH for GitHub.** macOS's `/etc/ssh/crypto/apple.conf` puts `ecdh-sha2-nistp256` first, so `git push` over SSH negotiates classical key exchange even though GitHub supports `mlkem768x25519-sha256`. Add the `~/.ssh/config` line with its OpenSSH 9.9 minimum and the `sntrup761x25519-sha512@openssh.com` fallback for 9.0 to 9.8, the verify command, and a recommendation to use SSH remotes because GitHub HTTPS is classical. Doc-only; never edit the user's config automatically.
3. **chore: document the Node floor as a PQ control and add `.nvmrc`.** Note in `package.json`'s `//engines` comment and in this doc that Node ≥24.5 / ≥22.20 is required for default `X25519MLKEM768`. Add a `.nvmrc` (24) so local machines and CI match production, and a grep guard in CI against `ecdhCurve`/`groups` TLS options that would replace the hybrid default.
4. **track: Stripe API hybrid key exchange.** `api.stripe.com` refuses `X25519MLKEM768` (measured 2026-12-15). Stripe says PQ arrives "by end of 2026". Re-measure in January 2027, update this doc, and consider rolling Stripe keys that crossed the classical link if a site uses the server SDK.
5. **track: Clerk post-quantum session tokens.** Clerk plans PQ session-token signatures in Q1 2027. When available, confirm `@clerk/nextjs` and Convex's JWT verification accept the new algorithm, make sure no install pins `CLERK_JWT_KEY`, and keep the `convex` JWT template lifetime short (300 s).
6. **track: ask Convex and Svix about outbound TLS key exchange.** Convex's default runtime (JWKS fetch, action `fetch`) and Svix's webhook sender can't be measured from outside. Ask both vendors for their PQ status and record the answers here.
7. **track: GitHub HTTPS hybrid key exchange.** `github.com`, `api.github.com` and `codeload.github.com` refuse hybrid-only offers (measured 2026-12-15). Re-check quarterly. Until then, `gh`, `actions/checkout` and HTTPS clones are classical.
8. **feat: ship a vetted post-quantum scanner skill.** Vendor a reviewed, pinned copy of the `pq-migrate` skill (see below) so users can scan their own site and vendors, with the template's vendors in a "site" scope and machine-wide sweeps opt-in.

## External tooling evaluated: `disler/post-quantum-cryptography-migrator`

Repo [`disler/post-quantum-cryptography-migrator`](https://github.com/disler/post-quantum-cryptography-migrator), commit `9236dc1` (2026-12-13, single squashed commit, MIT). It is a Claude Code skill (`.claude/skills/pq-migrate/SKILL.md`), a read-only `detect.sh`, a `signals.tsv` list and 197 per-technology cookbooks dated 2026-12-07 to 2026-12-13. It also has a separate optional "pi" harness, which sends every tool call to an LLM classifier through OpenRouter.

- **Accuracy.** Every cookbook claim we re-measured matched:
  - Vercel, Clerk, Doppler and npm are hybrid; Stripe API and GitHub HTTPS refuse it.
  - GitHub SSH accepts ML-KEM.
  - macOS `apple.conf` puts `ecdh-sha2-nistp256` first; macOS curl is X25519.
  - Node 24.5 is the first 24.x with OpenSSL 3.5.

  The vendor statements it cites (Vercel, Stripe, Clerk, GitHub, RFC 9964, OpenSSH 10.6) exist and say what it says. Its explainer repeats the "AI found weaknesses" framing, which the primary sources don't support for RSA/ECC (see Claims check).
- **Safety.**
  - No malicious content was found and no download is piped into a shell. The skill's own rules are good: identify and report, never fix, never print secrets.
  - Some cookbook Check steps use `sudo` or authenticated logins, and a few read config files that can hold tokens (output is filtered to counts or hosts).
  - `detect.sh` runs every program listed in `signals.tsv` with version arguments.
- **Maintenance.** One author, five days old, single commit; cookbooks carry "As of" dates and a 60-day staleness rule.
- **Recommendation: (b) borrow, don't adopt as-is.** The detection approach and the cookbooks for our vendors are accurate and useful. Running an unreviewed third-party skill with users' credentials present is not acceptable for this template, so we vendor a pinned, reviewed and trimmed copy (issue 8) and keep our own `pq-check` for CI and deploys.
- **Scanner skill:** the vetted copy is [`.claude/skills/pq-migrate/`](../../.claude/skills/pq-migrate/SKILL.md) (added in #127). Run `/pq-migrate scan` for a read-only check of the site, its vendors and the repo; `UPSTREAM.md` there lists every change from upstream.

## How these results were measured

Tools: Homebrew OpenSSL 4.1.0, Node v24.22.1 (OpenSSL 3.5.9), OpenSSH 10.3p1 (macOS). Probes were TLS/SSH handshakes to public hostnames only.

```bash
# Server support (hybrid-only offer) and what a browser-like client gets (both key shares sent;
# a plain "A:B" list sends only the first key share, hence the '*' markers)
openssl s_client -connect HOST:443 -servername HOST -tls1_3 -groups X25519MLKEM768 -brief </dev/null
openssl s_client -connect HOST:443 -servername HOST -tls1_3 -groups '*X25519MLKEM768:*X25519' -brief </dev/null
# -> "Negotiated TLS1.3 group: X25519MLKEM768"  or  "Peer Temp Key: X25519" / "SSL alert number 40"

# Node's default client (no TLS options): tls.connect({host, servername: host, port: 443}),
# then socket.getEphemeralKeyInfo() -> {"type":"TLSGroup","name":"X25519MLKEM768"} or {"type":"ECDH","name":"X25519"}
# (the TLSGroup form needs Node >= 24.19.0)

# SSH
ssh -v -T -o BatchMode=yes git@github.com 2>&1 | grep 'kex: algorithm'
```
