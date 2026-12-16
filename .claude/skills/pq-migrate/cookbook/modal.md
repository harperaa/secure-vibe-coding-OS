# Modal

As of: 2026-12-08
Bucket: key-exchange

Modal's client SDKs talk gRPC to `api.modal.com`, and web endpoints are served at `*.modal.run`. Both, and the custom-domain target `cname.<region>.modal.domains`, negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`. Your client runtime decides the hop to Modal, and your container image decides calls made from inside Modal. Owner `you`.

## Detect

- SDKs: PyPI `modal`, npm `modal`. `modal deploy`, `modal run`, `@app.function`, `@modal.fastapi_endpoint`.
- Env var names: `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`, `MODAL_SERVER_URL`. Config file `~/.modal.toml`. Report names only, never open the file.
- Hosts: `api.modal.com`, `<workspace>--<label>.modal.run`.

## Check

```bash
grep -rnoE '[a-z0-9.-]*\.modal\.run|api\.modal\.com|MODAL_[A-Z_]+|import modal' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.modal.com <workspace>--<label>.modal.run; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.modal.com` | `pq` on both probes |
| `*.modal.run` (documented example `ecorp-prod--speechify.modal.run`) | `pq` on both probes |
| `cname.us-east.modal.domains` | `pq` on both probes |
| Outbound calls from your Modal functions | Decided by the image. See [python.md](python.md). |

## Fix

1. `local` Raise the Python or Node runtime that runs the Modal client. The client uses gRPC, see [grpc.md](grpc.md) and [python.md](python.md). Show the diff.
2. `local` Use a function image with OpenSSL 3.5 or later, so outbound calls offer the hybrid. Show the image definition diff.
3. `key` Rotate Modal tokens that crossed a classical client hop: create a new token, deploy it, then revoke the old one in the dashboard.

## Verify

Rerun the host loop for your own web endpoints and the client check for the client runtime and inside one function.

## Quiet failures

- A pass for `api.modal.com` over HTTPS does not prove the gRPC client offers the hybrid. Its TLS comes from the gRPC library.

## Sources

- https://modal.com/docs/guide/webhook-urls
- https://modal.com/docs/reference/modal.config
- https://pypi.org/project/modal/
