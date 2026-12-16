# Langfuse

As of: 2026-12-08
Bucket: key-exchange

Langfuse tracing uploads prompts, completions and metadata. The Langfuse Cloud hosts, EU, US, JP and HIPAA, negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq` and your SDK's runtime decides the hop. Langfuse is open source and often self-hosted, and then your ingress decides the server side. Owner `you` in both cases.

## Detect

- SDKs: PyPI `langfuse`, npm `langfuse` and `@langfuse/*` packages, OpenTelemetry exporters pointed at Langfuse.
- Env var names: `LANGFUSE_BASE_URL`, `LANGFUSE_HOST` (deprecated fallback), `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`. Report names only.
- Hosts: `cloud.langfuse.com` (EU), `us.cloud.langfuse.com`, `jp.cloud.langfuse.com`, `hipaa.cloud.langfuse.com`. Self-hosted: `langfuse/langfuse` images, the Helm chart.

## Check

```bash
grep -rnoE 'LANGFUSE_(BASE_URL|HOST|PUBLIC_KEY|SECRET_KEY)|[a-z.]*cloud\.langfuse\.com|langfuse/langfuse' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in cloud.langfuse.com us.cloud.langfuse.com jp.cloud.langfuse.com hipaa.cloud.langfuse.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'sk-lf-[A-Za-z0-9-]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding secret keys, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `cloud.langfuse.com`, `us.`, `jp.`, `hipaa.cloud.langfuse.com` | `pq` on both probes |
| Self-hosted URL in `LANGFUSE_BASE_URL` | Run the endpoint check. Plain `http://` to another machine is `classical`. Owner `you`. |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default, a self-hosted ingress that fails, or a plain `http://` base URL to another machine.

## Fix

1. `local` Raise the runtime that sends traces. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `remote` Self-hosted: terminate TLS with the hybrid on the ingress in front of the web container. See [nginx.md](nginx.md), [caddy.md](caddy.md) or [kubernetes.md](kubernetes.md). Rollback: restore the previous ingress config.
3. `local` Move `LANGFUSE_HOST` to `LANGFUSE_BASE_URL` while you edit. Show the diff.
4. `key` After the client passes, rotate the secret key that crossed a classical hop. Project settings, API keys: create a new pair, deploy, then delete the old pair.

## Verify

Rerun the host loop or the self-hosted endpoint check, and the client check for the runtime that sends traces.

## Quiet failures

- A self-hosted Langfuse also talks to Postgres, ClickHouse, Redis and S3-compatible storage. Each is a hop. See [postgresql.md](postgresql.md) and [redis.md](redis.md).
- The `pk-lf-` and `sk-lf-` prefixes are `[reported]`. Use the grep as a count only.

## Sources

- https://langfuse.com/security/data-regions
- https://python.reference.langfuse.com/langfuse
- https://langfuse.com/self-hosting
