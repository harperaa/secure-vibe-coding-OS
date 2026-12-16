# Helicone

As of: 2026-12-08
Bucket: key-exchange

Helicone sits in the request path as a proxy or gateway, so it sees every prompt and every provider key you pass through it. On 8 December 2026 its gateway hosts `ai-gateway.helicone.ai`, `oai.helicone.ai`, `anthropic.helicone.ai` and `gateway.helicone.ai` passed both probes. Its REST API hosts `api.helicone.ai` and `eu.api.helicone.ai` speak TLS 1.2 only, with P-256, so they are `classical` with Helicone as owner.

## Detect

- Base URLs: `https://ai-gateway.helicone.ai`, `https://oai.helicone.ai/v1`, `https://anthropic.helicone.ai`, `https://gateway.helicone.ai`.
- Headers in code: `Helicone-Auth`, `Helicone-Target-URL`. Env var names: `HELICONE_API_KEY`, `HELICONE_BASE_URL`. Report names only.
- SDK: npm `@helicone/helpers`. Self-hosted: Helicone Docker and Helm deployments.

## Check

```bash
grep -rnoE '[a-z.-]*helicone\.ai|Helicone-(Auth|Target-URL)|HELICONE_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in ai-gateway.helicone.ai oai.helicone.ai anthropic.helicone.ai gateway.helicone.ai api.helicone.ai eu.api.helicone.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
openssl s_client -connect api.helicone.ai:443 -servername api.helicone.ai -tls1_2 </dev/null 2>&1 | grep 'Peer Temp Key'   # shows the TLS 1.2 group
```

| Host | 8 December 2026 |
| --- | --- |
| `ai-gateway.helicone.ai`, `oai.helicone.ai`, `anthropic.helicone.ai`, `gateway.helicone.ai` | `pq` on both probes |
| `api.helicone.ai`, `eu.api.helicone.ai` (REST API: logs, queries, feedback) | `classical`. TLS 1.2 only, P-256. Owner `vendor`. |
| Helicone to the model provider | `unknown`. Not observable. Owner `vendor`. |

## Fix

1. `local` Raise the runtime that calls the gateway. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. Record `api.helicone.ai` and `eu.api.helicone.ai` as `classical`, owner `vendor`, with the empty TLS 1.3 handshake and the TLS 1.2 P-256 line as evidence.
3. `local` Keep sensitive request bodies out of REST API calls such as log queries and feedback until those hosts pass. Show the diff.
4. `remote` Self-hosted: terminate TLS with the hybrid on your ingress. See [nginx.md](nginx.md) or [kubernetes.md](kubernetes.md). Rollback: restore the previous ingress config.
5. `key` Provider keys passed through `Authorization` cross the gateway hop. After your client passes, rotate provider keys and the Helicone key if any client was classical.

## Verify

Rerun the host loop. Expect `X25519MLKEM768` on both probes for the API hosts before you change their status.

## Quiet failures

- A pass on the gateway says nothing about the REST API host your dashboard scripts call.
- `sk-` Helicone keys are read keys and `pk-` keys are write keys, so a `sk-` grep also matches other vendors.

## Sources

- https://docs.helicone.ai/getting-started/quick-start
- https://docs.helicone.ai/helicone-headers/helicone-auth
- https://docs.helicone.ai/rest/request/post-v1requestquery
- https://docs.helicone.ai/getting-started/self-host/docker
