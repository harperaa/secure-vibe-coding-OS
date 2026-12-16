# Azure OpenAI and Azure AI Foundry

As of: 2026-12-08
Bucket: key-exchange

Azure OpenAI and Foundry endpoints are `classical`, with Microsoft as owner. On 8 December 2026 the `*.openai.azure.com`, `*.services.ai.azure.com` and `*.cognitiveservices.azure.com` front ends, and the regional `*.api.cognitive.microsoft.com` hosts, refused a hybrid-only offer and settled on `secp384r1`. Microsoft documents TLS 1.2 with optional TLS 1.3 for these endpoints and has no post-quantum statement for them.

## Detect

- SDKs: the `openai` SDK with `AzureOpenAI` or an Azure base URL, PyPI `azure-ai-inference`, npm `@azure/openai`, PyPI `azure-ai-projects`.
- Env var names: `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `OPENAI_API_VERSION`, `AZURE_AI_PROJECT_ENDPOINT`. Report names only.
- Hosts: `<resource>.openai.azure.com`, `<resource>.services.ai.azure.com`, `<resource>.cognitiveservices.azure.com`, `<region>.api.cognitive.microsoft.com`.

## Check

```bash
grep -rnoE '[a-z0-9-]+\.(openai\.azure\.com|services\.ai\.azure\.com|cognitiveservices\.azure\.com)|AZURE_OPENAI_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in <resource>.openai.azure.com <resource>.services.ai.azure.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key|alert' || echo 'no handshake'; done; done
openssl s_client -connect <resource>.openai.azure.com:443 -servername <resource>.openai.azure.com -tls1_3 </dev/null 2>&1 | grep 'Peer Temp Key'   # default groups: secp384r1
```

| Host | 8 December 2026 |
| --- | --- |
| `*.openai.azure.com`, `*.services.ai.azure.com`, `*.cognitiveservices.azure.com` | `classical`. Both probes end in alert 70. Default groups land on `secp384r1`. Owner `vendor`. |
| `<region>.api.cognitive.microsoft.com` (eastus tested) | `classical`, same behaviour. Owner `vendor`. |

- `classical`, owner `vendor`: both probes fail or print `<NULL>`. Record the refused hybrid-only probe as evidence.
- `pq`: both probes print `X25519MLKEM768`. Not seen on any Azure OpenAI host.

## Fix

1. Record each Azure OpenAI and Foundry host as `classical`, owner `vendor`.
2. `local` For sensitive prompts, decide whether to call a host that passes for the same model family: [openai-api.md](openai-api.md) for OpenAI models, [anthropic-api.md](anthropic-api.md) or [aws-bedrock.md](aws-bedrock.md) for Claude `[inferred]`. This is a business decision. Show the diff if you take it.
3. `local` Raise the runtime anyway, so your calls switch when Microsoft does. See [nodejs.md](nodejs.md), [python.md](python.md), [dotnet.md](dotnet.md).
4. `key` Prefer Microsoft Entra ID over keys: `azure_ad_token_provider` with the Cognitive Services OpenAI User role. To rotate keys, regenerate Key2, move clients to it, then regenerate Key1. Rollback: Key1 stays valid until you regenerate it.

## Verify

Rerun the host loop against your own resource name. Expect `X25519MLKEM768` on both probes before you change the status.

## Quiet failures

- Azure Front Door defaults to the hybrid on the client side since 6 November 2026. A Front Door or API Management layer in front of Azure OpenAI changes only the first hop. Its hop to the origin is still classical `[inferred]`. See [azure.md](azure.md).
- An open Bun issue reports `ECONNRESET` from one Azure OpenAI region on Windows when the client sends the larger hybrid ClientHello. Do not turn the hybrid off globally for it. See [bun.md](bun.md).
- Both probes failing looks like a network error. Run the default-groups line to confirm the host is up.

## Sources

- https://learn.microsoft.com/en-us/azure/ai-services/security-features
- https://learn.microsoft.com/en-us/azure/foundry/openai/api-version-lifecycle
- https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/configure-entra-id
- https://learn.microsoft.com/en-us/azure/ai-services/rotate-keys
- https://techcommunity.microsoft.com/blog/post-quantum-crypto-tech-blog/azure-front-door-now-supports-post-quantum-resilient-hybrid-tls-1-3/4571081
- https://github.com/oven-sh/bun/issues/49346
