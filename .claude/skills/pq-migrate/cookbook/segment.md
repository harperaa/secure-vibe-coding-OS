# Twilio Segment

As of: 2026-12-13
Bucket: key-exchange

Every Segment host that receives or returns customer data refused a hybrid-only offer on 13 December 2026: the Tracking API in both regions, the Public API, Source Functions, the Profile API and the web app. Only the CDN hosts that serve Analytics.js and SDK settings negotiated `X25519MLKEM768`. The owner is Twilio Segment, and no SDK option, region or runtime upgrade changes it. What you control is what you put in an event, and any proxy or warehouse of your own on the path. No Segment or Twilio statement on post-quantum was found.

## Detect

- SDKs: npm `@segment/analytics-next`, `@segment/analytics-node`, `@segment/analytics-react-native`, legacy `analytics-node`, PyPI `segment-analytics-python`, Go `github.com/segmentio/analytics-go`, Java `com.segment.analytics.java`, Kotlin `com.segment.analytics.kotlin`, Ruby gem `analytics-ruby`, PHP `segmentio/analytics-php`, .NET `Segment.Analytics.CSharp`.
- Hosts: `api.segment.io`, `events.eu1.segmentapis.com`, `api.segmentapis.com`, `eu1.api.segmentapis.com`, `fn.segmentapis.com`, `profiles.segment.com`, `cdn.segment.com`, `cdn-settings.segment.com`.
- The Analytics.js snippet. Its `cdn.segment.com` URL holds the write key in the path. Report the host only.
- Env var names such as `SEGMENT_WRITE_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. The loop sends the hybrid-only offer, then the mixed offer:

```bash
grep -rnoE '[a-z0-9.-]*\.segment(apis)?\.(io|com)|@segment/analytics-[a-z-]+|segmentio/analytics-[a-z]+|SEGMENT_WRITE_KEY' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api.segment.io events.eu1.segmentapis.com api.segmentapis.com cdn.segment.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s offer=%s ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no answer'; done; done
openssl s_client -connect profiles.segment.com:443 -servername profiles.segment.com </dev/null 2>&1 | grep -E '^Protocol|Peer Temp Key'   # TLSv1.2 is always classical
```

- `pq`: both offers print `X25519MLKEM768`.
- `classical`, owner `vendor`: the hybrid-only offer prints no group (`<NULL>` or `NID: 0`) and the mixed offer prints `X25519`.
- `unknown`: `no answer` on both offers, or the host is unreachable.

| Host, 13 December 2026 | Status |
| --- | --- |
| `api.segment.io` (Tracking API, US), `events.eu1.segmentapis.com` (Tracking API, EU) | `classical`, X25519. Hybrid-only offer refused. Owner `vendor`. |
| `api.segmentapis.com`, `eu1.api.segmentapis.com` (Public API), `fn.segmentapis.com` (Source Functions) | `classical`, X25519. Refused. Owner `vendor`. |
| `app.segment.com` (web app) | `classical`, X25519. Refused. Owner `vendor`. |
| `profiles.segment.com`, `profiles.euw1.segment.com` (Profile API) | `classical`. TLS 1.2 only, P-256. Owner `vendor`. |
| `cdn.segment.com`, `cdn-settings.segment.com` (Analytics.js, SDK settings) | `pq`. |
| Your custom proxy domain | Yours for the visitor hop. The proxy still calls `api.segment.io`, which is classical. |
| A warehouse you run as a destination | Segment is the client and your server sets the groups. What Segment's client offers is `unknown`. |

## Fix

1. Tracking, Public and Profile API hosts, Source Functions and the web app: record as `classical`, owner `vendor`, with the refused probe as evidence. There is no fix on your side.
2. `local` Send less. Events are recorded in transit today and stay readable later, and a person's ID, email, location and behavior history do not expire the way a token does. Keep emails, phone numbers, precise location, health and payment details out of `traits` and `properties` unless a destination needs them. Use an internal ID as `userId`, not an email `[inferred]`. Show the diff.
3. `local` Never put passwords, API keys, session tokens or full URLs with query strings in an event. Filter in your own code before the SDK call.
4. `remote` PostgreSQL you run as a Segment warehouse: enable the hybrid on the server as in [postgresql.md](postgresql.md) fix 1, with the rollback given there. This readies your side only.
5. `local` Custom proxy: check the visitor hop with the proxy's cookbook, for example [nginx.md](nginx.md) or [cloudflare.md](cloudflare.md). It does not change the hop from the proxy to Segment.
6. `key` Public API tokens cross a classical hop on every call. Rotate them on a schedule `[inferred]`. Count the files that name them, never print them.

## Verify

Rerun the host loop. The finding moves to `pq` only when both offers print `X25519MLKEM768` for the Tracking API host your SDK uses.

## Quiet failures

- `cdn.segment.com` passing says nothing about `api.segment.io`. The script arrives over a hybrid hop and the events leave over a classical one.
- A hybrid-capable browser or runtime changes nothing here. The server refuses the group.
- Segment's own controls, such as Privacy Portal blocking, act after the event has crossed the classical hop `[inferred]`.
- Twilio's `api.twilio.com` hosts are hybrid, see [twilio.md](twilio.md). Segment's hosts are separate and are not.
- EU workspaces use different hosts with the same result. Probe the host your SDK is configured with.

## Sources

- https://www.twilio.com/docs/segment/guides/regional-segment
- https://www.twilio.com/docs/segment/connections/sources/catalog/libraries/website/javascript/custom-proxy
- https://www.twilio.com/docs/segment/connections/sources/catalog/libraries/mobile/kotlin-android
- https://www.twilio.com/docs/segment/connections/functions/source-functions
- https://www.twilio.com/docs/segment/unify/profile-api
- https://docs.segmentapis.com/tag/Getting-Started
