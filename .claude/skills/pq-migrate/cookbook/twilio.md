# Twilio

As of: 2026-12-08
Bucket: key-exchange

Twilio's REST API hosts, including the regional edges, negotiated `X25519MLKEM768` on 8 December 2026. The hop is `pq` when your HTTP client offers the hybrid, so your runtime decides it. Webhook signatures are HMAC, symmetric and not exposed. No Twilio statement on post-quantum was found. The status here comes from the live probe. For Twilio SendGrid, see [sendgrid.md](sendgrid.md).

## Detect

- SDKs: npm `twilio`, `@twilio/voice-sdk`, `@twilio/conversations`, PyPI `twilio`, Go `github.com/twilio/twilio-go`, Ruby gem `twilio-ruby`, PHP `twilio/sdk`, Java `com.twilio.sdk:twilio`, .NET `Twilio`.
- Hosts: `api.twilio.com`, `*.twilio.com` product hosts (`verify`, `conversations`, `messaging`), regional `api.<edge>.<region>.twilio.com`.
- Env var names: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_API_KEY`, `TWILIO_API_SECRET`, `TWILIO_EDGE`, `TWILIO_REGION`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE '[a-z.]*twilio\.com|"twilio":|twilio-go|twilio-ruby|twilio/sdk|TWILIO_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api.twilio.com verify.twilio.com conversations.twilio.com api.dublin.ie1.twilio.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `api.twilio.com`, `verify`, `conversations`, Dublin and Sydney edges | `pq`. |
| Webhook signatures (`X-Twilio-Signature`) | HMAC-SHA1 by default, HMAC-SHA256 with a shared key. Symmetric, not exposed. |
| Your client | Decides the hop. Run your runtime's client check. |

## Fix

1. `local` Make sure the runtime behind the SDK offers the hybrid. Node.js 24.5 or 22.20, Go 1.24, Python and Ruby on OpenSSL 3.5. See [nodejs.md](nodejs.md), [go.md](go.md), [python.md](python.md), [java.md](java.md), [php.md](php.md), [ruby.md](ruby.md).
2. `local` Prefer webhook signing with a shared key over the account auth token. Rotating it does not rotate the token.
3. `key` Rotate the auth token or API keys only if they crossed a classical client hop. Count files that name them, never print them.

## Verify

Rerun the host loop with every regional edge your code sets, then your runtime's client check.

## Quiet failures

- Voice and video media (SIP, SRTP, WebRTC) are separate protocols, not covered by this check.
- Webhook delivery is a separate hop where Twilio is the client and your server decides. See [nginx.md](nginx.md).

## Sources

- https://www.twilio.com/docs/usage/webhooks/webhooks-security
- https://www.twilio.com/docs/global-infrastructure/edge-locations
