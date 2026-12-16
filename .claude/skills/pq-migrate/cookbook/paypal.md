# PayPal

As of: 2026-12-08
Bucket: key-exchange

PayPal's REST API hosts negotiated `X25519MLKEM768` on 8 December 2026, so the API hop is `pq` when your client offers the hybrid. Two things stay classical: the legacy sandbox host `api.sandbox.paypal.com`, and webhook messages, which PayPal signs with RSA. No PayPal statement on post-quantum was found. The status here comes from the live probe.

## Detect

- SDKs: npm `@paypal/paypal-server-sdk`, `@paypal/checkout-server-sdk`, `@paypal/paypal-js`, PyPI `paypal-server-sdk`, `paypalrestsdk`, PHP `paypal/paypal-server-sdk`, `paypal/rest-api-sdk-php`, Java `com.paypal.sdk:paypal-server-sdk`, Ruby gem `paypal-server-sdk`.
- Hosts: `api-m.paypal.com`, `api-m.sandbox.paypal.com`, `api.paypal.com`, `api.sandbox.paypal.com`.
- Env var names: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, `PAYPAL_MODE`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'api(-m)?(\.sandbox)?\.paypal\.com|@paypal/[a-z-]+|paypal-server-sdk|paypalrestsdk' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api-m.paypal.com api-m.sandbox.paypal.com api.paypal.com api.sandbox.paypal.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
grep -rnE 'PAYPAL-TRANSMISSION-SIG|paypal-cert-url|verify-webhook-signature' -i --exclude-dir=node_modules . | cut -d: -f1,2   # webhook verification code
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `api-m.paypal.com`, `api.paypal.com`, `api-m.sandbox.paypal.com` | `pq`. |
| `api.sandbox.paypal.com` | `classical`. Hybrid-only offer refused. Default lands on P-256. Owner `you`, because `api-m.sandbox.paypal.com` passes. |
| Webhook signatures (`paypal-transmission-sig`) | `classical`, `auth-cert`. SHA256withRSA over a certificate from `paypal-cert-url`. Owner `vendor`. |

## Fix

1. `local` Point sandbox code and config at `api-m.sandbox.paypal.com` instead of `api.sandbox.paypal.com`. Show the diff.
2. `local` Make sure the runtime behind the SDK offers the hybrid. See [nodejs.md](nodejs.md), [python.md](python.md), [java.md](java.md), [go.md](go.md), [php.md](php.md), [ruby.md](ruby.md).
3. Record webhook signing as `classical`, owner `vendor`, bucket `auth-cert`. Keep verification on. Check that your code only fetches `paypal-cert-url` from a PayPal domain, or use the `verify-webhook-signature` postback, which runs over the hybrid API host `[inferred]`.

## Verify

Rerun the host loop and expect `pq` for every host your code names. Then run your runtime's client check.

## Quiet failures

- An SDK on an old runtime gets X25519 from a `pq` host. The host passing is not enough.
- Webhook delivery is a separate hop where PayPal is the client and your server decides. See [nginx.md](nginx.md).

## Sources

- https://developer.paypal.com/api/rest/webhooks/rest/
- https://developer.paypal.com/api/rest/
- https://apitracker.io/post-quantum
