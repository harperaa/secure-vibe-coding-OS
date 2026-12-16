# Moonshot AI (Kimi API)

As of: 2026-12-08
Bucket: key-exchange

Moonshot runs two separate platforms with separate accounts and keys. The international host `api.moonshot.ai` negotiated `X25519MLKEM768` on both probes on 8 December 2026, so it is `pq` when your client offers the hybrid. The China host `api.moonshot.cn` speaks TLS 1.2 only, with X25519, so it is `classical` with Moonshot as owner. No Moonshot statement on post-quantum TLS was found.

## Detect

- Base URLs: `https://api.moonshot.ai/v1`, `https://api.moonshot.cn/v1`, and the `/anthropic` paths used by agent harnesses. Usually the `openai` or `anthropic` SDK.
- Env var names: `MOONSHOT_API_KEY`, `MOONSHOT_API_BASE`. Report names only.

## Check

```bash
grep -rnoE 'api\.moonshot\.(ai|cn)|MOONSHOT_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.moonshot.ai api.moonshot.cn; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key|alert' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.moonshot.ai` | `pq` on both probes |
| `api.moonshot.cn` | `classical`. TLS 1.3 refused with alert 70. TLS 1.2 with X25519. Owner `vendor`. |

- `pq` for your service on `.ai`: the host passes and your runtime passes the [client check](openssl.md#client-check).

## Fix

1. Record `api.moonshot.cn` as `classical`, owner `vendor`, with the alert 70 line as evidence.
2. `local` If your account allows it, use `api.moonshot.ai`. It needs a separate account and key. Show the diff.
3. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md).
4. `key` Rotate keys that crossed the `.cn` host once you move, or once it passes.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- Agent harnesses configured for Kimi often use the `/anthropic` path. Check which host it is on. See [claude-code.md](claude-code.md).

## Sources

- https://platform.kimi.ai/docs/guide/start-using-kimi-api
- https://platform.kimi.com/docs/api/overview
