# Weaviate and Weaviate Cloud

As of: 2026-12-08
Bucket: key-exchange

The Weaviate Cloud console `console.weaviate.cloud` negotiated `X25519MLKEM768` on both probes on 8 December 2026. Cluster endpoints need a real cluster hostname, and the docs publish none, so they are `unknown` until you probe yours. Self-hosted Weaviate serves plain HTTP on 8080 and plain gRPC on 50051. The docs put HTTPS on a reverse proxy, so a self-hosted server reached from another machine without one is `classical` with owner `you`.

## Detect

- SDKs: PyPI `weaviate-client`, npm `weaviate-client`, Go `github.com/weaviate/weaviate-go-client`.
- Env var names: `WEAVIATE_URL`, `WEAVIATE_API_KEY`. Report names only.
- Hosts: cluster hosts under `weaviate.cloud`, with a `grpc-` prefix for gRPC. Self-hosted: `semitechnologies/weaviate` or `cr.weaviate.io` images, ports 8080 and 50051.

## Check

```bash
grep -rnoE '[a-z0-9.-]*weaviate\.cloud|weaviate-client|WEAVIATE_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in console.weaviate.cloud <cluster-host> grpc-<cluster-host>; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
lsof -nP -iTCP:8080 -iTCP:50051 -sTCP:LISTEN        # self-hosted: 127.0.0.1 only = loopback
```

| Item | 8 December 2026 |
| --- | --- |
| `console.weaviate.cloud` | `pq` on both probes |
| Cloud cluster REST and `grpc-` hosts | `unknown`. Probe your own cluster host. |
| Self-hosted 8080 and 50051 without a proxy, reached from another machine | `classical`, no TLS. Owner `you`. |
| Self-hosted bound or published to loopback only | Not on the wire. `Not in use`, `loopback only`. |

## Fix

1. `local` Probe your cluster hosts, REST and `grpc-`, and record each one separately.
2. `remote` Self-hosted: put [nginx.md](nginx.md), [caddy.md](caddy.md) or [traefik.md](traefik.md) with the hybrid in front of both ports. gRPC needs HTTP/2 on the proxy, see [grpc.md](grpc.md). Rollback: restore the previous proxy config.
3. `local` Change `http://` client URLs to the proxy's `https://` URL and set the gRPC secure flag. Show the diff.
4. `key` Rotate API keys that crossed a classical or plain-text hop.

## Verify

Rerun the host loop for both cluster hosts and the `lsof` line.

## Quiet failures

- The REST and gRPC hosts are separate endpoints. One passing says nothing about the other.

## Sources

- https://docs.weaviate.io/cloud/manage-clusters/connect
- https://docs.weaviate.io/deploy/installation-guides/docker-installation
