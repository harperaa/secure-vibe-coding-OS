# Square

As of: 2026-12-08
Bucket: key-exchange

Square's API hosts, production and sandbox, negotiated `X25519MLKEM768` on 8 December 2026. The hop is `pq` when your HTTP client offers the hybrid, so your runtime decides it. Webhooks are signed with HMAC-SHA256, which is symmetric and not exposed. No Square statement on post-quantum was found. The status here comes from the live probe.

## Detect

- SDKs: npm `square`, `@square/web-sdk`, PyPI `squareup`, Ruby gem `square.rb`, PHP `square/square`, Java `com.squareup:square`, Go `github.com/square/square-go-sdk`, .NET `Square`.
- Hosts: `connect.squareup.com`, `connect.squareupsandbox.com`.
- Env var names: `SQUARE_ACCESS_TOKEN`, `SQUARE_APPLICATION_ID`, `SQUARE_LOCATION_ID`, `SQUARE_ENVIRONMENT`, `SQUARE_WEBHOOK_SIGNATURE_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'connect\.squareup(sandbox)?\.com|"square":|squareup|square/square|square-go-sdk' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in connect.squareup.com connect.squareupsandbox.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `connect.squareup.com`, `connect.squareupsandbox.com` | `pq`. |
| Webhook signatures (`x-square-hmacsha256-signature`) | HMAC-SHA256 over the URL and body. Symmetric, not exposed. |
| Your client | Decides the hop. Run your runtime's client check. |

## Fix

1. `local` Make sure the runtime behind the SDK offers the hybrid. Node.js 24.5 or 22.20, Go 1.24, Python and Ruby on OpenSSL 3.5. See [nodejs.md](nodejs.md), [go.md](go.md), [python.md](python.md), [java.md](java.md), [ruby.md](ruby.md), [php.md](php.md). Show the diff.
2. `local` Remove proxies that re-originate TLS between your app and Square. The proxy's own TLS stack decides the outer hop.

## Verify

Rerun the host loop, then your runtime's client check. Both must show the hybrid.

## Quiet failures

- A Java SDK on a JDK without hybrid groups gets a classical group from a `pq` host. See [java.md](java.md).
- Webhook delivery is a separate hop where Square is the client and your server decides. See [nginx.md](nginx.md).

## Sources

- https://developer.squareup.com/docs/webhooks/step3validate
