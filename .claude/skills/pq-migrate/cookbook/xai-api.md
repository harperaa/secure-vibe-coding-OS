# xAI API

As of: 2026-12-08
Bucket: key-exchange

`api.x.ai` and `console.x.ai` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your HTTP client decides the hop, so the owner is `you`. No xAI statement on post-quantum TLS was found. The status comes from the live probe. xAI docs moved to `docs.grok.com`.

## Detect

- SDKs: PyPI `xai-sdk`, or the `openai` and `anthropic` SDKs with base URL `https://api.x.ai/v1`.
- Env var names: `XAI_API_KEY`. Report names only.
- Hosts: `api.x.ai`, `console.x.ai`. The Grok Build CLI also calls `cli-chat-proxy.grok.com`, see [cursor.md](cursor.md).

## Check

```bash
grep -rnoE 'api\.x\.ai|xai-sdk|XAI_API_KEY' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.x.ai console.x.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'xai-[A-Za-z0-9]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `api.x.ai` | `pq` on both probes |
| `console.x.ai` | `pq` on both probes |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md). `xai-sdk` talks gRPC, so also see [grpc.md](grpc.md). Show the diff.
2. `key` After the client passes, rotate keys that crossed a classical client hop. Console, API Keys: create, deploy, then delete the old key. xAI is a GitHub secret scanning partner.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- The `xai-` key prefix is not stated in xAI docs `[reported]`. Use the grep as a count only.
- gRPC clients pick TLS groups in their own library. A pass for `fetch` in the same service says nothing about the gRPC channel.

## Sources

- https://docs.grok.com/docs/tutorial
- https://github.com/xai-org/xai-sdk-python
- https://docs.github.com/en/code-security/secret-scanning/introduction/supported-secret-scanning-patterns
