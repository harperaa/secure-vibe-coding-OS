# New Relic

As of: 2026-12-08
Bucket: key-exchange

New Relic APM agents send to `collector.newrelic.com` by default, and on 8 December 2026 that host and the EU collector spoke only TLS 1.2, which is always `classical`. New Relic's own docs list dualstack collector hosts that negotiated `X25519MLKEM768`, so the owner is `you`: point the agent at a dualstack host. OTLP, log, metric, trace and browser hosts were all `pq`.

## Detect

- Agents: npm `newrelic`, PyPI `newrelic`, Go `github.com/newrelic/go-agent`, Ruby gem `newrelic_rpm`, Java `newrelic-agent.jar`, PHP extension `newrelic.so`, the infrastructure agent `newrelic-infra`.
- Config: `newrelic.js`, `newrelic.ini`, `newrelic.yml`, `newrelic-infra.yml`.
- Hosts: `collector.newrelic.com`, `collector.eu01.nr-data.net`, `collector.dualstack.nr-data.net`, `otlp.nr-data.net`, `log-api.newrelic.com`.
- Env var names: `NEW_RELIC_LICENSE_KEY`, `NEW_RELIC_HOST`, `NEW_RELIC_APP_NAME`, `NEW_RELIC_API_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnE 'NEW_RELIC_HOST|^ *host *[:=]|collector_host' newrelic.js newrelic.ini newrelic.yml .env* 2>/dev/null | cut -d: -f1,2   # unset = collector.newrelic.com
for h in collector.newrelic.com collector.eu01.nr-data.net collector.dualstack.nr-data.net collector.dualstack.eu01.nr-data.net otlp.nr-data.net; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Host | Status, 8 December 2026 |
| --- | --- |
| `collector.newrelic.com`, `collector-001.newrelic.com`, `collector.eu.newrelic.com`, `collector.eu01.nr-data.net` | `classical`. TLS 1.2 only, alert 70 on a TLS 1.3 offer. Owner `you`, because a dualstack host passes. |
| `collector.dualstack.nr-data.net`, `collector.dualstack.eu01.nr-data.net`, `collector.jp.nr-data.net`, `gov-collector.newrelic.com` | `pq`. |
| `otlp.nr-data.net`, `otlp.eu01.nr-data.net`, `log-api`, `metric-api`, `trace-api`, `insights-collector`, `infra-api`, `bam.nr-data.net` | `pq`. |

## Fix

1. `local` Set the agent host to the dualstack collector for your region, as a bare hostname: `NEW_RELIC_HOST=collector.dualstack.nr-data.net`, or the `host` setting in the agent config. PHP uses `newrelic.daemon.collector_host` in `newrelic.ini`. Show the diff. Rollback: remove the setting.
2. `local` Make sure the agent's runtime offers the hybrid. See [nodejs.md](nodejs.md), [python.md](python.md), [java.md](java.md), [go.md](go.md).
3. `local` For new services, OpenTelemetry to `otlp.nr-data.net` avoids the collector entirely `[inferred]`.

## Verify

Restart the app and confirm data still arrives. Then check the agent log for the host it connected to, and run the endpoint check against that host.

## Quiet failures

- The collector can hand the agent a redirect host during connect. Confirm the host in the agent log, not only the one you set `[inferred]`.
- The Kubernetes agents operator v0.57.0 sets `NEW_RELIC_HOST` with a URL scheme, which breaks Node.js and PHP agents.

## Sources

- https://docs.newrelic.com/docs/new-relic-solutions/get-started/networks/
- https://docs.newrelic.com/docs/apm/agents/python-agent/configuration/python-agent-configuration/
- https://github.com/newrelic/k8s-agents-operator/issues/714
