# Microsoft Entra ID

As of: 2026-12-08
Bucket: key-exchange

Every Entra sign-in host tested on 8 December 2026 reset the connection when offered only `X25519MLKEM768`, and negotiated `secp384r1` by default. Tokens are signed `RS256` and the SAML certificate is RSA 2048. Microsoft lists Entra authentication in phase 2 of its Quantum Safe Program, with early adoption by 2029 and no Entra date. Microsoft owns all of it.

## Detect

- npm: `@azure/msal-browser`, `@azure/msal-node`, `@azure/msal-react`, `@azure/msal-angular`, `passport-azure-ad`
- PyPI `msal`. Go `github.com/AzureAD/microsoft-authentication-library-for-go`. Java `com.microsoft.azure:msal4j`. .NET `Microsoft.Identity.Client`, `Microsoft.Identity.Web`. Ruby `omniauth-entra-id`. PHP `thenetworg/oauth2-azure`
- Env var names: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`. The same names also drive other Azure SDK auth, so confirm with a host match
- Hosts: `login.microsoftonline.com`, `login.microsoft.com`, `login.windows.net`, `sts.windows.net`, `<tenant>.ciamlogin.com`, `<tenant>.b2clogin.com`, `login.microsoftonline.us`
- Terraform: `azuread_application`, `azuread_service_principal`, `azuread_application_password`

## Check

```bash
openssl s_client -connect login.microsoftonline.com:443 -servername login.microsoftonline.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'group: X25519MLKEM768'   # no output = classical
openssl s_client -connect <custom-url-domain>:443 -servername <custom-url-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'group: X25519MLKEM768'   # External ID or B2C custom domain
curl -s https://login.microsoftonline.com/<tenant-id>/v2.0/.well-known/openid-configuration | grep -oE '"id_token_signing_alg_values_supported" *: *\[[^]]*\]'
curl -s https://login.microsoftonline.com/<tenant-id>/federationmetadata/2007-06/federationmetadata.xml | tr -d '\n\r ' | grep -oE 'X509Certificate>[^<]+' | head -1 | cut -d'>' -f2 | base64 -d | openssl x509 -inform DER -noout -text | grep -E 'Public Key Algorithm|Public-Key'
```

Method: [openssl.md](openssl.md#check). A reset (`errno=54` on macOS) with no alert is a refusal.

| Host or item | Measured 8 December 2026 |
| --- | --- |
| `login.microsoftonline.com`, `login.microsoft.com`, `login.windows.net`, `login.microsoftonline.us`, `login.live.com` | `classical`, `secp384r1` |
| `graph.microsoft.com` | `classical`, `secp384r1` |
| `*.ciamlogin.com` (External ID), `*.b2clogin.com` (B2C) | `classical`, `secp384r1` |
| Token signing (v1 and v2 discovery) | `RS256` only, JWKS RSA |
| SAML signing (federation metadata) | RSA 2048, `rsa-sha256` |

- `pq`: the group line prints.
- `classical`: no output. Owner `vendor`.

## Fix

1. `local` Make sure your clients offer the hybrid so they switch when Microsoft does. MSAL on Windows uses Schannel, where it is off by default. See [os-defaults.md](os-defaults.md).
2. `remote` External ID and B2C custom URL domains run through your own Azure Front Door. Set its TLS policy to `Standard` as in [azure.md](azure.md#fix). The browser hop becomes hybrid. Front Door to `ciamlogin.com` stays classical `[inferred]`. Rollback: set the previous policy.
3. `remote` Record the sign-in hosts and token signing as `classical` with Microsoft as owner, with the handshake output as evidence.
4. `remote` Keep tokens short-lived with Conditional Access sign-in frequency and token lifetime policies. Rollback: restore the previous policy.
5. `local` Make verifiers select keys by `kid` from the JWKS and keep the `alg` list in config. See [jwt-jose.md](jwt-jose.md#fix).

## Verify

Rerun the hybrid-only handshake for each sign-in host and custom URL domain your apps use.

## Quiet failures

- Workload identity and client-credential flows hit the same classical hosts from servers, often carrying long-lived client secrets.
- Front Door passing says nothing about the origin hop to Entra.

## Sources

- https://www.microsoft.com/en-us/security/blog/2025/08/20/quantum-safe-security-progress-towards-next-generation-cryptography/
- https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-custom-url-domain
- https://learn.microsoft.com/en-us/azure/active-directory-b2c/custom-domain
- https://learn.microsoft.com/en-us/azure/frontdoor/tls-key-exchange-policy
