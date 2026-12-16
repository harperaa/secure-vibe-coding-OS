# Anthropic API

As of: 2026-12-08
Bucket: key-exchange

`api.anthropic.com` and the Console hosts negotiated `X25519MLKEM768` on both probes on 8 December 2026, so the server side is `pq`. What stays open is your client. Every prompt, file excerpt and API key crosses this hop, and the runtime that calls the API decides whether it offers the hybrid. Owner `you`.

## Detect

- SDKs: npm `@anthropic-ai/sdk`, PyPI `anthropic`, Go `github.com/anthropics/anthropic-sdk-go`, Java `com.anthropic:anthropic-java`, Ruby gem `anthropic`.
- Env var names: `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`. Report names only.
- Hosts: `api.anthropic.com`, `platform.claude.com`, `console.anthropic.com`.
- Claude through a cloud: see [aws-bedrock.md](aws-bedrock.md), [gemini-api.md](gemini-api.md) for Vertex AI, [azure-openai.md](azure-openai.md) for Foundry.

## Check

Endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'api\.anthropic\.com|@anthropic-ai/sdk|anthropic-sdk-go|ANTHROPIC_BASE_URL' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api.anthropic.com platform.claude.com console.anthropic.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'sk-ant-[A-Za-z0-9_-]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `api.anthropic.com` | `pq` on both probes |
| `platform.claude.com`, `console.anthropic.com`, `claude.ai` | `pq` on both probes |

- `pq` for your service: both probes pass for each host, and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default (Node below 22.20, Python or Ruby on OpenSSL below 3.5, Go below 1.24, Bun below 1.4.1), or an `ANTHROPIC_BASE_URL` pointing at a proxy or gateway that fails the endpoint check.

## Fix

1. `local` Raise the runtime behind the SDK. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md), [bun.md](bun.md). Show the diff.
2. `local` If `ANTHROPIC_BASE_URL` points at a gateway or relay, run the endpoint check on that host. A relay that re-originates TLS decides the outer hop with its own TLS stack.
3. `key` After the client passes, rotate keys that crossed a classical client hop. Console, API keys: create the new key, deploy it, then disable and delete the old one. Rollback: re-enable the old key while it is only disabled. Count key files, never print them.

## Verify

Rerun the host loop and the client check for the runtime that runs in production, inside the image when it is containerized.

## Quiet failures

- A key in a dotenv file that ships in a container image crosses every hop the image makes. Prefer a secret store.
- Anthropic and OpenAI said on 5 December 2026 that they will move their own systems to post-quantum cryptography in the first half of 2027. That statement does not name API endpoints or TLS. The hybrid on the API host comes from the live probe.
- Claude Code calls the same host with its own runtime. See [claude-code.md](claude-code.md).

## Sources

- https://platform.claude.com/docs/en/api/sdks/python
- https://platform.claude.com/docs/en/manage-claude/api-keys
- https://docs.github.com/en/code-security/secret-scanning/introduction/supported-secret-scanning-patterns
- https://www.anthropic.com/news/joint-statement-cryptography
- https://www.anthropic.com/news/joint-statement-post-quantum-cryptography
