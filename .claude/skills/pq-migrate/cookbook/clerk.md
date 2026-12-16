# Clerk

As of: 2026-12-08
Bucket: auth-cert

Clerk's API and Frontend API hosts negotiated hybrid `X25519MLKEM768` on 8 December 2026. Session tokens are signed `RS256`. Applications created since 4 December 2026 get RSA 3072 keys, older ones keep RSA 2048. Clerk says post-quantum signatures come next, with no date. Clerk owns the signing algorithm.

## Detect

- npm: `@clerk/nextjs`, `@clerk/clerk-react`, `@clerk/clerk-js`, `@clerk/backend`, `@clerk/express`, `@clerk/remix`, `@clerk/astro`, `@clerk/nuxt`, `@clerk/clerk-expo`
- PyPI `clerk-backend-api`. Go `github.com/clerk/clerk-sdk-go`. Ruby `clerk-sdk-ruby`. PHP `clerk/backend-php`. Java `com.clerk:backend-api`. .NET `Clerk.BackendAPI`
- Env var names: `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_JWT_KEY`
- Hosts: `api.clerk.com`, `clerk.<your-domain>` (production Frontend API), `<name>.clerk.accounts.dev` (development)

## Check

```bash
for h in api.clerk.com clerk.<your-domain>   # prints 1 = pq, 0 = classical
do printf '%s ' "$h" && openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -c 'group: X25519MLKEM768'
done
curl -s https://clerk.<your-domain>/.well-known/openid-configuration | grep -oE '"id_token_signing_alg_values_supported" *: *\[[^]]*\]'
curl -s https://clerk.<your-domain>/.well-known/jwks.json | grep -oE '"n":"[^"]+"' | awk '{print int((length($0)-6)*6/8)*8, "bit RSA, approx"}'
grep -rnE 'CLERK_JWT_KEY|jwtKey' . -I | grep -vE 'node_modules|\.md:' | cut -d: -f1,2   # pinned key, see Fix 2
```

Method: [openssl.md](openssl.md#check).

| Host or item | Measured 8 December 2026 |
| --- | --- |
| `api.clerk.com`, `clerk.clerk.com`, `*.clerk.accounts.dev` | `pq` |
| `id_token_signing_alg_values_supported` | `RS256` |
| JWKS (`clerk.clerk.com`) | RSA 2048 |

- `pq` for the hop: each host prints 1. Your `clerk.<your-domain>` is a separate check.
- `classical` for tokens: `RS256` at any key size. RSA 3072 is an interim step, not post-quantum. Owner `vendor`.

## Fix

1. `local` Make sure back ends that call `api.clerk.com` or fetch the JWKS offer the hybrid. See your runtime cookbook.
2. `local` If you pin a key with `CLERK_JWT_KEY` or `jwtKey`, upgrade `@clerk/backend` to 3.36.0 or later on 3.x, or 2.35.0 or later on 2.x, before any key change. Better, remove the pin and verify through the JWKS. Show the diff.
3. `key` Rotate an older application to RSA 3072 once Clerk ships the Dashboard option. Clerk had announced it but not shipped it on 8 December 2026. Rollback depends on that tool, so rotate a development instance first `[inferred]`.
4. `remote` Do not lengthen session token lifetime in JWT templates or session settings. Record token signing as `classical` with Clerk as owner. Rollback: restore the previous lifetime.
5. `local` Keep the verifier's `alg` list in config so the post-quantum algorithm can be added later. See [jwt-jose.md](jwt-jose.md#fix).

## Verify

Rerun the loop and the JWKS key size line after any rotation. Then sign in once and confirm the back end still verifies the session.

## Quiet failures

- A pinned `CLERK_JWT_KEY` breaks verification after rotation and is easy to miss in a secrets store.
- Enterprise SSO through Clerk verifies the customer IdP's SAML signatures. That certificate belongs to the IdP.

## Sources

- https://clerk.com/changelog/2026-12-04-rsa-3072-signing-keys
