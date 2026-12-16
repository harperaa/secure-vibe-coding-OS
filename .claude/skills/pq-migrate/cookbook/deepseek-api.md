# DeepSeek API

As of: 2026-12-08
Bucket: key-exchange

`api.deepseek.com` and `platform.deepseek.com` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your HTTP client decides the hop, so the owner is `you`. No DeepSeek statement on post-quantum TLS was found. The status comes from the live probe.

## Detect

- No first-party SDK is required. Code uses the `openai` SDK with base URL `https://api.deepseek.com`, or the `anthropic` SDK with `https://api.deepseek.com/anthropic`.
- Env var names: `DEEPSEEK_API_KEY`, and `OPENAI_BASE_URL` or `ANTHROPIC_BASE_URL` set to a DeepSeek URL. Report names only.
- Host: `api.deepseek.com`.

## Check

```bash
grep -rnoE 'api\.deepseek\.com|DEEPSEEK_API_KEY' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.deepseek.com platform.deepseek.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.deepseek.com` | `pq` on both probes |
| `platform.deepseek.com` | `pq` on both probes |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `key` After the client passes, rotate keys that crossed a classical client hop. Platform, API keys: create, deploy, then delete the old key.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- DeepSeek open weights served by another host or by your own server are a different hop. Check that host's cookbook, for example [together-ai.md](together-ai.md), [fireworks-ai.md](fireworks-ai.md) or [vllm.md](vllm.md).
- An agent harness pointed at the `/anthropic` path still uses its own runtime. See [claude-code.md](claude-code.md).

## Sources

- https://api-docs.deepseek.com/
- https://api-docs.deepseek.com/guides/anthropic_api
