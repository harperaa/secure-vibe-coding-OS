# PostHog

As of: 2026-12-08
Bucket: key-exchange

PostHog Cloud's ingest, asset and app hosts in both the US and EU regions negotiated `X25519MLKEM768` on 8 December 2026. The hop is `pq` when the sender offers the hybrid. For browser events that is the visitor's browser. For server events it is your runtime. A reverse proxy you run in front of PostHog moves the decision to your proxy. No PostHog statement on post-quantum was found.

## Detect

- SDKs: npm `posthog-js`, `posthog-node`, `posthog-react-native`, PyPI `posthog`, Go `github.com/posthog/posthog-go`, Ruby gem `posthog-ruby`, PHP `posthog/posthog-php`, Java `com.posthog:posthog-server`.
- Hosts: `us.i.posthog.com`, `eu.i.posthog.com`, `us-assets.i.posthog.com`, `eu-assets.i.posthog.com`, `us.posthog.com`, `app.posthog.com`.
- Env var names: `POSTHOG_API_KEY`, `POSTHOG_KEY`, `POSTHOG_HOST`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'posthog\.com|posthog-(js|node|go|ruby|php)|POSTHOG_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in us.i.posthog.com eu.i.posthog.com us-assets.i.posthog.com app.posthog.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `us.i.posthog.com`, `eu.i.posthog.com`, both asset hosts, `us.posthog.com`, `app.posthog.com` | `pq`. |
| Your reverse proxy (`api_host` set to your own domain) | Yours. Run the check against your domain and its outbound hop. |
| Self-hosted PostHog | Yours. See [nginx.md](nginx.md), [caddy.md](caddy.md) or [traefik.md](traefik.md). |

## Fix

1. `local` Make sure the server SDK's runtime offers the hybrid. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md). Show the diff.
2. `local` If `api_host` points at your own proxy, check the proxy with its cookbook, for example [nginx.md](nginx.md), [cloudflare.md](cloudflare.md) or [vercel.md](vercel.md).
3. `local` Mask inputs in session recording and keep personal data out of event properties `[inferred]`.

## Verify

Rerun the host loop, then your proxy's check and your runtime's client check.

## Quiet failures

- A proxy that passes on the visitor hop can still call PostHog from an old runtime.
- The app host passing says nothing about a proxy domain with its own certificate and TLS stack.

## Sources

- https://posthog.com/docs/advanced/proxy
- https://posthog.com/docs/libraries/js
