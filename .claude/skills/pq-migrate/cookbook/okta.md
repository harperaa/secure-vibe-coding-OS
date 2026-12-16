# Okta

As of: 2026-12-08
Bucket: key-exchange

Okta org hosts were classical on 8 December 2026. Some answered TLS 1.2 only with P-256, others TLS 1.3 with X25519, and none accepted `X25519MLKEM768`. Okta says hybrid key exchange is phase 1 of its roadmap, with no date. Okta owns the org hosts and token signing, which is `RS256` only.

## Detect

- npm: `@okta/okta-auth-js`, `@okta/okta-react`, `@okta/okta-angular`, `@okta/okta-vue`, `@okta/okta-signin-widget`, `@okta/jwt-verifier`, `@okta/okta-sdk-nodejs`, `@okta/oidc-middleware`
- PyPI `okta`, `okta-jwt-verifier`. Go `github.com/okta/okta-sdk-golang`, `github.com/okta/okta-jwt-verifier-golang`. PHP `okta/sdk`, `okta/jwt-verifier`. Java `com.okta.spring:okta-spring-boot-starter`, `com.okta.sdk:okta-sdk-api`. .NET `Okta.AspNetCore`, `Okta.AspNet`, `Okta.Sdk`. Ruby `omniauth-okta` (community)
- Env var names: `OKTA_DOMAIN`, `OKTA_ORG_URL`, `OKTA_ISSUER`, `OKTA_OAUTH2_ISSUER`, `OKTA_CLIENT_ID`, `OKTA_API_TOKEN`
- Hosts: `<org>.okta.com`, `<org>.oktapreview.com`, `<org>.okta-emea.com`, `<org>.okta-gov.com`, or an Okta custom URL domain
- Terraform: `okta_app_oauth`, `okta_app_saml`, `okta_auth_server`, `okta_domain`

## Check

```bash
openssl s_client -connect <org>.okta.com:443 -servername <org>.okta.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'group: X25519MLKEM768'   # no output = classical
openssl s_client -connect <org>.okta.com:443 -servername <org>.okta.com </dev/null 2>&1 | grep -E 'Protocol|Temp Key'   # what it picks today
curl -s https://<org>.okta.com/oauth2/default/.well-known/openid-configuration | grep -oE '"(id_token_signing_alg_values_supported|id_token_encryption_alg_values_supported)" *: *\[[^]]*\]'
curl -s https://<org>.okta.com/app/<app-id>/sso/saml/metadata | tr -d '\n\r ' | grep -oE 'X509Certificate>[^<]+' | head -1 | cut -d'>' -f2 | base64 -d | openssl x509 -inform DER -noout -text | grep -E 'Public Key Algorithm|Public-Key'
```

Always pass `-tls1_3`. Without it a hybrid-only offer falls back to TLS 1.2 and looks like success. Method: [openssl.md](openssl.md#check).

| Host | Measured 8 December 2026 |
| --- | --- |
| `okta.okta.com`, `example.okta.com`, `okta.oktapreview.com` | `classical`, TLS 1.2 only, P-256 |
| `okta.okta-emea.com`, other `*.okta.com` orgs | `classical`, TLS 1.3 with X25519 |
| `login.okta.com`, `*.oktacdn.com` | `pq`. Portal and static assets only, not your org's token endpoint |
| Org and `default` authorization server | `id_token_signing_alg_values_supported: RS256`, JWKS RSA |
| ID token encryption offered | `RSA-OAEP-256`, `RSA-OAEP-384`, `RSA-OAEP-512` |

- `pq`: the group line prints for your org host and custom domain.
- `classical`: no output. Owner `vendor`. Results vary by cell, so test your own org.

## Fix

1. `local` Make sure your clients offer the hybrid now, so they switch the day Okta does. See [openssl.md](openssl.md) and your runtime cookbook.
2. `remote` Record the org host and token signing as `classical` with Okta as owner, with the handshake output as evidence. Ask Okta for a date for your cell.
3. `remote` If an app uses ID token encryption, the RSA-OAEP layer is recorded-now, decrypted-later exposure. Keep secrets out of tokens and follow [jwt-jose.md](jwt-jose.md#fix) step 2. Rollback: re-enable encryption on the app.
4. `remote` Shorten access and refresh token lifetimes in the authorization server's access policy rules. Rollback: restore the previous values.
5. `local` Make verifiers select keys by `kid` from the JWKS. Okta rotates keys about four times a year. Show the diff.

## Verify

Rerun the hybrid-only handshake for the org host and any custom URL domain. A pass needs the group line, not just a TLS 1.2 connection.

## Quiet failures

- `login.okta.com` passing says nothing about `<org>.okta.com`.
- Access tokens from the org authorization server have no public keys. Apps that validate them call the introspection endpoint, which is the same classical host.
- SAML assertions carry user data over the same classical hop.

## Sources

- https://www.okta.com/blog/product-innovation/quantum-computing-identity-security-risks/
- https://developer.okta.com/docs/concepts/key-rotation/
