# Resend

As of: 2026-12-08
Bucket: key-exchange

On 8 December 2026 Resend's API, dashboard and SMTP relay negotiated `X25519MLKEM768` on every port tested, matching Resend's statement of 7 December 2026. DKIM is still RSA 1024. Resend has announced 2048-bit keys with no date. Webhooks use HMAC-SHA256, which is symmetric and fine.

## Detect

- SDKs: `resend` (npm, PyPI, RubyGems), `resend-go`, `resend/resend-php`, `resend-java`, `Resend` (NuGet).
- Hosts: `api.resend.com`, `smtp.resend.com`.
- Env names: `RESEND_API_KEY`, `RESEND_*`. Report names only.
- DNS: TXT or CNAME at `resend._domainkey.<domain>`. An MX on `send.<domain>` ending in `amazonses.com`.

## Check

```bash
openssl s_client -connect api.resend.com:443 -servername api.resend.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls smtp -connect smtp.resend.com:587 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect smtp.resend.com:465 -servername smtp.resend.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
dig +short TXT resend._domainkey.<domain> | tr -d '" \n' | sed -n 's/.*p=\([^;]*\).*/\1/p' | base64 -d | openssl pkey -pubin -inform DER -noout -text | head -1
```

| Host or hop | Status, probed 2026-12-08 |
| --- | --- |
| `api.resend.com` 443 (2 addresses), `resend.com` 443 | `pq` |
| `smtp.resend.com` 465, 587, 2465, 2587 | `pq` |
| Receiving MX (the value your dashboard shows) | `unknown`. Port 25 is blocked here. |
| Resend delivering to recipients | `unknown`. Resend's statement does not cover it. The `send` subdomain MX points at SES, so the hop likely runs on SES `[inferred]`. |
| Webhooks | HMAC-SHA256 through Svix headers. Symmetric, not a finding. |
| DKIM | RSA 1024. No size option today. 2048 announced for new domains, with an upgrade path for existing ones. ML-DSA-44 planned once DKIM2 exists. |

## Fix

1. `local` Make your client offer the hybrid: [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md). The Resend hop is only `pq` when both ends offer it.
2. `local` SMTP clients: require TLS and prefer 465 or 587 over opportunistic ports.
3. `key` DKIM: record Resend as owner of the 1024-bit key until the upgrade ships. When the dashboard shows new records, publish them. The old key signs until they verify, so no rollback step is needed. Background: [dkim.md](dkim.md).
4. `local` Webhook and inbound endpoints are yours. Make them offer the hybrid ([nginx.md](nginx.md), [cloudflare.md](cloudflare.md)).

## Verify

Rerun the Check block. After the DKIM upgrade the last line prints `Public-Key: (2048 bit)`.

## Quiet failures

- The 2048 rollout has no date. The knowledge base page still says 2048 is not supported. Read your own record.
- A self-hosted relay between your app and Resend is a separate hop. See [postfix.md](postfix.md).

## Sources

- https://resend.com/blog/resend-and-post-quantum-cryptography-for-email
- https://resend.com/docs/knowledge-base/do-i-need-2048-dkim
- https://resend.com/docs/send-with-smtp
- https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests
- https://resend.com/docs/dashboard/receiving/introduction
- https://resend.com/docs/knowledge-base/cloudflare
