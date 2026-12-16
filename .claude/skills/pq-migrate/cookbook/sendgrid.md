# Twilio SendGrid

As of: 2026-12-08
Bucket: key-exchange

On 8 December 2026 the SendGrid SMTP relay negotiated `X25519MLKEM768` in both regions, but the v3 API refused it. No post-quantum statement from Twilio was found. An app on the API can move to SMTP, so the owner is `you` while that fits.

## Detect

- SDKs: `@sendgrid/mail`, `@sendgrid/client`, `sendgrid` (Python, Ruby, PHP), `sendgrid-go`, `sendgrid-java`, `SendGrid` (NuGet).
- Hosts: `api.sendgrid.com`, `api.eu.sendgrid.com`, `smtp.sendgrid.net`, `smtp.eu.sendgrid.net`, Inbound Parse MX `mx.sendgrid.net`.
- Env names: `SENDGRID_API_KEY`, `SENDGRID_*`. Report names only.
- DNS: `s1._domainkey` and `s2._domainkey` CNAMEs ending in `sendgrid.net`.

## Check

```bash
openssl s_client -connect api.sendgrid.com:443 -servername api.sendgrid.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls smtp -connect smtp.sendgrid.net:587 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
dig +short TXT s1._domainkey.<domain> | tr -d '" \n' | sed -n 's/.*p=\([^;]*\).*/\1/p' | base64 -d | openssl pkey -pubin -inform DER -noout -text | head -1
```

| Host or hop | Status, probed 2026-12-08 |
| --- | --- |
| `smtp.sendgrid.net` 587 (8 addresses), 465, 2525 | `pq` |
| `smtp.eu.sendgrid.net` 587 | `pq` |
| `app.sendgrid.com` 443 (dashboard) | `pq` |
| `api.sendgrid.com` 443 (8 addresses), `api.eu.sendgrid.com` 443 | `classical`. Owner `you` while SMTP fits, else `vendor`. |
| `mx.sendgrid.net` port 25, and SendGrid delivering to recipients | `unknown`. Port 25 is blocked here and no study names SendGrid. |
| Event Webhook and Inbound Parse signatures | ECDSA, not HMAC. A classical signature, owner `vendor`. No harvest risk. |
| DKIM | RSA 2048 for domains authenticated after May 2021. Older domains stay 1024 until re-authenticated. No Ed25519. |

## Fix

1. `local` Make your client offer the hybrid: [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
2. `local` Where message bodies cross the API: send over `smtp.sendgrid.net:587` (or `smtp.eu.sendgrid.net`) with STARTTLS required. The user name is `apikey` and the password comes from `SENDGRID_API_KEY`. Show the diff `[inferred]`. Otherwise record Twilio as owner of the API row.
3. `key` DKIM at 1024: re-authenticate the domain in Settings > Sender Authentication with a custom selector other than `s1`. Publish the new CNAMEs. Keep the old authentication until the new one verifies. Background: [dkim.md](dkim.md).
4. `remote` Refuse plaintext and TLS 1.2 delivery, since TLS 1.2 has no hybrid: `PATCH /v3/user/settings/enforced_tls` with `{"require_tls": true, "version": 1.3}`. Rollback: `{"require_tls": false}`. Expect bounces to old receivers.

## Verify

Rerun the Check block. DKIM prints `Public-Key: (2048 bit)` for the selector in use.

## Quiet failures

- The SMTP probe passing says nothing about the API. Each path is a separate finding.
- EU subuser keys only work on the EU hosts. A fallback to the global host may also change the data region.
- Webhook payloads arrive at your endpoint over TLS that SendGrid's client picks. Make your endpoint offer the hybrid ([nginx.md](nginx.md), [cloudflare.md](cloudflare.md)).

## Sources

- https://www.twilio.com/docs/sendgrid/for-developers/sending-email/integrating-with-the-smtp-api
- https://www.twilio.com/docs/sendgrid/api-reference/mail-send
- https://www.twilio.com/docs/sendgrid/for-developers/tracking-events/getting-started-event-webhook-security-features
- https://www.twilio.com/docs/sendgrid/for-developers/parsing-email/securing-your-parse-webhooks
- https://www.twilio.com/docs/sendgrid/ui/account-and-settings/migrating-to-2048-bit-domainkeys-identified-mail-dkim
- https://www.twilio.com/docs/sendgrid/for-developers/sending-email/enforced-tls
- https://support.sendgrid.com/hc/en-us/articles/35912462688795-How-to-Add-EU-IP-s-to-Twilio-SendGrid-Accounts
