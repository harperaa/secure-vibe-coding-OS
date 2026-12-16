# Braintrust

As of: 2026-12-08
Bucket: key-exchange

Braintrust logging and evals upload prompts, outputs and datasets. `api.braintrust.dev`, the EU host `api-eu.braintrust.dev` and `www.braintrust.dev` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`, and your SDK's runtime decides the hop. Owner `you`. With a self-hosted data plane, your own endpoint decides the server side.

## Detect

- SDKs: PyPI `braintrust`, npm `braintrust`.
- Env var names: `BRAINTRUST_API_KEY`, `BRAINTRUST_API_URL`, `BRAINTRUST_APP_URL`. Report names only.
- Hosts: `api.braintrust.dev`, `api-eu.braintrust.dev`, `www.braintrust.dev`, or a self-hosted data plane URL.

## Check

```bash
grep -rnoE '[a-z-]*\.?braintrust\.dev|BRAINTRUST_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.braintrust.dev api-eu.braintrust.dev www.braintrust.dev; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.braintrust.dev`, `api-eu.braintrust.dev`, `www.braintrust.dev` | `pq` on both probes |
| Self-hosted data plane in `BRAINTRUST_API_URL` | Run the endpoint check. Owner `you`. |

- `pq` for your service: the host passes and your runtime passes the [client check](openssl.md#client-check).

## Fix

1. `local` Raise the runtime that sends logs. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `remote` Self-hosted data plane: the docs' example fronts it with CloudFront, which offers the hybrid to viewers but not to origins. See [aws.md](aws.md). Rollback: restore the previous distribution config.
3. `key` After the client passes, rotate keys that crossed a classical hop. Settings, API keys: create, deploy, then delete the old key.

## Verify

Rerun the host loop, or the endpoint check on your data plane, and the client check for the runtime that sends logs.

## Quiet failures

- The Braintrust AI proxy forwards prompts to model providers. Each provider host is its own hop.

## Sources

- https://www.braintrust.dev/docs/api-reference
- https://www.braintrust.dev/docs/sdks/python/api-reference
- https://www.braintrust.dev/docs/admin/self-hosting
