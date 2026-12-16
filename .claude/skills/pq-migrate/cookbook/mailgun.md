# Mailgun

As of: 2026-12-08
Bucket: key-exchange

On 8 December 2026 Mailgun's SMTP relay on ports 587 and 2525 negotiated `X25519MLKEM768` in the US and EU regions. Port 465 and the HTTP API refused it. That makes the owner `you`: use 587. Mailgun's MX accepts the hybrid, but its outbound delivery used TLS 1.2 in a 2026 test `[reported]`.

## Detect

- SDKs: `mailgun.js`, `mailgun-js` (deprecated), `mailgun` (PyPI), `mailgun/mailgun-php`, `mailgun-go`, `mailgun-ruby`.
- Hosts: `api.mailgun.net`, `api.eu.mailgun.net`, `smtp.mailgun.org`, `smtp.eu.mailgun.org`, MX `mxa.mailgun.org`, `mxb.mailgun.org`, `mxa.eu.mailgun.org`, `mxb.eu.mailgun.org`.
- Env names: `MAILGUN_API_KEY`, `MAILGUN_DOMAIN`, `MAILGUN_WEBHOOK_SIGNING_KEY`, `MAILGUN_*`. Report names only.

## Check

```bash
openssl s_client -starttls smtp -connect smtp.mailgun.org:587 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect smtp.mailgun.org:465 -servername smtp.mailgun.org -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect api.mailgun.net:443 -servername api.mailgun.net -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
grep -rnE 'smtp(\.eu)?\.mailgun\.org.{0,40}465|MAILGUN_SMTP_PORT' . 2>/dev/null
```

| Host or hop | Status, probed 2026-12-08 |
| --- | --- |
| `smtp.mailgun.org`, `smtp.eu.mailgun.org` 587, 2525 | `pq` |
| `smtp.mailgun.org`, `smtp.eu.mailgun.org` 465 | `classical`. Owner `you`: move to 587. |
| `api.mailgun.net`, `api.eu.mailgun.net` 443 | `classical`. Owner `you` while SMTP fits, else `vendor`. |
| `app.mailgun.com` 443 (dashboard) | `pq` |
| MX hosts, port 25 | `unknown` here (port 25 blocked). Mailgun accepted the hybrid inbound in 2026 scans `[reported]`. |
| Mailgun delivering to recipients | `classical`, owner `vendor`. It negotiated TLS 1.2 with X25519 in a September 2026 test `[reported]`. |
| Webhooks | HMAC-SHA256 with the webhook signing key. Symmetric, not a finding. |
| DKIM | RSA 1024 or 2048. Automatic Sender Security uses 2048 and rotates every 120 days. No Ed25519 found. |

## Fix

1. `local` Make your client offer the hybrid: [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
2. `local` SMTP clients on 465: switch to 587 with STARTTLS required. Show the diff.
3. `local` Where message bodies cross the API: send over SMTP 587 instead `[inferred]`. Otherwise record Mailgun as owner of the API row.
4. `key` DKIM at 1024: turn on Automatic Sender Security, or create a 2048-bit key in Domain Settings > DNS records > Create new DKIM (API: `POST /v1/dkim/keys` with `bits=2048`). Keep the old key until a test message signs with the new one. Background: [dkim.md](dkim.md).
5. `local` Outbound delivery: set the `X-Mailgun-Require-TLS: true` header on sensitive mail so Mailgun refuses plaintext. It does not raise the TLS version `[inferred]`. Record Mailgun as owner.

## Verify

Rerun the Check block. A test message shows `dkim=pass` with the new selector, and a 2048-bit key in DNS.

## Quiet failures

- 587 passing and 465 failing on the same host means a client's port choice decides the finding.
- Under a receiver that allowed only post-quantum groups, Mailgun delivered in plaintext `[reported]`. Require TLS where it matters.

## Sources

- https://documentation.mailgun.com/docs/mailgun/user-manual/sending-messages/send-smtp
- https://documentation.mailgun.com/docs/mailgun/user-manual/domains/dkim_security
- https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/domain-keys/post-v1-dkim-keys
- https://documentation.mailgun.com/docs/mailgun/user-manual/webhooks/securing-webhooks
- https://documentation.mailgun.com/docs/mailgun/user-manual/receive-forward-store/receive-http
- https://www.mailgun.com/security/
- https://arxiv.org/abs/2610.36145
