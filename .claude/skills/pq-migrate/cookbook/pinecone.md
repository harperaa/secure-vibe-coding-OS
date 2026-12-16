# Pinecone

As of: 2026-12-08
Bucket: key-exchange

Pinecone has two hops. The control plane `api.pinecone.io` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The per-index data plane hosts, where your vectors, metadata and query text go, spoke TLS 1.2 only with P-256 on the documented example hosts. Data plane traffic is `classical` with Pinecone as owner. No Pinecone statement on post-quantum TLS was found.

## Detect

- SDKs: PyPI `pinecone`, npm `@pinecone-database/pinecone`, Go `github.com/pinecone-io/go-pinecone`, Java `io.pinecone.clients`.
- Env var names: `PINECONE_API_KEY`. The key travels in the `Api-Key` header. Report names only.
- Hosts: `api.pinecone.io`, index hosts `<index>-<id>.svc.<env>.pinecone.io`. Pinecone Local serves plain HTTP on 5080.

## Check

```bash
grep -rnoE '[a-z0-9.-]*pinecone\.io|@pinecone-database/pinecone|PINECONE_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.pinecone.io <index-host>; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
openssl s_client -connect <index-host>:443 -servername <index-host> </dev/null 2>&1 | grep -E 'Protocol|Peer Temp Key'
```

| Host | 8 December 2026 |
| --- | --- |
| `api.pinecone.io` (control plane) | `pq` on both probes |
| `docs-example-curl-4zo0ijk.svc.aped-4627-b74a.pinecone.io`, `docs-example-govk0nt.svc.apw5-4e34-81fa.pinecone.io` (data plane examples from the docs) | `classical`. No TLS 1.3. TLS 1.2 with P-256. Owner `vendor`. |
| Your own index host | Probe it. `unknown` until you do. |

## Fix

1. Record your index host's status from the probe. If it matches the examples, record `classical`, owner `vendor`, with the TLS 1.2 line as evidence.
2. `local` Keep raw sensitive text out of vector metadata, and store a reference instead `[inferred]`. Show the diff.
3. `local` Raise your runtime anyway, so calls switch when Pinecone does. See [python.md](python.md), [nodejs.md](nodejs.md).
4. `key` After the data plane passes, rotate API keys that crossed it.

## Verify

Rerun the probes against your own index host. Expect `X25519MLKEM768` on both before you change the status.

## Quiet failures

- The control plane passing hides the data plane failing. Most traffic goes to the index host.
- Embeddings can leak information about the text they encode `[inferred]`. Treat vectors as sensitive.

## Sources

- https://docs.pinecone.io/guides/manage-data/target-an-index
- https://docs.pinecone.io/guides/operations/local-development
- https://github.com/pinecone-io/pinecone-python-client
