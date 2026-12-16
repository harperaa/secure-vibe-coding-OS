# SambaNova Cloud

As of: 2026-12-08
Bucket: key-exchange

`api.sambanova.ai` refused a hybrid-only offer with alert 40 on 8 December 2026 and settled on X25519 by default. SambaNova Cloud API traffic is `classical` with SambaNova as owner. No SambaNova statement on post-quantum TLS was found.

## Detect

- SDKs: PyPI `sambanova`, npm `sambanova`, or the `openai` SDK with base URL `https://api.sambanova.ai/v1`.
- Env var names: `SAMBANOVA_API_KEY`. Report names only.
- Host: `api.sambanova.ai`.

## Check

```bash
grep -rnoE 'api\.sambanova\.ai|SAMBANOVA_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.sambanova.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.sambanova.ai` | `classical`. Alert 40 on the hybrid-only offer, X25519 by default. Owner `vendor`. |

## Fix

1. Record the host as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
2. `local` For sensitive prompts, decide whether to call the same open-weight model on a host that passes `[inferred]`. Show the diff if you take it.
3. `local` Raise your runtime anyway, so calls switch when SambaNova does. See [python.md](python.md), [nodejs.md](nodejs.md).
4. `key` After the host passes, rotate keys that crossed the classical hop.

## Verify

Rerun the host loop. Expect `X25519MLKEM768` on both probes before you change the status.

## Quiet failures

- A model router can send your request to SambaNova. The router's own pass says nothing about that hop. See [openrouter.md](openrouter.md).

## Sources

- https://docs.sambanova.ai/cloud/docs/get-started/quickstart
- https://sambanova.ai/blog/introducing-the-sambanova-sdk
