# Supabase Auth

As of: 2026-12-08
Bucket: auth-cert

The Auth endpoint at `<ref>.supabase.co/auth/v1` negotiated hybrid `X25519MLKEM768` on 8 December 2026. New projects sign tokens with `ES256` on P-256, older projects may still use the legacy `HS256` secret, and `RS256` is an option. Supabase plans `ES384` and `ES512` as an interim step, then ML-DSA, with no dates. Supabase owns the algorithm menu. You own the move off the legacy secret.

## Detect

- npm: `@supabase/supabase-js`, `@supabase/ssr`, `@supabase/auth-js`, `@supabase/gotrue-js`, `@supabase/auth-helpers-nextjs`
- PyPI `supabase`, `supabase-auth`. Go `github.com/supabase-community/supabase-go`, `github.com/supabase-community/auth-go`. Dart `supabase_flutter`. Swift `supabase-swift`. .NET `Supabase`, `Supabase.Gotrue`
- Env var names: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
- Hosts: `<ref>.supabase.co`, or a custom domain. Paths `/auth/v1/`
- Code: `supabase.auth.signInWith...`, `auth.getClaims()`, `auth.getUser()`

## Check

```bash
openssl s_client -connect <ref>.supabase.co:443 -servername <ref>.supabase.co -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'group: X25519MLKEM768'   # no output = classical
curl -s https://<ref>.supabase.co/auth/v1/.well-known/openid-configuration | grep -oE '"id_token_signing_alg_values_supported" *: *\[[^]]*\]'
curl -s https://<ref>.supabase.co/auth/v1/.well-known/jwks.json | grep -oE '"(kty|alg|crv)" *: *"[^"]+"' | sort | uniq -c   # empty keys = legacy HS256 only
grep -rnE 'SUPABASE_JWT_SECRET|jwt_secret|jwtSecret' . -I | grep -vE 'node_modules|\.md:' | cut -d: -f1,2   # verifiers on the shared secret
```

Method: [openssl.md](openssl.md#check).

| Item | Measured 8 December 2026 on a public project |
| --- | --- |
| `<ref>.supabase.co` (Auth, Data API) | `pq` |
| `id_token_signing_alg_values_supported` | `RS256`, `HS256`, `ES256` |
| JWKS | EC P-256, `ES256` |

- `pq` for the hop: the group line prints.
- `classical` for tokens: `ES256` or `RS256`. Owner `vendor`, since Supabase offers no post-quantum option yet.
- Legacy `HS256`: symmetric, not exposed. It is still the one blocker to any later post-quantum step, because every verifier shares the secret. Owner `you`.

## Fix

1. `key` Move off the legacy JWT secret. In the Dashboard, migrate the secret, create an asymmetric standby key, then rotate. Revoke the old key only after its tokens expire. Rollback: a revoked key can return to standby.
2. `local` Verify with `supabase.auth.getClaims()` or by `kid` from the JWKS, with the `alg` list in config. Drop code that reads `SUPABASE_JWT_SECRET`. Show the diff. See [jwt-jose.md](jwt-jose.md#fix).
3. `key` Move from the long-lived `anon` and `service_role` JWT keys to publishable and secret keys. Rollback: re-enable the legacy keys in the Dashboard `[inferred]`.
4. `remote` Record token signing as `classical` with Supabase as owner. Move to `ES384` and then ML-DSA when Supabase ships them.

## Verify

Rerun the JWKS read and confirm an asymmetric key. Sign in once and confirm each service still verifies the token.

## Quiet failures

- Direct Postgres and the poolers are a different hop and were classical. See [supabase.md](supabase.md) and [postgresql.md](postgresql.md).
- Third-party auth (Clerk, Auth0, Firebase, Cognito, WorkOS) means the token is signed by that provider. Use its cookbook.
- Self-hosted Supabase Auth: your proxy decides the hop.
- Do not switch to `HS256`.

## Sources

- https://supabase.com/blog/post-quantum-cryptography-and-your-supabase-project
- https://supabase.com/docs/guides/auth/signing-keys
