# Chroma and Chroma Cloud

As of: 2026-12-08
Bucket: key-exchange

The Chroma Cloud hosts `api.trychroma.com` and `europe-west1.gcp.trychroma.com` refused a hybrid-only offer on 8 December 2026 and settled on X25519. Documents, embeddings and queries sent to Chroma Cloud are `classical` with Chroma as owner. A self-hosted Chroma server serves plain HTTP on port 8000 in the docs' examples, which is `classical` with owner `you` once traffic leaves the machine.

## Detect

- SDKs: PyPI `chromadb`, npm `chromadb`. `CloudClient(`, `HttpClient(`.
- Env var names: `CHROMA_API_KEY`, `CHROMA_TENANT`, `CHROMA_DATABASE`. Report names only.
- Self-hosted: `chromadb/chroma` images, `chroma run`, port 8000.

## Check

```bash
grep -rnoE '[a-z0-9.-]*trychroma\.com|(Cloud|Http)Client\(|chromadb/chroma|CHROMA_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.trychroma.com europe-west1.gcp.trychroma.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
lsof -nP -iTCP:8000 -sTCP:LISTEN                    # self-hosted: 127.0.0.1 only = loopback
```

| Item | 8 December 2026 |
| --- | --- |
| `api.trychroma.com` | `classical`. `<NULL>` on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| `europe-west1.gcp.trychroma.com` | `classical`. Alert 40 on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| Self-hosted on plain HTTP, reached from another machine | `classical`, no TLS. Owner `you`. |
| Self-hosted bound to loopback, or embedded `PersistentClient` | Not on the wire. `Not in use`, `loopback only`. |

## Fix

1. Record the Chroma Cloud hosts as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
2. `remote` Self-hosted: put [nginx.md](nginx.md) or [caddy.md](caddy.md) with the hybrid in front, and bind Chroma to `127.0.0.1`. Rollback: restore the previous proxy and bind settings.
3. `local` Change `HttpClient` calls to use `ssl=True` and the proxy host. Show the diff.
4. `key` After the hosts pass, rotate API keys that crossed them.

## Verify

Rerun the host loop and the `lsof` line. For a proxy, run both endpoint probes against it.

## Quiet failures

- An embedded client (`PersistentClient`) writes to local disk and sends nothing over the network.
- The cloud key travels in the `X-Chroma-Token` header on every request.

## Sources

- https://docs.trychroma.com/cloud/getting-started
- https://github.com/chroma-core/chroma/blob/main/chromadb/__init__.py
