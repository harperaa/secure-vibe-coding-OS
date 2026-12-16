# Groq

As of: 2026-12-08
Bucket: key-exchange

`api.groq.com` and `console.groq.com` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your HTTP client decides the hop, so the owner is `you`. No Groq statement on post-quantum TLS was found. The status comes from the live probe.

## Detect

- SDKs: PyPI `groq`, npm `groq-sdk`, or the `openai` SDK with base URL `https://api.groq.com/openai/v1`.
- Env var names: `GROQ_API_KEY`, `GROQ_BASE_URL`. Report names only.
- Host: `api.groq.com`.

## Check

```bash
grep -rnoE 'api\.groq\.com|groq-sdk|GROQ_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.groq.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'gsk_[A-Za-z0-9]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `api.groq.com` | `pq` on both probes |
| `console.groq.com` | `pq` on both probes |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `key` After the client passes, rotate keys that crossed a classical client hop. Console, API Keys: create, deploy, then delete the old key. Groq is a GitHub secret scanning partner.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- The `gsk_` prefix is the format seen on Groq keys and used by secret scanners. Groq's own docs do not state it `[reported]`. Use the grep as a count only.

## Sources

- https://console.groq.com/docs/openai
- https://console.groq.com/docs/libraries
- https://docs.github.com/en/code-security/secret-scanning/introduction/supported-secret-scanning-patterns
