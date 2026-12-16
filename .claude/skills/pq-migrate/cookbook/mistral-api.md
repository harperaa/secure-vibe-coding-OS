# Mistral API

As of: 2026-12-08
Bucket: key-exchange

`api.mistral.ai`, the regional `api.eu.mistral.ai` and `api.us.mistral.ai`, and `codestral.mistral.ai` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your HTTP client decides the hop, so the owner is `you`. No Mistral statement on post-quantum TLS was found. The status comes from the live probe.

## Detect

- SDKs: PyPI `mistralai`, npm `@mistralai/mistralai`.
- Env var names: `MISTRAL_API_KEY`, `CODESTRAL_API_KEY`. The SDK sets the host with `server_url` or `server=`, not an env var. Report names only.
- Hosts: `api.mistral.ai`, `api.eu.mistral.ai`, `api.us.mistral.ai`, `codestral.mistral.ai`.

## Check

```bash
grep -rnoE '(api(\.eu|\.us)?|codestral)\.mistral\.ai|mistralai|MISTRAL_API_KEY' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.mistral.ai api.eu.mistral.ai api.us.mistral.ai codestral.mistral.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.mistral.ai`, `api.eu.mistral.ai`, `api.us.mistral.ai` | `pq` on both probes |
| `codestral.mistral.ai`, `console.mistral.ai` | `pq` on both probes |

- `pq` for your service: the hosts you call pass, and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `key` After the client passes, rotate keys that crossed a classical client hop. Studio or Admin Panel, API Keys: create, deploy, then delete the old key. Set an expiration policy so keys do not live forever.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- Self-hosted Mistral weights served through vLLM or Ollama are a different hop. See [vllm.md](vllm.md) and [ollama.md](ollama.md).
- Mistral models on a cloud marketplace go through that cloud's hosts. See [aws-bedrock.md](aws-bedrock.md), [gemini-api.md](gemini-api.md) for Vertex AI, or [azure-openai.md](azure-openai.md).

## Sources

- https://github.com/mistralai/client-python
- https://docs.mistral.ai/admin/identity-access/api-keys
