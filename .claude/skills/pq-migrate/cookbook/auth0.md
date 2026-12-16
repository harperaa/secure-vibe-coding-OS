# Auth0

As of: 2026-12-08
Bucket: auth-cert

Auth0 tenant hosts negotiated hybrid `X25519MLKEM768` on 8 December 2026, so the login and token hop is `pq` for any client that offers it. Tokens are still signed with RSA, and Auth0 has published no ML-DSA plan. Auth0 owns the signing algorithm. You own your clients, your verifiers and token lifetimes.

## Detect

- npm: `@auth0/nextjs-auth0`, `@auth0/auth0-react`, `@auth0/auth0-spa-js`, `@auth0/auth0-angular`, `auth0`, `express-openid-connect`, `express-oauth2-jwt-bearer`, `react-native-auth0`
- PyPI `auth0-python`. Go `github.com/auth0/go-auth0`, `github.com/auth0/go-jwt-middleware`. Ruby `omniauth-auth0`. PHP `auth0/auth0-php`, `auth0/login`. Java `com.auth0:auth0`, `com.auth0:mvc-auth-commons`. .NET `Auth0.AspNetCore.Authentication`, `Auth0.AuthenticationApi`
- Env var names: `AUTH0_DOMAIN`, `AUTH0_ISSUER_BASE_URL`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_AUDIENCE`
- Hosts: `<tenant>.auth0.com`, `<tenant>.<region>.auth0.com`, or your custom domain
- Terraform: `auth0_client`, `auth0_tenant`, `auth0_custom_domain`, `auth0_resource_server`

## Check

```bash
openssl s_client -connect <tenant-host>:443 -servername <tenant-host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'group: X25519MLKEM768'   # no output = classical
openssl s_client -connect <custom-domain>:443 -servername <custom-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'group: X25519MLKEM768'
curl -s https://<tenant-host>/.well-known/openid-configuration | grep -oE '"id_token_signing_alg_values_supported" *: *\[[^]]*\]'
curl -s https://<tenant-host>/.well-known/jwks.json | grep -oE '"(kty|alg)" *: *"[^"]+"' | sort | uniq -c
curl -s https://<tenant-host>/pem | openssl x509 -noout -text | grep -E 'Public Key Algorithm|Public-Key'   # SAML signing certificate
```

Use an OpenSSL 3.5 or later, as in [openssl.md](openssl.md#check).

| Item | Measured 8 December 2026 |
| --- | --- |
| Tenant hosts (`samples.auth0.com`, `*.us`, `*.eu`, `*.au`, `*.jp.auth0.com`) | `pq`, X25519MLKEM768 |
| `id_token_signing_alg_values_supported` | `HS256`, `RS256`, `PS256` |
| JWKS | RSA 2048, `RS256` |
| SAML signing certificate | RSA 2048 |

- `pq`: the hybrid-only handshake prints the group line. Check the custom domain on its own.
- `classical`: `RS256` or `PS256` tokens and the SAML certificate. Owner `vendor`, since Auth0 offers no post-quantum algorithm. `HS256` is symmetric and not exposed. See [jwt-jose.md](jwt-jose.md).

## Fix

1. `local` Make sure every client offers the hybrid. Browsers do. Back-end calls to `/oauth/token` depend on the runtime: [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
2. `local` Make verifiers algorithm-agile: keys from the JWKS by `kid`, the accepted `alg` list in config. Follow [jwt-jose.md](jwt-jose.md#fix) so an ML-DSA key can be added later without a code change. Show the diff.
3. `remote` Shorten token lifetimes in the Dashboard or in Terraform (`auth0_resource_server.token_lifetime`, `auth0_client.jwt_configuration.lifetime_in_seconds`, `auth0_client.refresh_token`). Rollback: restore the previous values.
4. `remote` Record token signing as `classical` with Auth0 as owner, with the discovery line as evidence. Ask Auth0 support for a dated ML-DSA plan.

## Verify

Rerun the handshake check for the tenant host and each custom domain. Then confirm your verifier rejects a token whose `alg` is not on the list.

## Quiet failures

- The tenant host and the custom domain are separate front ends. One passing says nothing about the other.
- A back end on an old runtime sends the client secret and receives refresh tokens over a classical hop even though Auth0 offers the hybrid.
- Actions call external APIs from Auth0's runtime. That outbound hop belongs to Auth0, not to your check.
- Okta's post-quantum roadmap post covers the Okta platform and does not name Auth0. No Auth0-specific statement was found `[inferred]`.

## Sources

- https://auth0.com/docs/get-started/applications/signing-algorithms
- https://www.okta.com/blog/product-innovation/quantum-computing-identity-security-risks/
- https://datatracker.ietf.org/doc/rfc9964/
