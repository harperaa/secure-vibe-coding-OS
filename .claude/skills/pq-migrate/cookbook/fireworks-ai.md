# Fireworks AI

As of: 2026-12-08
Bucket: key-exchange

`api.fireworks.ai` and `app.fireworks.ai` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your HTTP client decides the hop, so the owner is `you`. No Fireworks statement on post-quantum TLS was found. The status comes from the live probe.

## Detect

- SDKs: PyPI `fireworks-ai`, the `firectl` CLI, or the `openai` SDK with base URL `https://api.fireworks.ai/inference/v1`.
- Env var names: `FIREWORKS_API_KEY`. Report names only.
- Host: `api.fireworks.ai`.

## Check

```bash
grep -rnoE 'api\.fireworks\.ai|fireworks-ai|FIREWORKS_API_KEY' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.fireworks.ai app.fireworks.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'fw_[A-Za-z0-9]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `api.fireworks.ai` | `pq` on both probes |
| `app.fireworks.ai` | `pq` on both probes |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `key` After the client passes, rotate keys that crossed a classical client hop. Create the new key, deploy it, then `firectl api-key delete <key_id>`. Rollback: keep the old key until the new one is live.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- `firectl` is its own client binary. Its TLS stack is not documented, so record it `unknown` until a client check runs against it.

## Sources

- https://docs.fireworks.ai/tools-sdks/firectl/commands/api-key-delete
- https://docs.fireworks.ai/tools-sdks/openai-compatibility
