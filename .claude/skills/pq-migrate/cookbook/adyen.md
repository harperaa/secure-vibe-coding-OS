# Adyen

As of: 2026-12-08
Bucket: key-exchange

Adyen looks mid-rollout. On 8 December 2026 the test Checkout API was `pq` every time, while live hosts answered differently from one connection to the next: some backends refused a hybrid-only offer and some accepted it. Treat live traffic as `classical` with Adyen as owner until every repeat passes. No Adyen statement on post-quantum was found. Webhooks use HMAC-SHA256, which is symmetric and fine.

## Detect

- SDKs: npm `@adyen/api-library`, `@adyen/adyen-web`, PyPI `Adyen`, Go `github.com/adyen/adyen-go-api-library`, Ruby gem `adyen-ruby-api-library`, PHP `adyen/php-api-library`, Java `com.adyen:adyen-java-api-library`, .NET `Adyen`.
- Hosts: `*.adyen.com` (test and some live APIs), `<prefix>-checkout-live.adyenpayments.com` and `<prefix>-pal-live.adyenpayments.com` (live, per merchant).
- Env var names: `ADYEN_API_KEY`, `ADYEN_MERCHANT_ACCOUNT`, `ADYEN_HMAC_KEY`, `ADYEN_CLIENT_KEY`, `ADYEN_ENVIRONMENT`, `ADYEN_LIVE_URL_PREFIX`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Run each host five times, because backends differ:

```bash
grep -rnoE 'adyen(payments)?\.com|@adyen/|adyen-[a-z]+-api-library|ADYEN_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in <prefix>-checkout-live.adyenpayments.com pal-live.adyen.com management-live.adyen.com checkout-test.adyen.com; do for i in 1 2 3 4 5; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done; done
```

| Host | Status, 8 December 2026 |
| --- | --- |
| `checkout-test.adyen.com` | `pq`, 5 of 5, also with a default offer. |
| `pal-live.adyen.com`, `management-live.adyen.com` | Mixed. Hybrid-only offer refused 3 of 5 times. A default offer often landed on X25519. Owner `vendor`. |
| `balanceplatform-api-live.adyen.com`, `pal-test.adyen.com` | Accept a hybrid-only offer, but pick X25519 when the client also offers it. Node.js 24 got X25519. |
| `management-test.adyen.com`, `checkoutshopper-live.adyen.com` | `classical`. Hybrid-only offer refused. Owner `vendor`. |
| `<prefix>-*-live.adyenpayments.com` | `unknown` until you run the check with your own prefix. |
| Webhook signatures (`hmacSignature`) | HMAC-SHA256. Symmetric, not exposed. |

## Fix

1. `local` Make sure the runtime behind the SDK offers the hybrid. See [nodejs.md](nodejs.md), [java.md](java.md), [python.md](python.md), [go.md](go.md).
2. Record mixed and refusing live hosts as `classical`, owner `vendor`, with the refused probes as evidence. Do not pin a client to the hybrid alone. Backends that refuse it would fail payments `[inferred]`.
3. `remote` Ask Adyen support for their key exchange timeline, naming the hosts that failed.

## Verify

Rerun the five-repeat loop. A host is `pq` only when all five pass and a default client gets the hybrid too.

## Quiet failures

- A test environment passing says nothing about live. Here test passed and live did not.
- One passing probe is not proof on a load-balanced host.

## Sources

- https://docs.adyen.com/development-resources/webhooks/secure-webhooks/verify-hmac-signatures
- https://docs.adyen.com/development-resources/live-endpoints
