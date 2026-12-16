# DeepInfra

As of: 2026-12-08
Bucket: key-exchange

`api.deepinfra.com` negotiated `X25519MLKEM768` on both probes on 8 December 2026. A probe on 7 December found it classical, so the switch is recent. The server side is now `pq`, and your HTTP client decides the hop. Owner `you`. No DeepInfra statement on post-quantum TLS was found.

## Detect

- SDKs: the `openai` SDK with base URL `https://api.deepinfra.com/v1/openai`, PyPI `deepinfra`, npm `deepinfra`.
- Env var names: `DEEPINFRA_API_KEY`. Report names only.
- Host: `api.deepinfra.com`.

## Check

```bash
grep -rnoE 'api\.deepinfra\.com|DEEPINFRA_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.deepinfra.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | Status |
| --- | --- |
| `api.deepinfra.com` | `pq` on both probes, 8 December 2026. Classical on 7 December. |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default, or the host failing a rerun.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `key` Rotate keys that crossed the hop before 8 December 2026, or through a classical client. Dashboard, API keys: create, deploy, then delete the old key.

## Verify

Rerun the host loop and the client check. A status that changed within a day can change back, so rerun before each report.

## Quiet failures

- A recent switch may be a partial rollout across edge locations. Rerun from the region your servers run in.

## Sources

- https://docs.deepinfra.com/chat/overview
- https://pypi.org/project/deepinfra/
