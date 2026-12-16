# OpenRouter

As of: 2026-12-08
Bucket: key-exchange

`openrouter.ai` negotiated `X25519MLKEM768` on both probes on 8 December 2026. OpenRouter is a router: your hop ends at OpenRouter, and OpenRouter opens a second hop to the model provider it picks. You own the first hop through your runtime. OpenRouter owns the second, and it publishes nothing on its upstream TLS.

## Detect

- Base URL `https://openrouter.ai/api/v1` in code or config, usually with the `openai` SDK. npm `@openrouter/ai-sdk-provider` is a common adapter.
- Env var names: `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, or `OPENAI_BASE_URL` set to the OpenRouter URL. Report names only.
- Agent harness model files that list OpenRouter as a provider.

## Check

```bash
grep -rnoE 'openrouter\.ai|OPENROUTER_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in openrouter.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'sk-or-v1-[a-f0-9]{64}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Hop | 8 December 2026 |
| --- | --- |
| Your client to `openrouter.ai` | Host `pq` on both probes. Your runtime decides the rest. |
| OpenRouter to the model provider | `unknown`. Not observable from outside. Owner `vendor`. |

- `pq` for the first hop: both probes pass and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default.

## Fix

1. `local` Raise the runtime behind the SDK. See [nodejs.md](nodejs.md), [python.md](python.md), [bun.md](bun.md). Show the diff.
2. `local` Provider routing: when a prompt is sensitive, pin `provider.order` to providers whose own API host passed the endpoint check in their cookbook, and set `allow_fallbacks: false` `[inferred]`. Show the diff.
3. `key` After the client passes, rotate keys that crossed a classical client hop. Settings, Keys: create, deploy, then delete the old key. OpenRouter is a GitHub secret scanning partner.

## Verify

Rerun the host loop and the client check. Record the upstream hop as `unknown` with owner `vendor`.

## Quiet failures

- A pass on `openrouter.ai` says nothing about the provider behind it. Its routing docs name Azure as a provider, and Azure OpenAI hosts were classical on 8 December 2026. See [azure-openai.md](azure-openai.md).
- `allow_fallbacks` defaults to `true`, so a pinned `order` alone still lets OpenRouter fall back to other providers.

## Sources

- https://openrouter.ai/docs/api/reference/authentication
- https://openrouter.ai/docs/features/provider-routing
- https://docs.github.com/en/code-security/secret-scanning/introduction/supported-secret-scanning-patterns
