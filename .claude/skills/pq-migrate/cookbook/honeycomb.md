# Honeycomb

As of: 2026-12-13
Bucket: key-exchange

Every Honeycomb host that carries your data spoke only TLS 1.2 on 13 December 2026: the API and OTLP ingest hosts in the US and EU, the UI and the hosted MCP server. TLS 1.2 has no hybrid groups, so the hop is `classical` with Honeycomb as owner, and no SDK, Collector or Refinery setting changes it. No Honeycomb statement on post-quantum was found. What you control is what leaves your network: scrub telemetry in a Collector you run before it is exported.

## Detect

- SDKs: npm `@honeycombio/opentelemetry-node`, `@honeycombio/opentelemetry-web`, `honeycomb-beeline`, `libhoney`, PyPI `honeycomb-opentelemetry`, `honeycomb-beeline`, `libhoney`, Go `github.com/honeycombio/otel-config-go`, `beeline-go`, `libhoney-go`, Java `io.honeycomb:honeycomb-opentelemetry-sdk` and `honeycomb-opentelemetry-javaagent`, .NET `Honeycomb.OpenTelemetry`.
- Self-hosted senders: an OpenTelemetry Collector with an `otlp` exporter pointed at Honeycomb, and Refinery (`refinery` on `PATH`, the `honeycomb/refinery` Helm chart).
- Hosts: `api.honeycomb.io`, `api.eu1.honeycomb.io`, `ui.honeycomb.io`, `ui.eu1.honeycomb.io`, `mcp.honeycomb.io`.
- Env var and header names: `HONEYCOMB_API_KEY`, `HONEYCOMB_API_ENDPOINT`, `REFINERY_HONEYCOMB_API`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS` holding `x-honeycomb-team`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'api(\.eu1)?\.honeycomb\.io|@honeycombio/[a-z-]+|honeycomb-(opentelemetry|beeline)|libhoney|x-honeycomb-team|HONEYCOMB_API_(KEY|ENDPOINT)' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
refinery --version                                                       # a Go program. Its build does not change the result below
for h in api.honeycomb.io api.eu1.honeycomb.io ui.honeycomb.io; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h </dev/null 2>&1 | grep -m1 -oE 'New, TLSv1\.[0-9]'; done   # TLSv1.2 = classical whatever the client offers
for h in api.honeycomb.io api.eu1.honeycomb.io ui.honeycomb.io; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Host | Status, 13 December 2026 |
| --- | --- |
| `api.honeycomb.io`, `api.eu1.honeycomb.io` (events API, OTLP over HTTP and gRPC on 443) | `classical`. TLS 1.2 only, P-256. A TLS 1.3 offer is closed with no group. Owner `vendor`. |
| `ui.honeycomb.io`, `ui.eu1.honeycomb.io` (web app) | `classical`. Same result. Owner `vendor`. |
| `mcp.honeycomb.io`, `mcp.eu1.honeycomb.io` (hosted MCP server) | `classical`. Same result. Owner `vendor`. See [mcp.md](mcp.md). |
| `www.honeycomb.io`, `docs.honeycomb.io` | `pq`. Marketing and docs. No telemetry goes there. |
| AWS PrivateLink endpoint (Enterprise plan) | `unknown` until the wire check runs from inside your VPC. |
| OpenTelemetry Collector, Refinery | Go programs that offer the hybrid on a current build, see [go.md](go.md). Honeycomb's hosts still answer with TLS 1.2. |

## Fix

1. Record every Honeycomb host as `classical`, owner `vendor`. The evidence is the TLS 1.2 handshake and the closed TLS 1.3 offer.
2. `local` Scrub before export. In the OpenTelemetry Collector, use the `attributes`, `redaction` and `transform` processors to delete or mask tokens, passwords, SQL text and personal data. `redaction` covers traces only, so use the other two for logs and metrics. Show the config diff.
3. `local` Services that export straight to Honeycomb skip that scrub. Point their `OTEL_EXPORTER_OTLP_ENDPOINT` at your Collector. Show the diff. Rollback: restore the old endpoint.
4. `remote` Enterprise plan on AWS: AWS PrivateLink keeps the hop off the public internet, which makes recording it harder. It does not change the key exchange `[inferred]`. Rollback: delete the VPC endpoint.
5. `remote` Ask Honeycomb support for TLS 1.3 with `X25519MLKEM768` on the API hosts.

## Verify

Rerun both host loops. A host is `pq` only when both probes from the endpoint check print `X25519MLKEM768`. Until then, confirm the scrub: send a test span with a fake secret through the Collector and check that it arrives masked.

## Quiet failures

- Upgrading Go, Node.js or OpenSSL on the sender changes nothing here. TLS 1.2 connections are always classical.
- The API key rides in the `x-honeycomb-team` header on every request, over the same classical hop.
- Honeycomb deletes events past the retention window, 60 days for most customers. A recorded handshake has no such limit.
- Hashing a small or predictable value set in the Collector (SHA-1 or SHA-256) can be reversed with a lookup table. Delete the attribute instead.
- `@honeycombio/opentelemetry-web` sends from the visitor's browser. A scrub in your Collector covers it only when the browser exports to that Collector `[inferred]`.
- Your app to Collector or Refinery is a separate hop that you own. See [grpc.md](grpc.md) and [go.md](go.md).
- `api.eu.honeycomb.io` has no DNS record. The EU hosts use `eu1`.

## Sources

- https://docs.honeycomb.io/send-data/opentelemetry
- https://docs.honeycomb.io/send-data/opentelemetry/collector/handle-sensitive-information
- https://docs.honeycomb.io/security-compliance/security-data-protection
- https://docs.honeycomb.io/integrations/aws-privatelink
- https://github.com/honeycombio/refinery
- https://github.com/honeycombio/honeycomb-opentelemetry-python
