# Novita AI

As of: 2026-12-08
Bucket: key-exchange

`api.novita.ai` speaks TLS 1.2 only and negotiated P-256 on 8 December 2026. It cannot offer the hybrid at all, so Novita API traffic is `classical` with Novita as owner. No Novita statement on post-quantum TLS was found.

## Detect

- Base URLs: `https://api.novita.ai/openai` (current docs) and `https://api.novita.ai/v3/openai` (older docs), usually with the `openai` SDK. PyPI `novita-client`, npm `novita-sdk`.
- Env var names: `NOVITA_API_KEY`. Report names only.

## Check

```bash
grep -rnoE 'api\.novita\.ai|novita-(client|sdk)|NOVITA_API_KEY' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.novita.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
openssl s_client -connect api.novita.ai:443 -servername api.novita.ai -tls1_2 </dev/null 2>&1 | grep 'Peer Temp Key'   # the TLS 1.2 group
```

| Host | 8 December 2026 |
| --- | --- |
| `api.novita.ai` | `classical`. No TLS 1.3 (both probes print `<NULL>`). TLS 1.2 with P-256. Owner `vendor`. |

## Fix

1. Record the host as `classical`, owner `vendor`, with the failed TLS 1.3 probes and the TLS 1.2 P-256 line as evidence.
2. `local` For sensitive prompts, decide whether to call the same open-weight model on a host that passes `[inferred]`. Show the diff if you take it.
3. `key` After the host passes, rotate keys that crossed the classical hop.

## Verify

Rerun the host loop. Expect `X25519MLKEM768` on both probes before you change the status.

## Quiet failures

- Both TLS 1.3 probes printing `<NULL>` looks like a network error. Run the TLS 1.2 line to confirm the host is up before you record the status.
- A model router can send your request to Novita. The router's own pass says nothing about that hop. See [openrouter.md](openrouter.md).

## Sources

- https://docs.novita.ai/guides/llm-api
- https://pypi.org/project/novita-client/
