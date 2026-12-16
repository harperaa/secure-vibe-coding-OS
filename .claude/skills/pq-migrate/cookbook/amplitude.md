# Amplitude

As of: 2026-12-13
Bucket: key-exchange

Amplitude is split. On 13 December 2026 the Experiment hosts, the script CDN and the Session Replay config hosts negotiated `X25519MLKEM768`. The event ingestion hosts refused a hybrid-only offer, and the query, export, privacy and admin API hosts accept TLS 1.2 only. Those are `classical` with Amplitude as owner, in both the US and EU regions. What you control is your SDK runtime for the Experiment hosts, and what you put in an event. No Amplitude statement on post-quantum was found.

## Detect

- SDKs: npm `@amplitude/analytics-browser`, `@amplitude/analytics-node`, `@amplitude/analytics-react-native`, `@amplitude/experiment-js-client`, `@amplitude/experiment-node-server`, `@amplitude/session-replay-browser`, legacy `amplitude-js`, PyPI `amplitude-analytics`, `amplitude-experiment`, Go `github.com/amplitude/analytics-go`, Java `com.amplitude:java-sdk`, Android `com.amplitude:analytics-android`.
- `ampli` on `PATH`, and an `ampli.json` file.
- Hosts: `*.amplitude.com`. A `serverUrl` or `serverZone` option in SDK setup.
- Env var names that start with `AMPLITUDE_`, such as `AMPLITUDE_API_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. The loop sends the hybrid-only offer, then the mixed offer:

```bash
grep -rnoE '[a-z0-9.-]+\.amplitude\.com|@amplitude/[a-z-]+|amplitude-(js|analytics|experiment)|AMPLITUDE_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api2.amplitude.com api.eu.amplitude.com api-sr.amplitude.com api.lab.amplitude.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s offer=%s ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no answer'; done; done
openssl s_client -connect amplitude.com:443 -servername amplitude.com </dev/null 2>&1 | grep -E '^Protocol|Peer Temp Key'   # TLSv1.2 is always classical
```

- `pq`: both offers print `X25519MLKEM768`.
- `classical`, owner `vendor`: the hybrid-only offer prints no group (`<NULL>` or `NID: 0`) and the mixed offer prints `X25519`, or the plain connection prints `TLSv1.2`.
- `unknown`: `no answer` on both offers and no plain connection.

| Host, 13 December 2026 | Status |
| --- | --- |
| `api2.amplitude.com`, `api.amplitude.com`, `api.eu.amplitude.com` (HTTP V2, Batch, Attribution) | `classical`, X25519. Hybrid-only offer refused. Owner `vendor`. |
| `api-sr.amplitude.com` (Session Replay uploads) | `classical`, X25519. Refused. Owner `vendor`. |
| `amplitude.com`, `analytics.eu.amplitude.com` (Dashboard REST, Export, Taxonomy, Cohorts) | `classical`. TLS 1.2 only, P-256. Owner `vendor`. |
| `analytics.amplitude.com`, `app.amplitude.com`, `app.eu.amplitude.com` (web app) | `classical`. TLS 1.2 only, P-256. Owner `vendor`. |
| `data-api`, `core`, `privacy`, `developer-api`, `experiment` (Experiment Management), each with its `.eu` host, and `profile-api.amplitude.com` | `classical`. TLS 1.2 only, P-256. Owner `vendor`. |
| `api.lab.amplitude.com`, `flag.lab.amplitude.com`, `cohort-v2.lab.amplitude.com` (Experiment evaluation, flags, cohorts), each with its `.lab.eu` host | `pq`. |
| `cdn.amplitude.com`, `sr-client-cfg.amplitude.com`, `sr-client-cfg.eu.amplitude.com` | `pq`. |
| Your domain proxy (`serverUrl` set to your own domain) | Yours for the visitor hop. The proxy still calls `api2.amplitude.com`, which is classical. |

## Fix

1. Ingestion, Session Replay upload, query, export and admin hosts: record as `classical`, owner `vendor`, with the refused probe as evidence. There is no fix on your side.
2. `local` Send less. Events are recorded in transit today and stay readable later, and user IDs, emails, device IDs, location and behavior history do not expire. Keep personal and payment details out of event and user properties. Use an internal ID as `user_id`, not an email `[inferred]`. Show the diff.
3. `local` Session Replay sends page content to a classical host. Mask or block inputs and sensitive elements before you record real users.
4. `local` Experiment hosts are hybrid, so your runtime decides that hop. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
5. `local` Export and Dashboard REST calls return raw event and user data over a TLS 1.2 hop. Pull only the date ranges and fields a job needs `[inferred]`. Show the diff.
6. `key` The API key and secret key for the Export and Dashboard REST APIs cross a TLS 1.2 hop on every call. Rotate the secret key on a schedule `[inferred]`. Count the files that name it, never print it.

## Verify

Rerun the host loop for your region. Then run your runtime's client check for the Experiment SDK.

## Quiet failures

- A passing Experiment check says nothing about Analytics. Flags arrive over a hybrid hop and events leave over a classical one.
- `cdn.amplitude.com` passing only covers loading the script.
- A domain proxy moves the visitor hop to your server and adds a classical hop behind it.
- EU projects use `.eu` hosts with the same result. Without `serverZone` set to EU, Session Replay uploads go to the US host.
- Warehouse imports and exports make Amplitude the client. Your warehouse's endpoint sets the groups on that hop.

## Sources

- https://amplitude.com/docs/apis
- https://amplitude.com/docs/apis/analytics/http-v2
- https://amplitude.com/docs/analytics/domain-proxy
- https://amplitude.com/docs/session-replay/session-replay-standalone-sdk
- https://amplitude.com/docs/sdks/experiment-sdks/experiment-javascript
- https://amplitude.com/docs/experiment/infra/evaluation-proxy
