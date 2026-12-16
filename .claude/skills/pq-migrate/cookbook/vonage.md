# Vonage: Communications APIs, Video API, SIP

As of: 2026-12-13
Bucket: key-exchange

Every Vonage API host refused a hybrid-only handshake on 13 December 2026: `api.nexmo.com`, `rest.nexmo.com`, `api.vonage.com`, the regional `api-us`, `api-eu` and `api-ap` hosts, the Video API hosts and the Client SDK websocket hosts. They negotiate TLS 1.3 with X25519, and SIP on port 5061 is TLS 1.2 only, so each hop is `classical` with Vonage as owner and no SDK setting changes it. Application JWTs are RS256 only, and no Vonage statement on post-quantum was found. What you control is what you send, what you record, and end-to-end encryption for video sessions.

## Detect

- SDKs: npm `@vonage/server-sdk`, `@vonage/client-sdk`, `nexmo`, `opentok`, PyPI `vonage`, `opentok`, Go `github.com/vonage/vonage-go-sdk`, Ruby gems `vonage`, `opentok`, PHP `vonage/client`, Java `com.vonage:server-sdk`, .NET `Vonage`, the `@vonage/cli` binary `vonage`.
- Files: `.vonagerc`, `.vonage/config.json`, an application `private.key`.
- Hosts: `api.nexmo.com`, `rest.nexmo.com`, `api.vonage.com`, `api-<region>.vonage.com`, `video.api.vonage.com`, `api.opentok.com`, `<domain>.sip-<region>.vonage.com`.
- Env var names: `VONAGE_API_KEY`, `VONAGE_API_SECRET`, `VONAGE_APPLICATION_ID`, `VONAGE_PRIVATE_KEY`, `VONAGE_API_SIGNATURE_SECRET`, and the older `NEXMO_` forms. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE '[a-z0-9.-]+\.(nexmo|opentok)\.com|[a-z0-9.-]+\.vonage\.com|@vonage/[a-z-]+|vonage-go-sdk|com\.vonage:(client|server-sdk)|(VONAGE|NEXMO)_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
git ls-files | grep -E '(^|/)(private\.key|\.vonagerc)$'                 # an application key in the repo. Report the path only
for h in api.nexmo.com rest.nexmo.com api.vonage.com api-<region>.vonage.com video.api.vonage.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
openssl s_client -connect <domain>.sip-<region>.vonage.com:5061 </dev/null 2>&1 | grep -m1 -oE 'New, TLSv1\.[0-9]'   # SIP over TLS. TLSv1.2 = classical
```

| Item | Status, 13 December 2026 |
| --- | --- |
| `api.nexmo.com`, `rest.nexmo.com`, `api.vonage.com`, `api-us.nexmo.com`, `api-eu.nexmo.com`, `messages-sandbox.nexmo.com` | `classical`. TLS 1.3 with X25519. Hybrid-only offer closed with no group. Owner `vendor`. |
| `api-us`, `api-eu`, `api-ap`, and the pinned `-3` and `-4` hosts under `vonage.com` | `classical`. Same result. Owner `vendor`. |
| Video API: `video.api.vonage.com`, `api.opentok.com`, `anvil.opentok.com` | `classical`. Same result. Owner `vendor`. |
| Client SDK websockets: `ws-us-3.vonage.com`, `ws-eu-3.vonage.com` | `classical`. Same result. Owner `vendor`. |
| SIP over TLS: `sip-us`, `sip-eu`, `sip-ap` under `vonage.com`, and `sip.nexmo.com`, port 5061 | `classical`. TLS 1.2 only, alert 70 on a TLS 1.3 offer. Owner `vendor`. |
| Application JWT (`private.key`) | `classical`. RS256 is the only algorithm. Owner `vendor`. See [jwt-jose.md](jwt-jose.md). |
| Signed webhooks | HS256 with your signature secret. Symmetric, not exposed. |
| `dashboard.nexmo.com`, `dashboard.vonage.com` | `pq`. The dashboard result says nothing about the API hosts. |

## Fix

1. Record every Vonage API, Video and SIP host as `classical`, owner `vendor`, with the refused probe as evidence.
2. `local` Video API: turn on end-to-end encryption for routed sessions. Create the session with `e2ee` set to `true` and give every client the same encryption secret. Media is then AES-256 under a secret you hand out, so it does not depend on the TLS or DTLS key exchange `[inferred]`. Archiving, live broadcast, Experience Composer, Audio Connector and SIP Interconnect stop working in those sessions. Show the diff.
3. `local` Do not send secrets that stay valid for years over SMS, voice or the Messages API. A one-time code expires. A password, recovery code or account number does not `[inferred]`.
4. `local` Record only the calls that need it. Recordings are fetched from `api.nexmo.com/v1/files/` over the classical hop. Once downloaded, keep them encrypted, see [age.md](age.md) `[inferred]`.
5. `key` Keep the application private key out of the repo and keep JWT lifetimes short. Count the files that name it, never print it.
6. `remote` Ask Vonage support for a date for `X25519MLKEM768` on the API hosts.

## Verify

Rerun the host loop with every regional host your code sets. A host is `pq` only when both probes from the endpoint check print `X25519MLKEM768`. For video, confirm the session was created with `e2ee` and that a client with the wrong secret cannot decode media.

## Quiet failures

- The API hosts end a hybrid-only offer with a `close_notify` alert, not alert 40. It is still a refusal. The same host completes with X25519 when the hybrid is offered beside it.
- SIP trunks also accept UDP and TCP on 5060 in plain text. With SRTP the media keys travel in the signaling, so a recorded TLS 1.2 SIP session exposes the audio `[inferred]`.
- WebRTC media for the Client SDK and Video API runs over DTLS-SRTP. This check does not cover it.
- Webhook delivery is a separate hop where Vonage is the client. Your server only decides what it accepts. See [nginx.md](nginx.md).
- The legacy `nexmo` package and the `opentok` SDKs talk to the same hosts. A newer SDK or runtime does not change the result.
- `api-sg.nexmo.com` and `api-ap.nexmo.com` did not resolve on 13 December 2026. Treat an old config that names them as `unknown`.

## Sources

- https://developer.vonage.com/en/getting-started/concepts/authentication
- https://developer.vonage.com/en/getting-started/concepts/webhooks
- https://developer.vonage.com/en/voice/voice-api/concepts/regions
- https://developer.vonage.com/en/sip/technical-details
- https://developer.vonage.com/en/video/guides/end-to-end-encryption/overview
- https://developer.vonage.com/en/voice/voice-api/code-snippets/recording-calls/download-a-recording
