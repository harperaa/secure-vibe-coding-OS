# WorkOS

As of: 2026-12-08
Bucket: auth-cert

`api.workos.com` and AuthKit hosts negotiated hybrid `X25519MLKEM768` on 8 December 2026. WorkOS signs access and ID tokens with RSA keys it manages. It plans opt-in RSA 3072 and P-384 for December 2026 and post-quantum algorithms in the first half of 2027. WorkOS owns the signing algorithm. You own when you opt in.

## Detect

- npm: `@workos-inc/node`, `@workos-inc/authkit-nextjs`, `@workos-inc/authkit-react`, `@workos-inc/authkit-js`, `@workos-inc/authkit-remix`
- PyPI `workos`. Go `github.com/workos/workos-go`. Ruby `workos`. PHP `workos/workos-php`. Java `com.workos:workos`. .NET `WorkOS.net`
- Env var names: `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `WORKOS_REDIRECT_URI`
- Hosts: `api.workos.com`, `<subdomain>.authkit.app`, or a custom auth domain

## Check

```bash
for h in api.workos.com <subdomain>.authkit.app <custom-auth-domain>   # prints 1 = pq, 0 = classical
do printf '%s ' "$h" && openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -c 'group: X25519MLKEM768'
done
curl -s https://api.workos.com/user_management/<client-id>/.well-known/openid-configuration | grep -oE '"id_token_signing_alg_values_supported" *: *\[[^]]*\]'
curl -s https://api.workos.com/sso/jwks/<client-id> | grep -oE '"(kty|alg)" *: *"[^"]+"' | sort | uniq -c
grep -rnE 'algorithms *[:=] *\[' . -I | grep -vE 'node_modules|\.md:' | cut -d: -f1,2   # hand-written verifiers with a fixed list
```

The client ID is public, not a secret. Method: [openssl.md](openssl.md#check).

| Host or item | Measured or stated |
| --- | --- |
| `api.workos.com`, `auth.workos.com`, `*.authkit.app` | `pq`, measured 8 December 2026 |
| Token signing | RSA keys, verified as `RS256` in WorkOS examples `[inferred]`. Read discovery with your client ID to confirm |
| RSA 3072 and P-384 | Opt-in, planned "by the end of the month" in a 4 December 2026 post |
| Post-quantum signing | Targeted for the first half of 2027, opt-in |

- `pq` for the hop: each host prints 1.
- `classical` for tokens: any RSA or EC key in the JWKS. Owner `vendor` until WorkOS ships an option, then `you`.

## Fix

1. `local` Keep WorkOS SDKs current. WorkOS says newer versions will verify tokens signed with new algorithms. Show the diff.
2. `local` Hand-written verifiers must ignore JWKS keys they do not recognize, select by `kid`, and read the `alg` list from config. See [jwt-jose.md](jwt-jose.md#fix).
3. `remote` When the RSA 3072, P-384 or post-quantum option appears, opt in for a staging environment first, then production. Rollback: switch the environment back to the previous algorithm, which WorkOS says customers can do on their own schedule.
4. `remote` Until then, record token signing as `classical` with WorkOS as owner.

## Verify

After opting in, rerun the JWKS read and confirm the new key type. Sign in once and confirm every API still verifies the token.

## Quiet failures

- A verifier that throws on an unknown `kty` breaks the day WorkOS adds a post-quantum key to the JWKS.
- WorkOS SSO verifies the customer IdP's SAML or OIDC signatures. Those stay classical until each IdP moves.
- Webhook signatures are HMAC-SHA256 and Vault uses AES-256-GCM. Both are symmetric and not exposed.

## Sources

- https://workos.com/blog/workos-and-the-move-to-post-quantum-cryptography
- https://workos.com/docs/reference/authkit/session-tokens
- https://workos.com/blog/developers-guide-jwks
