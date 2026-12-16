# Stripe

As of: 2026-12-08
Bucket: key-exchange

The Stripe API host `api.stripe.com` refused a hybrid-only handshake on 8 December 2026, so server calls carrying card data, customer records and secret keys are `classical` with Stripe as owner. Stripe says the API and Dashboard will support post-quantum key exchange by 31 December 2026. Your HTTP client decides whether you switch that day.

## Detect

- SDKs: npm `stripe`, `@stripe/stripe-js`, PyPI `stripe`, Go `github.com/stripe/stripe-go`, Ruby gem `stripe`, PHP `stripe/stripe-php`, Java `com.stripe:stripe-java`, .NET `Stripe.net`.
- Hosts: `api.stripe.com`, `files.stripe.com`, `connect.stripe.com`, `checkout.stripe.com`, `js.stripe.com`.
- Env var names: `STRIPE_SECRET_KEY`, `STRIPE_API_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'api\.stripe\.com|"stripe":|stripe-go|stripe/stripe-php|stripe-java' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u   # where Stripe is used
for h in api.stripe.com files.stripe.com connect.stripe.com checkout.stripe.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Host | Status, 8 December 2026 |
| --- | --- |
| `api.stripe.com`, `files.stripe.com`, `connect.stripe.com` | `classical`. Hybrid-only offer refused with alert 40. Default lands on X25519. Owner `vendor`. |
| `checkout.stripe.com`, `js.stripe.com`, `m.stripe.com` | `pq`. These serve the browser, not your server. |
| Webhook signatures (`Stripe-Signature`, `v1`) | HMAC-SHA256. Symmetric, not exposed. Keep the `whsec_` secret out of logs. |

## Fix

1. `local` Make sure the runtime behind the SDK offers the hybrid, so your calls switch the day Stripe does. Node.js 24.5 or 22.20, Go 1.24, Python and Ruby on OpenSSL 3.5. See [nodejs.md](nodejs.md), [go.md](go.md), [python.md](python.md), [java.md](java.md), [ruby.md](ruby.md), [php.md](php.md). Show the diff.
2. Record the API hosts as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
3. `local` Send only what each call needs. Keep personal data out of free-text `metadata` and `description` fields. Stripe.js in the browser also calls `api.stripe.com`, so card entry likely rides the same classical hop `[inferred]`.
4. `key` After Stripe switches and Verify passes, roll restricted and secret keys that crossed the classical hop. Dashboard: Developers, API keys, Roll key. Rollback: the old key stays valid for the overlap you choose.

## Verify

Rerun the host loop after 31 December 2026. Expect `pq` for `api.stripe.com`. Then run your runtime's client check from its cookbook.

## Quiet failures

- `checkout.stripe.com` passing says nothing about `api.stripe.com`.
- Webhook delivery is a separate hop where Stripe is the client and your server decides. Check it with [nginx.md](nginx.md) or your platform's cookbook.
- The Stripe MCP host `mcp.stripe.com` was `classical` on 8 December 2026: alert 40 on the hybrid-only offer, X25519 on the default one. See [mcp.md](mcp.md).

## Sources

- https://stripe.com/blog/pqc
- https://docs.stripe.com/webhooks
- https://docs.stripe.com/security
