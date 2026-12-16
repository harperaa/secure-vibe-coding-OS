# OpenAI API

As of: 2026-12-08
Bucket: key-exchange

`api.openai.com`, the regional `us.` and `eu.` hosts, `mtls.api.openai.com`, `chatgpt.com` and `auth.openai.com` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your HTTP client decides the hop, so the owner is `you`.

## Detect

- SDKs: PyPI `openai`, npm `openai`, Go `github.com/openai/openai-go`, Java `com.openai:openai-java`, .NET `OpenAI`.
- Env var names: `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_ORG_ID`, `OPENAI_PROJECT_ID`. Report names only.
- Hosts: `api.openai.com`, `us.api.openai.com`, `eu.api.openai.com`, `mtls.api.openai.com`.
- Many other providers reuse the `openai` SDK with a different base URL. The base URL decides which cookbook applies.

## Check

Endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'api\.openai\.com|OPENAI_BASE_URL|base_url=|baseURL:' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.openai.com us.api.openai.com eu.api.openai.com mtls.api.openai.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'sk-(proj-)?[A-Za-z0-9_-]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `api.openai.com`, `us.api.openai.com`, `eu.api.openai.com`, `mtls.api.openai.com` | `pq` on both probes |
| `chatgpt.com`, `auth.openai.com`, `platform.openai.com` | `pq` on both probes |

- `pq` for your service: every host you call passes both probes, and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default, or a base URL whose host fails the endpoint check.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md), [go.md](go.md), [java.md](java.md), [dotnet.md](dotnet.md). Show the diff.
2. `local` For each non-default `OPENAI_BASE_URL` or `base_url`, open the cookbook for that host, or run the endpoint check on it.
3. `key` After the client passes, rotate keys that crossed a classical client hop. Platform settings, API keys: create a new key, deploy it, then delete the old one. Rollback: keep the old key until the new one is live everywhere. OpenAI disables keys it finds leaked.

## Verify

Rerun the host loop and the client check for the runtime that runs in production.

## Quiet failures

- The `sk-` grep also matches other vendors that copied the format. Use it as a count, not an attribution.
- Codex CLI calls the same hosts with its own TLS stack. See [codex-cli.md](codex-cli.md).
- Azure OpenAI is a different service on Microsoft hosts and was classical on 8 December 2026. See [azure-openai.md](azure-openai.md).
- OpenAI and Anthropic said on 5 December 2026 that their own systems move to post-quantum cryptography in the first half of 2027. No OpenAI page names the API's TLS groups. The status here comes from the live probe.

## Sources

- https://github.com/openai/openai-python
- https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety
- https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/http-client/src/openai_endpoints.rs
- https://www.anthropic.com/news/joint-statement-cryptography
