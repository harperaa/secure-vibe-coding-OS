# Airtable

As of: 2026-12-13
Bucket: key-exchange

Airtable's API hosts accept TLS 1.2 only. On 13 December 2026 `api.airtable.com` and `content.airtable.com` negotiated TLS 1.2 with P-256 and refused every TLS 1.3 offer, so they are `classical` with Airtable as owner. The web app and OAuth host `airtable.com` and the attachment download host negotiated `X25519MLKEM768`. No SDK or runtime change fixes the API hop. What you control is what you store in a base, what you send through the API, and how long tokens live. No Airtable statement on post-quantum was found.

## Detect

- SDKs: npm `airtable`, `@airtable/blocks`, PyPI `pyairtable`.
- Hosts: `api.airtable.com/v0/`, `content.airtable.com`, `airtable.com/oauth2/v1/`, `v5.airtableusercontent.com`.
- Webhook receivers that check the `X-Airtable-Content-MAC` header.
- Env var names that start with `AIRTABLE_`, such as `AIRTABLE_API_KEY`, `AIRTABLE_TOKEN` and `AIRTABLE_BASE_ID`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. The first loop shows the protocol a normal client gets. The second sends the hybrid-only offer, then the mixed offer:

```bash
grep -rnoE '(api|content)\.airtable\.com|airtableusercontent\.com|"airtable": *"|@airtable/blocks|pyairtable|AIRTABLE_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api.airtable.com content.airtable.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h </dev/null 2>&1 | grep -E '^Protocol|Peer Temp Key' | tr '\n' ' '; echo; done
for h in api.airtable.com airtable.com v5.airtableusercontent.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s offer=%s ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no answer'; done; done
```

- `pq`: both offers print `X25519MLKEM768`.
- `classical`, owner `vendor`: the first loop prints `Protocol: TLSv1.2` and both TLS 1.3 offers print no group (`<NULL>` or `NID: 0`). TLS 1.2 has no hybrid groups.
- `unknown`: no protocol line and no group. The host was not reached.

| Item, 13 December 2026 | Status |
| --- | --- |
| `api.airtable.com` (REST API, metadata, webhook payloads) | `classical`. TLS 1.2 only, P-256. Every TLS 1.3 offer refused. Owner `vendor`. |
| `content.airtable.com` (attachment upload) | `classical`. TLS 1.2 only, P-256. Owner `vendor`. |
| `airtable.com` (web app, OAuth authorize and token endpoints) | `pq`. |
| `v5.airtableusercontent.com` (attachment downloads) | `pq`. The URLs expire 2 hours after the API returns them. |
| Webhook pings to your server | Airtable is the client and your server sets the groups. A ping holds the base ID, webhook ID and a timestamp, no record data. The MAC is HMAC-SHA256, symmetric. |
| Your runtime | No effect on the API hop. It decides the hops to `airtable.com` and the download host. |

## Fix

1. API hosts: record as `classical`, owner `vendor`. The evidence is the `Protocol: TLSv1.2` line and the refused TLS 1.3 offers. There is no fix on your side.
2. `local` Every record read or written through the API crosses the classical hop in full. Keep passwords, API keys, government IDs, health and payment details, and anything that must stay private for years out of bases that scripts and integrations reach `[inferred]`. Ask for only the fields a job needs with the `fields` parameter. Show the diff.
3. `key` Attachments that must stay private: encrypt them before upload with [age.md](age.md). Airtable then stores and serves ciphertext, and previews stop working.
4. `key` A personal access token rides in the `Authorization` header of every API call. Scope each token to the bases it needs and rotate it on a schedule `[inferred]`. Count the files that name it, never print it.
5. `local` Integrations: prefer OAuth. The token endpoint is on `airtable.com`, which is hybrid, and access tokens expire after 60 minutes `[inferred]`. Make sure the runtime offers the hybrid on that hop. See [nodejs.md](nodejs.md), [python.md](python.md).

## Verify

Rerun both loops. The API finding moves to `pq` only when `api.airtable.com` prints `X25519MLKEM768` on both offers.

## Quiet failures

- The web app is hybrid, so a browser check passes while every script and integration uses the classical API host.
- No-code connectors and sync tools call `api.airtable.com` from their own servers. That hop is classical and neither end is yours `[inferred]`.
- Attachment downloads are hybrid, but the record that lists the URL arrives over the classical API. Anyone holding the URL can fetch the file for 2 hours.
- Legacy API keys stopped working on 1 February 2024. A hit on `AIRTABLE_API_KEY` is usually a personal access token under the old name `[inferred]`.
- Encrypting cell values yourself breaks search, filters and formulas. Keep the sensitive value in another system and store a reference.

## Sources

- https://airtable.com/developers/web/api/authentication
- https://airtable.com/developers/web/api/upload-attachment
- https://airtable.com/developers/web/api/oauth-reference
- https://airtable.com/developers/web/api/webhooks-overview
- https://airtable.com/developers/web/api/field-model
- https://support.airtable.com/docs/airtable-security-practices
