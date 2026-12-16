# Microsoft 365: Exchange Online MX, SMTP submission, Graph mail API

As of: 2026-12-08
Bucket: key-exchange

On 8 December 2026 every Exchange Online and Microsoft Graph host tested refused `X25519MLKEM768`. There is no tenant setting for it. Microsoft's stated goal is post-quantum products and services by 2029. Once your client offers the hybrid, the owner is `vendor`.

## Detect

- MX: `dig +short MX <domain>` returns `*.mail.protection.outlook.com` or `*.mx.microsoft`.
- Hosts in code or config: `smtp.office365.com`, `smtp-legacy.office365.com`, `smtp-hve.office365.com`, `outlook.office365.com`, `graph.microsoft.com` with `/sendMail` or `/messages`.
- SDKs: `@microsoft/microsoft-graph-client`, `@microsoft/msgraph-sdk`, `msgraph-sdk` (Python), `Microsoft.Graph` (NuGet), `msgraph-sdk-go`, `com.microsoft.graph`. Subscriptions with `includeResourceData`.
- Env names such as `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `SMTP_HOST`. Report names only.

## Check

```bash
openssl s_client -starttls smtp -connect smtp.office365.com:587 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect graph.microsoft.com:443 -servername graph.microsoft.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls smtp -connect <mx-host>:25 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # needs outbound port 25
```

DKIM key sizes, in Exchange Online PowerShell: `Get-DkimSigningConfig | Format-List Name,Selector1KeySize,Selector2KeySize`.

| Host or hop | Status, probed 2026-12-08 |
| --- | --- |
| `smtp.office365.com`, `smtp-legacy.office365.com`, `smtp-hve.office365.com` 587 | `classical`, owner `vendor` (4 addresses tested) |
| `outlook.office365.com` 993 and 443, `outlook.office.com` 443 | `classical`, owner `vendor` |
| `graph.microsoft.com`, `login.microsoftonline.com` 443 | `classical`, owner `vendor` (8 addresses tested) |
| MX hosts, port 25 | `unknown` here (port 25 blocked). All 259 Microsoft 365 MX endpoints ended on P-384 in a 1 November 2026 scan `[reported]`. |
| Exchange Online delivering to other domains | `classical`. It offered P-256 and no post-quantum group in a September 2026 test `[reported]`. |
| Graph rich notifications | Resource data is encrypted to your certificate, which must be RSA 2048 to 4096. `classical`, owner `vendor`. |
| DKIM | RSA 1024 (the PowerShell default) or 2048. No Ed25519. |

## Fix

1. `local` Make your client offer the hybrid so the refusal is provably Microsoft's: [nodejs.md](nodejs.md), [python.md](python.md), [java.md](java.md). Windows and .NET use Schannel: [os-defaults.md](os-defaults.md).
2. `remote` Record Microsoft as owner for every row above, with the probe output as proof. No setting moves them. Recheck at each sweep.
3. `key` DKIM at 1024: `Rotate-DkimSigningConfig -Identity <domain> -KeySize 2048`. It applies to the next selector, so run it again after the next rotation to move both. Rollback: rotate with `-KeySize 1024`. Background: [dkim.md](dkim.md).
4. `local` Graph rich notifications: keep the RSA private key in a vault and rotate it. Drop `includeResourceData` where IDs are enough. That keeps message bodies out of the webhook entirely.

## Verify

Rerun the Check block. Move a row to `pq` only when the probe prints `X25519MLKEM768`. DKIM: both selector key sizes read 2048.

## Quiet failures

- Outlook on macOS offered the hybrid to Gmail but still went classical, because it reached Gmail through a Microsoft relay `[reported]`. Outlook on Windows used TLS 1.2.
- Basic auth for SMTP AUTH turns off by default at the end of December 2026. Apps that break may be moved to another relay in a hurry. Probe whatever they move to.
- Hybrid Exchange on-premises connectors use the server's own TLS stack. See [os-defaults.md](os-defaults.md).

## Sources

- https://www.microsoft.com/en-us/security/blog/2026/06/30/microsoft-advances-quantum-safe-security-as-the-risk-timeline-shifts/
- https://learn.microsoft.com/en-us/defender-office-365/email-authentication-dkim-configure
- https://learn.microsoft.com/en-us/graph/change-notifications-with-resource-data
- https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835
- https://learn.microsoft.com/en-us/exchange/security-and-compliance/how-dane-secures-email
- https://arxiv.org/abs/2612.10319
- https://arxiv.org/abs/2610.36145
