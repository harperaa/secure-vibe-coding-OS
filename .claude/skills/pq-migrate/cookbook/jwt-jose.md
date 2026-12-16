# JWT, JOSE

As of: 2026-12-07
Bucket: auth-cert

| Token type | Exposure | Action |
| --- | --- | --- |
| HS256, HS384, HS512 (HMAC) | Symmetric, not exposed | Keep secrets at 256 bits or more |
| RS256, PS256, ES256, EdDSA (signed) | Forgeable once the signing algorithm falls | Add ML-DSA as a second accepted `alg`, then switch |
| JWE with RSA-OAEP or ECDH-ES (encrypted) | Recorded now, decrypted later, if tokens carry secrets | Highest priority in this cookbook |

RFC 9964 registers ML-DSA-44, ML-DSA-65 and ML-DSA-87 for JOSE and COSE, with a new `AKP` key type. Library and identity-provider support is uneven `[inferred]`.

## Detect

- `alg` values in code and config, a JWKS endpoint, or a JWT library in the dependency list.

## Check

```bash
grep -rnE '\b(RS256|RS384|RS512|PS256|ES256|ES384|EdDSA|RSA-OAEP|RSA-OAEP-256|ECDH-ES)\b' . -I | grep -vE 'node_modules|\.md:' | cut -d: -f1,2
curl -s <issuer>/.well-known/openid-configuration | grep -oE '"(jwks_uri|id_token_signing_alg_values_supported)" *: *("[^"]+"|\[[^]]*\])'
curl -s <jwks_uri from the line above> | grep -oE '"(kty|alg|crv)" *: *"[^"]+"' | sort | uniq -c
grep -rnE 'algorithms *[:=]' . -I | grep -vE 'node_modules|\.md:' | cut -d: -f1,2      # where the accepted list is fixed in code
```

- `classical`: any signed or encrypted token using the algorithms above.
- `pq`: tokens signed with ML-DSA and verified by a verifier that accepts it.
- Record token lifetime. A five-minute access token is low risk. A long-lived refresh token, an API key in JWT form, or a signed license file is not.

## Fix

1. `local` Make verifiers algorithm-agile first. Read the accepted `alg` list from config, select keys by `kid`, and never hard-code one algorithm. This is most of the work. Show the diff.
2. `key` JWE: move encrypted tokens off RSA-OAEP and ECDH-ES before anything else. No post-quantum JWE algorithm is registered yet, so today's targets are symmetric: `dir` or `A256KW` with a shared 256-bit key. If you cannot share a key, stop putting secrets inside tokens.
3. `key` Signed tokens: publish an ML-DSA key in the JWKS next to the current key, accept both, then switch the issuer once every verifier supports it.
4. Confirm that your JWT library and identity provider support RFC 9964 before you set dates.

## Verify

Issue a token with the new algorithm and verify it in every consuming service. Then confirm a token with an unlisted `alg` is rejected.

## Quiet failures

- Verifiers that accept whatever `alg` the token header names.
- Tokens signed by a third-party identity provider. Hosted providers still sign with RSA (measured from their discovery documents on 8 December 2026). WorkOS targets opt-in post-quantum signing in the first half of 2027 and Keycloak in 27.0. See [auth0.md](auth0.md), [okta.md](okta.md), [entra-id.md](entra-id.md), [google-identity.md](google-identity.md), [aws-cognito.md](aws-cognito.md), [clerk.md](clerk.md), [workos.md](workos.md), [keycloak.md](keycloak.md) and [supabase-auth.md](supabase-auth.md). CI providers (GitHub Actions, GitLab) sign OIDC tokens with RS256. Their timeline is not yours. Ask for it, and keep token lifetimes short.
- Long-lived tokens kept in logs and databases.

## Sources

- https://datatracker.ietf.org/doc/rfc9964/history/
- https://datatracker.ietf.org/doc/draft-ietf-jose-hpke-encrypt/
