# Qdrant and Qdrant Cloud

As of: 2026-12-08
Bucket: key-exchange

The Qdrant Cloud hosts `cloud.qdrant.io` and `api.cloud.qdrant.io` refused a hybrid-only offer on 8 December 2026 and settled on X25519. Account and cluster management is `classical` with Qdrant as owner. Cluster endpoints (`*.cloud.qdrant.io:6333` and `:6334`) need a real cluster name to probe, so they are `unknown` until you probe yours. Self-hosted Qdrant has TLS off by default, which is `classical` with owner `you` once traffic leaves the machine.

## Detect

- SDKs: PyPI `qdrant-client`, npm `@qdrant/js-client-rest`, `@qdrant/js-client-grpc`, Rust `qdrant-client`.
- Env var names: `QDRANT__SERVICE__API_KEY`, `QDRANT__SERVICE__ENABLE_TLS` on the server. Clients send the key in an `api-key` header. Report names only.
- Self-hosted: `qdrant/qdrant` images, ports 6333 (REST), 6334 (gRPC), 6335 (cluster peers).

## Check

```bash
grep -rnoE '[a-z0-9.-]*cloud\.qdrant\.io(:[0-9]+)?|qdrant/qdrant|QDRANT_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in cloud.qdrant.io api.cloud.qdrant.io; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
openssl s_client -connect <cluster-host>:6333 -servername <cluster-host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -m1 'Negotiated TLS1.3 group'   # repeat for :6334 and with X25519MLKEM768:X25519
```

| Item | 8 December 2026 |
| --- | --- |
| `cloud.qdrant.io`, `api.cloud.qdrant.io` | `classical`. `<NULL>` on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| Cloud cluster `:6333`, `:6334` | `unknown`. Probe your cluster host. |
| Self-hosted, `service.enable_tls` off, reached from another machine | `classical`, no TLS. Owner `you`. |
| Self-hosted bound to loopback only | Not on the wire. `Not in use`, `loopback only`. |

## Fix

1. Record the cloud management hosts as `classical`, owner `vendor`.
2. `remote` Self-hosted: set `service.enable_tls`, `tls.cert`, `tls.key`, and `cluster.p2p.enable_tls` for peers, on an image whose TLS library offers the hybrid, or put a hybrid proxy in front. Rollback: restore the previous config and restart.
3. `local` Change `http://` client URLs to `https://`. Show the diff.
4. `key` Rotate API keys that crossed a classical or plain-text hop.

## Verify

Rerun both probes on your cluster host and on any self-hosted endpoint, on 6333 and 6334.

## Quiet failures

- Peer-to-peer cluster traffic on 6335 is a separate hop with its own TLS switch.
- Qdrant is written in Rust. Which rustls provider it uses decides the group. See [rust.md](rust.md) `[inferred]`.

## Sources

- https://qdrant.tech/documentation/security/
- https://qdrant.tech/documentation/cloud/authentication/
