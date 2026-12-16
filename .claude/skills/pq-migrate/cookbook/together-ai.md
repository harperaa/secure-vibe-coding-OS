# Together AI

As of: 2026-12-08
Bucket: key-exchange

`api.together.ai` and the older `api.together.xyz` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your HTTP client decides the hop, so the owner is `you`. No Together statement on post-quantum TLS was found. The status comes from the live probe.

## Detect

- SDKs: PyPI `together`, npm `together-ai`, or the `openai` SDK with base URL `https://api.together.ai/v1` or `https://api.together.xyz/v1`.
- Env var names: `TOGETHER_API_KEY`, `TOGETHER_BASE_URL`. Report names only.
- Hosts: `api.together.ai`, `api.together.xyz`.

## Check

```bash
grep -rnoE 'api\.together\.(ai|xyz)|together-ai|TOGETHER_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.together.ai api.together.xyz; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.together.ai` | `pq` on both probes |
| `api.together.xyz` | `pq` on both probes |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `local` Move hard-coded `api.together.xyz` URLs to `api.together.ai`, the host the docs now use. Both pass today. Show the diff.
3. `key` After the client passes, rotate keys that crossed a classical client hop. Project settings, API keys: create, deploy, then revoke the old key.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- Dedicated endpoints and fine-tuning jobs use the same API hosts. A different host in your config means a different hop. Run the endpoint check on it.

## Sources

- https://docs.together.ai/docs/openai-api-compatibility
- https://github.com/togethercomputer/together-py
