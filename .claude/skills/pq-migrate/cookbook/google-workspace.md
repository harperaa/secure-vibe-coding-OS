# Google Workspace and Gmail: MX, SMTP submission, Gmail API

As of: 2026-12-08
Bucket: key-exchange

On 8 December 2026 every Gmail submission, IMAP and API host tested negotiated `X25519MLKEM768`. Google says Gmail SMTP is post-quantum. The gaps are your own client, mail that Gmail sends on to other domains (Google owns that hop), and DKIM keys left at 1024 bits.

## Detect

- MX `smtp.google.com`, `aspmx.l.google.com` or `*.googlemail.com`. Hosts in code: `smtp.gmail.com`, `smtp-relay.gmail.com`, `imap.gmail.com`, `gmail.googleapis.com`.
- SDKs: `@googleapis/gmail`, `googleapis` with `gmail(`, `google-api-python-client` with `build("gmail"`, `google.golang.org/api/gmail/v1`, `google-api-services-gmail`. Nodemailer with `service: "gmail"`.
- Env names such as `GMAIL_*`, `GOOGLE_APPLICATION_CREDENTIALS`, or `SMTP_HOST` set to a Google host. Report names only, never values.

## Check

```bash
openssl s_client -starttls smtp -connect smtp.gmail.com:587 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect smtp-relay.gmail.com:465 -servername smtp-relay.gmail.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect gmail.googleapis.com:443 -servername gmail.googleapis.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls smtp -connect <mx-host>:25 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # needs outbound port 25
dig +short TXT google._domainkey.<domain> | tr -d '" \n' | sed -n 's/.*p=\([^;]*\).*/\1/p' | base64 -d | openssl pkey -pubin -inform DER -noout -text | head -1
```

| Host or hop | Status, probed 2026-12-08 |
| --- | --- |
| `smtp.gmail.com` 587, 465 | `pq` |
| `smtp-relay.gmail.com` 587, 465 | `pq` |
| `imap.gmail.com` 993 | `pq` |
| `gmail.googleapis.com`, `www.googleapis.com`, `oauth2.googleapis.com`, `mail.google.com` 443 | `pq` |
| MX hosts, port 25 | `unknown` here (port 25 blocked on the test network). All 88 Google MX endpoints chose the hybrid in a 1 November 2026 scan `[reported]`. Rerun from a host with port 25 open. |
| Gmail delivering to other domains | `classical`, owner `vendor`. Gmail's outbound ClientHello offered no post-quantum group in a September 2026 test `[reported]`. |
| DKIM | RSA 1024 or 2048. No Ed25519 option. |
| Gmail push via Pub/Sub | Google-signed RS256 JWT. A signature, not key exchange. See [jwt-jose.md](jwt-jose.md). |

## Fix

1. `local` Make your client offer the hybrid. SMTP and API libraries use the runtime's TLS: [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md). An MTA relaying to Google: [postfix.md](postfix.md).
2. `remote` SMTP relay service: Admin console > Apps > Google Workspace > Gmail > Routing > SMTP relay service > tick Require TLS encryption, and point servers at `smtp-relay.gmail.com:587`. Rollback: untick it.
3. `key` DKIM still at 1024: Admin console > Apps > Google Workspace > Gmail > Authenticate email > Generate new record, 2048 bits, with a new selector prefix. Publish the TXT record, then Start authentication. Keep the old TXT record for a week so mail in flight still verifies. Background: [dkim.md](dkim.md).
4. `remote` Outbound to other domains: nothing to configure. Record Google as owner with the study below as proof. Recheck at the next sweep.

## Verify

Rerun the Check block. DKIM: the last line prints `Public-Key: (2048 bit)` and a test message shows `dkim=pass` for the new selector in `Authentication-Results`.

## Quiet failures

- A filtering gateway in front of Workspace (Proofpoint, Mimecast, Barracuda) answers your MX instead of Google. Those showed no post-quantum support in 2026 scans `[reported]`. Probe the hosts your MX record actually names.
- A backup MX that is not Google gives senders a classical path.
- Apple Mail on macOS and Outlook on Windows used TLS 1.2 against Gmail in a September 2026 test, so no hybrid is possible from them `[reported]`. Gmail web, Android and iOS negotiated it.

## Sources

- https://cloud.google.com/blog/products/identity-security/moving-to-post-quantum-cryptography-how-enterprises-can-prepare-now
- https://cloud.google.com/blog/products/identity-security/pqc-in-plaintext-google-clouds-post-quantum-cryptography-roadmap
- https://knowledge.workspace.google.com/admin/security/set-up-dkim
- https://support.google.com/a/answer/2956491
- https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions
- https://arxiv.org/abs/2612.10319
- https://arxiv.org/abs/2610.36145
