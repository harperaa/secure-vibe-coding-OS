# Postmark

As of: 2026-12-08
Bucket: key-exchange

On 8 December 2026 every Postmark host tested refused `X25519MLKEM768`: the API, the transactional and broadcast SMTP relays, and the dashboard. No setting and no vendor statement were found, so the owner is `vendor`. Postmark's own docs say it signs with 1024-bit DKIM keys.

## Detect

- SDKs: `postmark` (npm, RubyGems), `postmarker` (Python, community), `wildbit/postmark-php`, `Postmark` (NuGet).
- Hosts: `api.postmarkapp.com`, `smtp.postmarkapp.com`, `smtp-broadcasts.postmarkapp.com`, inbound `inbound.postmarkapp.com`.
- Env names: `POSTMARK_SERVER_TOKEN`, `POSTMARK_API_TOKEN`, `POSTMARK_*`. Report names only.
- DNS: a TXT record at `<date>pm._domainkey.<domain>`.

## Check

```bash
openssl s_client -connect api.postmarkapp.com:443 -servername api.postmarkapp.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls smtp -connect smtp.postmarkapp.com:587 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
dig +short TXT <selector>pm._domainkey.<domain> | tr -d '" \n' | sed -n 's/.*p=\([^;]*\).*/\1/p' | base64 -d | openssl pkey -pubin -inform DER -noout -text | head -1
```

| Host or hop | Status, probed 2026-12-08 |
| --- | --- |
| `api.postmarkapp.com` 443 (3 addresses) | `classical`, owner `vendor` |
| `smtp.postmarkapp.com` 587, 2525 (3 addresses) | `classical`, owner `vendor` |
| `smtp-broadcasts.postmarkapp.com` 587, 2525 | `classical`, owner `vendor` |
| `account.postmarkapp.com` 443 | `classical`, owner `vendor` |
| `inbound.postmarkapp.com` port 25 | `unknown`. Port 25 is blocked here. |
| Postmark delivering to recipients | `unknown`. An ActiveCampaign engineer wrote in August 2026 that their KumoMTA senders offer a post-quantum key share, with an OpenSSL fallback for receivers that choke on it `[reported]`. |
| Webhooks | No signature. HTTP basic auth in the URL plus IP allowlisting. A shared secret, nothing to migrate. |
| DKIM | RSA 1024 per Postmark's docs. No key size option and no Ed25519. Some third parties say 2048, so read your own record. |

## Fix

1. `local` Make your client offer the hybrid so the refusal is provably Postmark's: [nodejs.md](nodejs.md), [python.md](python.md), [java.md](java.md).
2. `remote` Record Postmark as owner for every classical row, with the probe output as proof. Ask Postmark support for a post-quantum date and recheck at each sweep.
3. `key` DKIM: `POST /domains/<domainid>/rotatedkim` or the dashboard's rotate action replaces the key, but takes no size. If the record reads 1024, record Postmark as owner of the key size. Background: [dkim.md](dkim.md).
4. `local` Webhook endpoint: keep HTTPS with basic auth and make that endpoint offer the hybrid ([nginx.md](nginx.md), [cloudflare.md](cloudflare.md)).

## Verify

Rerun the Check block. Move a row to `pq` only when the probe prints `X25519MLKEM768`.

## Quiet failures

- SMTP on port 25 or 2525 with opportunistic STARTTLS can be stripped to plaintext. Require TLS in the client.
- Basic auth credentials sit in the webhook URL. They appear in logs and config. Report the file and line, never the value.

## Sources

- https://postmarkapp.com/developer/user-guide/send-email-with-smtp
- https://postmarkapp.com/developer/user-guide/inbound/configure-an-inbound-server
- https://postmarkapp.com/support/article/1091-how-do-i-set-up-dkim-for-postmark
- https://postmarkapp.com/guides/dkim
- https://postmarkapp.com/developer/api/domains-api
- https://postmarkapp.com/developer/webhooks/webhooks-overview
- https://www.mail-archive.com/mailop@mailop.org/msg27028.html
