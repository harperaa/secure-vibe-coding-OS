# Google sign-in, Identity Platform, Firebase Auth

As of: 2026-12-08
Bucket: auth-cert

Every Google sign-in and token host tested on 8 December 2026 negotiated hybrid `X25519MLKEM768`. Google ID tokens and Firebase ID tokens are signed `RS256` with RSA 2048 keys. Google set 2029 for its post-quantum migration and put authentication first, but has given no date for ML-DSA tokens. Google owns the signing algorithm.

## Detect

- Google sign-in: npm `google-auth-library`, `@react-oauth/google`. PyPI `google-auth`, `google-auth-oauthlib`. Go `google.golang.org/api/idtoken`, `golang.org/x/oauth2/google`. Ruby `googleauth`. PHP `google/apiclient`. Java `com.google.api-client:google-api-client` (`GoogleIdTokenVerifier`). .NET `Google.Apis.Auth`. Browser script `accounts.google.com/gsi/client`
- Firebase Auth: npm `firebase` (`firebase/auth`), `@firebase/auth`, `firebase-admin`. PyPI `firebase-admin`. Go `firebase.google.com/go`. PHP `kreait/firebase-php`. Java `com.google.firebase:firebase-admin`. .NET `FirebaseAdmin`
- Env var names: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`
- Hosts: `accounts.google.com`, `oauth2.googleapis.com`, `securetoken.googleapis.com`, `identitytoolkit.googleapis.com`, `<project>.firebaseapp.com`
- Terraform: `google_identity_platform_config`, `google_identity_platform_tenant`, `google_identity_platform_oauth_idp_config`, `google_identity_platform_inbound_saml_config`

## Check

```bash
for h in accounts.google.com oauth2.googleapis.com securetoken.googleapis.com identitytoolkit.googleapis.com <project>.firebaseapp.com   # prints 1 = pq, 0 = classical
do printf '%s ' "$h" && openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -c 'group: X25519MLKEM768'
done
curl -s https://accounts.google.com/.well-known/openid-configuration | grep -oE '"id_token_signing_alg_values_supported" *: *\[[^]]*\]'
curl -s https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com | grep -oE '"(kty|alg)" *: *"[^"]+"' | sort | uniq -c   # Firebase ID token keys
```

Method: [openssl.md](openssl.md#check).

| Host or item | Measured 8 December 2026 |
| --- | --- |
| `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com` | `pq` |
| `securetoken.googleapis.com`, `identitytoolkit.googleapis.com`, `*.firebaseapp.com`, `*.web.app` | `pq` |
| Google ID tokens | `RS256` only, JWKS RSA 2048 |
| Firebase ID tokens | `RS256`, JWKS RSA 2048 |

- `pq` for the hop: every host prints 1.
- `classical` for tokens: `RS256`. Owner `vendor`.
- Google Workspace as a SAML IdP: download the IdP metadata from the Admin console and read the certificate with `openssl x509 -noout -text`. Treat an RSA or EC key as `classical`.

## Fix

1. `local` Make sure your back end offers the hybrid when it calls `oauth2.googleapis.com` or verifies tokens. Google is ready, so this hop is yours. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
2. `local` Verify Google and Firebase tokens with the official library or by `kid` from the JWKS, and keep the `alg` list in config. See [jwt-jose.md](jwt-jose.md#fix).
3. `local` Firebase: keep session cookies short. `createSessionCookie` takes `expiresIn` on each call in your back end. Show the diff.
4. `remote` Record token signing as `classical` with Google as owner, with the discovery line as evidence.

## Verify

Rerun the loop and the discovery read. For your back end, call `https://www.cloudflare.com/cdn-cgi/trace` from the same runtime and confirm `kex=X25519MLKEM768`, then run the [client check](openssl.md#client-check) from it.

## Quiet failures

- A custom `authDomain` on your own domain moves the sign-in hop to whatever serves that domain. Check it.
- Identity Platform SAML and OIDC federation calls out to the customer's IdP. That hop is classical if the IdP is.
- Refresh tokens from `securetoken.googleapis.com` live until revoked. Treat them as long-lived secrets.

## Sources

- https://blog.google/innovation-and-ai/technology/safety-security/cryptography-migration-timeline/
- https://accounts.google.com/.well-known/openid-configuration
- https://firebase.google.com/docs/auth/admin/verify-id-tokens
