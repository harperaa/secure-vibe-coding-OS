# PagerDuty

As of: 2026-12-13
Bucket: key-exchange

Every PagerDuty host that carries your data refused a hybrid-only handshake on 13 December 2026: the REST API, the Events API, the web app, the OAuth host and the hosted MCP server, in the US and EU regions. They speak TLS 1.3 with P-256 only, so the hop is `classical` with PagerDuty as owner, and no SDK or runtime setting changes it. No PagerDuty statement on post-quantum was found. What you control is what you put into an event and how long a key lives.

## Detect

- SDKs and tools: npm `@pagerduty/pdjs`, PyPI `pagerduty` and `pdpyras`, Go `github.com/PagerDuty/go-pagerduty`, the Terraform provider `PagerDuty/pagerduty`, `pagerduty_configs` in a Prometheus Alertmanager config.
- Hosts: `api.pagerduty.com`, `events.pagerduty.com`, `app.pagerduty.com`, `<subdomain>.pagerduty.com`, and the same names under `eu.pagerduty.com`.
- Env var names: `PAGERDUTY_TOKEN`, `PAGERDUTY_USER_TOKEN`, `PAGERDUTY_CLIENT_SECRET`, `PAGERDUTY_SERVICE_REGION`. In Alertmanager: `routing_key`, `service_key`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Use the `eu` names for an EU account:

```bash
grep -rnoE '(api|events|app)(\.eu)?\.pagerduty\.com|@pagerduty/pdjs|pdpyras|go-pagerduty|PagerDuty/pagerduty|pagerduty_configs|PAGERDUTY_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api.pagerduty.com events.pagerduty.com app.pagerduty.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|alert number [0-9]+'; done   # alert number 40 = refused
for h in api.pagerduty.com events.pagerduty.com app.pagerduty.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Host | Status, 13 December 2026 |
| --- | --- |
| `api.pagerduty.com`, `events.pagerduty.com`, `app.pagerduty.com`, `identity.pagerduty.com`, `mcp.pagerduty.com` | `classical`. TLS 1.3 with P-256. Hybrid-only offer refused with alert 40. Owner `vendor`. |
| `api.eu.pagerduty.com`, `events.eu.pagerduty.com`, `app.eu.pagerduty.com`, `mcp.eu.pagerduty.com` | `classical`. Same result. Owner `vendor`. |
| Your `<subdomain>.pagerduty.com` | `unknown` until the wire check runs on your host. |
| Webhook delivery to your server | `classical`. PagerDuty's docs say delivery supports only TLS 1.2. Owner `vendor`. |
| Webhook signatures (`X-PagerDuty-Signature`) | HMAC-SHA256. Symmetric, not exposed. |
| Email integration (`mail.pagerduty.com:25`) | `unknown`. Port 25 was not reachable from the probe network. Run the `smtp` variant in [openssl.md](openssl.md#check) from a mail host. |
| `status.pagerduty.com`, `developer.pagerduty.com` | `pq`. No account data goes there. |
| Self-hosted Runbook Automation (Rundeck) | Your own Java server. See [java.md](java.md). |

## Fix

1. Record every PagerDuty host as `classical`, owner `vendor`, with the refused probe as evidence.
2. `local` Keep secrets and personal data out of events. Trim `custom_details` in Alertmanager templates, monitoring integrations and Events API calls to a summary and a link back to your own system `[inferred]`. Show the diff.
3. `key` Rotate REST API keys and integration keys on a schedule, because each one crosses the classical hop on every call. A key recorded today is useless later once it is rotated `[inferred]`. Count the files that name them, never print them.
4. `remote` Ask PagerDuty support for a date for `X25519MLKEM768` on the API and Events hosts.

## Verify

Rerun both host loops for your region. A host is `pq` only when both probes from the endpoint check print `X25519MLKEM768`.

## Quiet failures

- A hybrid-capable runtime changes nothing. These hosts accept only P-256 in TLS 1.3, and an offer of the hybrid with X25519 is refused too.
- Webhook delivery is TLS 1.2 only. A listener that accepts only TLS 1.3 gets no deliveries, and no setting on your server makes that hop hybrid.
- Alert payloads often carry log lines, hostnames and customer identifiers copied in by the monitoring tool. Check what each integration sends.
- Events sent by another vendor (Datadog, Grafana Cloud, CloudWatch) travel from that vendor to PagerDuty. That hop is not yours to check.
- The Terraform provider and `go-pagerduty` are Go, and `pdjs` follows Node.js. None of them can change the result.

## Sources

- https://docs.pagerduty.com/get-started/service-regions
- https://docs.pagerduty.com/developer/rest-api-overview
- https://docs.pagerduty.com/developer/verifying-webhook-signatures
- https://docs.pagerduty.com/developer/mutual-tls
- https://github.com/PagerDuty/terraform-provider-pagerduty
