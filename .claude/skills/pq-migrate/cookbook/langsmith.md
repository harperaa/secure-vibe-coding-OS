# LangSmith

As of: 2026-12-08
Bucket: key-exchange

LangSmith tracing uploads full prompts, completions and tool calls. Every LangSmith API host tested, US, EU, APAC, AWS and Azure, negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your SDK's runtime decides the hop, so the owner is `you`. A self-hosted LangSmith is your own TLS endpoint.

## Detect

- SDKs: PyPI `langsmith`, npm `langsmith`. LangChain enables tracing through them.
- Env var names: `LANGSMITH_API_KEY`, `LANGSMITH_ENDPOINT`, `LANGSMITH_TRACING`, and the older `LANGCHAIN_API_KEY`, `LANGCHAIN_ENDPOINT`, `LANGCHAIN_TRACING_V2`. Report names only.
- Hosts: `api.smith.langchain.com`, `eu.`, `apac.`, `aws.` and `azure.api.smith.langchain.com`, `smith.langchain.com`.

## Check

```bash
grep -rnoE '(LANGSMITH|LANGCHAIN)_(API_KEY|ENDPOINT|TRACING[A-Z0-9_]*)|[a-z.]*smith\.langchain\.com' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.smith.langchain.com eu.api.smith.langchain.com apac.api.smith.langchain.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'lsv2_(pt|sk|tr)_[A-Za-z0-9_]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `api.smith.langchain.com`, `eu.`, `apac.`, `aws.`, `azure.api.smith.langchain.com` | `pq` on both probes |
| `smith.langchain.com` | `pq` on both probes |
| Self-hosted endpoint in `LANGSMITH_ENDPOINT` | Run the endpoint check. Owner `you`. |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default, or a self-hosted endpoint that fails.

## Fix

1. `local` Raise the runtime that sends traces. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `remote` Self-hosted: terminate TLS with the hybrid on the ingress. See [nginx.md](nginx.md) or [kubernetes.md](kubernetes.md). Rollback: restore the previous ingress config.
3. `key` After the client passes, rotate keys that crossed a classical hop. Settings, API Keys: create, deploy, then delete the old key.

## Verify

Rerun the host loop and the client check for the runtime that sends traces.

## Quiet failures

- Tracing often runs in a background thread with the same runtime. A service whose main calls pass still fails if that runtime is old.
- Only the `lsv2_tr_` prefix is documented. The other two in the grep are `[reported]`.

## Sources

- https://docs.langchain.com/langsmith/create-account-api-key
- https://docs.langchain.com/langsmith/self-hosted
