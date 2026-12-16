# Grafana Cloud

As of: 2026-12-08
Bucket: key-exchange

Most Grafana Cloud hosts negotiated `X25519MLKEM768` on 8 December 2026: stack URLs, Prometheus, Tempo, the OTLP gateway and Faro. Some older numbered Loki hosts refused a hybrid-only offer, so the log hop depends on which host your stack was given. Where a passing OTLP gateway can take the same logs, the owner is `you`. No Grafana statement on post-quantum was found.

## Detect

- Agents and SDKs: `alloy`, `grafana-agent`, `otelcol`, `promtail`, npm `@grafana/faro-web-sdk`, `k6`.
- Config: `config.alloy`, `agent.yaml`, `promtail.yaml`, `remote_write` and `loki.write` blocks.
- Hosts: `<stack>.grafana.net`, `prometheus-prod-<N>-prod-<region>.grafana.net`, `logs-prod-<N>.grafana.net`, `tempo-prod-<N>-prod-<region>.grafana.net`, `otlp-gateway-prod-<region>.grafana.net`.
- Env var names: `GRAFANA_CLOUD_API_KEY`, `GRAFANA_CLOUD_TOKEN`, `GCLOUD_HOSTED_METRICS_URL`, `GCLOUD_HOSTED_LOGS_URL`, `OTEL_EXPORTER_OTLP_ENDPOINT`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Check every `grafana.net` host your config names:

```bash
grep -rnohE '[a-z0-9-]+\.grafana\.net' --exclude-dir=node_modules . | sort -u      # the hosts your config sends to
for h in <stack>.grafana.net <logs-host> <metrics-host> otlp-gateway-prod-<region>.grafana.net; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Host | Status, 8 December 2026 |
| --- | --- |
| `grafana.com`, stack URLs, `prometheus-prod-*`, `tempo-prod-*`, `otlp-gateway-prod-*`, `faro-collector-prod-*` | `pq`. |
| `logs-prod-us-central1`, `logs-prod-eu-west-0` | `pq`. |
| `logs-prod-006`, `logs-prod-012` | `classical`. Hybrid-only offer closed with no alert. Default lands on X25519. |
| Alerting webhooks with HMAC on (`X-Grafana-Alerting-Signature`) | HMAC-SHA256. Symmetric, not exposed. |

## Fix

1. `local` If your logs host fails, send logs through the stack's OTLP gateway instead, which passed. Show the Alloy or collector diff. Rollback: restore the previous `loki.write` endpoint `[inferred]`.
2. `remote` If you must keep the Loki host, record it as `classical`, owner `vendor`, and ask Grafana support to move the stack or enable the hybrid.
3. `local` Alloy, Grafana Agent and the OpenTelemetry Collector are Go programs. Run builds made with Go 1.24 or later. See [go.md](go.md).
4. `local` Turn on HMAC signing for alert webhooks and verify it on the receiver.

## Verify

Rerun the host loop for every host in your config, then confirm data still arrives in the stack.

## Quiet failures

- The stack URL passing says nothing about its ingest hosts. Each signal has its own host.
- A self-hosted Grafana, Loki or Mimir is your own server. See [nginx.md](nginx.md).

## Sources

- https://grafana.com/docs/grafana/latest/alerting/configure-notifications/manage-contact-points/integrations/webhook-notifier/
- https://grafana.com/docs/grafana-cloud/send-data/otlp/send-data-otlp/
