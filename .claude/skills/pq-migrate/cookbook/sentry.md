# Sentry

As of: 2026-12-08
Bucket: key-exchange

Sentry's web app and its event ingest hosts in the US and EU regions negotiated `X25519MLKEM768` on 8 December 2026. The hop is `pq` when the SDK's runtime offers the hybrid, so your runtime decides it. Integration webhooks are signed with HMAC-SHA256, which is symmetric and fine. No Sentry statement on post-quantum was found. Self-hosted Sentry is your own server.

## Detect

- SDKs: npm `@sentry/node`, `@sentry/browser`, `@sentry/nextjs` and other `@sentry/*`, PyPI `sentry-sdk`, Go `github.com/getsentry/sentry-go`, Ruby gem `sentry-ruby`, PHP `sentry/sentry`, Java `io.sentry:sentry`, Rust `sentry`, the `sentry-cli` binary.
- Hosts: `sentry.io`, `de.sentry.io`, `o<N>.ingest.sentry.io`, `o<N>.ingest.us.sentry.io`, `o<N>.ingest.de.sentry.io`.
- Env var names: `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Take the host from your DSN, never print the key part:

```bash
grep -rnoE '@[a-z0-9.]+\.sentry\.io|@sentry/[a-z-]+|sentry-sdk|sentry-go|sentry-ruby|io\.sentry' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in sentry.io <ingest-host-from-dsn> de.sentry.io; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `sentry.io`, `de.sentry.io`, `o1.ingest.sentry.io`, `o1.ingest.us.sentry.io`, `o1.ingest.de.sentry.io` | `pq`. |
| Integration webhooks (`Sentry-Hook-Signature`) | HMAC-SHA256. Symmetric, not exposed. |
| Self-hosted Sentry | Yours. Check the proxy in front of it with [nginx.md](nginx.md), [caddy.md](caddy.md) or [traefik.md](traefik.md). |

## Fix

1. `local` Make sure the SDK's runtime offers the hybrid. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md), [rust.md](rust.md). Show the diff.
2. `local` A `tunnel` option routes browser events through your own endpoint. That endpoint and its outbound call are yours to check.
3. `local` Keep `sendDefaultPii` off and scrub secrets in `beforeSend`, because events end up stored by a third party `[inferred]`.

## Verify

Rerun the host loop with the ingest host from each DSN, then your runtime's client check.

## Quiet failures

- `sentry-cli` uploads source maps and debug files with its own TLS stack. Check its version separately.
- A Relay you run in front of Sentry re-originates TLS. Its build decides the outer hop.

## Sources

- https://docs.sentry.io/organization/integrations/integration-platform/webhooks/
- https://docs.sentry.io/concepts/key-terms/dsn-explainer/
