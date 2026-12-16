# Datadog

As of: 2026-12-08
Bucket: key-exchange

Every commercial Datadog site negotiated `X25519MLKEM768` on 8 December 2026, for the API and for the Agent, log, trace and profile intake hosts. The hop is `pq` when the sender offers the hybrid, so the Agent build and your tracer's runtime decide it. The US1-FED site (`ddog-gov.com`) refused a hybrid-only offer and is `classical` with Datadog as owner. No Datadog statement on post-quantum was found.

## Detect

- Agent: `datadog-agent` on `PATH`, `/etc/datadog-agent/datadog.yaml`, the `datadog/agent` image, the Helm chart or Operator.
- Libraries: npm `dd-trace`, `@datadog/browser-rum`, `@datadog/browser-logs`, PyPI `ddtrace`, `datadog`, `datadog-api-client`, Go `github.com/DataDog/dd-trace-go`, Java `dd-java-agent`, Ruby gem `datadog`, PHP `datadog/dd-trace`.
- Hosts: `*.datadoghq.com`, `*.datadoghq.eu`, `*.ddog-gov.com`, and `*.agent.<site>`.
- Env var names: `DD_API_KEY`, `DD_APP_KEY`, `DD_SITE`, `DD_PROXY_HTTPS`, `DD_DD_URL`, `DATADOG_API_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Use your site in place of `datadoghq.com`:

```bash
grep -rnoE 'datadoghq\.(com|eu)|ddog-gov\.com|dd-trace|ddtrace|DD_SITE|DD_DD_URL' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
datadog-agent version                                                    # Agent version. 7.75.1 and later are built with Go 1.25
for h in api.datadoghq.com trace.agent.datadoghq.com http-intake.logs.datadoghq.com intake.profile.datadoghq.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| US1, US3, US5, EU1, AP1: API, Agent, logs, trace, profile, config, RUM intake | `pq`. |
| US1-FED (`api.ddog-gov.com`) | `classical`. Hybrid-only offer refused. Default lands on P-256. Owner `vendor`. |
| Datadog Agent | Built with Go, which offers the hybrid from Go 1.24. Recent Agents are built with Go 1.25. |
| Tracers (`dd-trace`, `ddtrace`) | Usually send to the local Agent. Direct or agentless mode uses your runtime's TLS. |

## Fix

1. `remote` Upgrade the Agent on each host to a current 7.x release. Rollback: reinstall the previous package version.
2. `local` Pin the `datadog/agent` image tag in Helm values or compose to a current release. Show the diff.
3. `local` Senders that skip the Agent, such as serverless forwarders and API scripts, use the runtime TLS. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
4. US1-FED: record as `classical`, owner `vendor`, with the refused probe as evidence. Scrub secrets and personal data in the Agent before logs leave the host.

## Verify

Rerun the host loop for your site. Then confirm the Agent version is current on every host.

## Quiet failures

- `DD_PROXY_HTTPS` or a forwarding proxy re-originates TLS. The proxy's stack decides the outer hop.
- Tracer to Agent traffic on port 8126 is plain HTTP. Keep it on the host or the pod network.

## Sources

- https://docs.datadoghq.com/agent/configuration/network/
- https://github.com/DataDog/datadog-agent/releases/tag/7.80.0
- https://go.dev/doc/go1.24
