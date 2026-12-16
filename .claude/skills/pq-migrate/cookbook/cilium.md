# Cilium

As of: 2026-12-08
Bucket: key-exchange

Cilium encrypts pod traffic in one of three modes, set by `encryption.type`. WireGuard is classical: its handshake is X25519 and Cilium exposes no pre-shared key. IPsec has no public-key handshake at all, and ztunnel offers the hybrid only last unless told otherwise. Cilium's Gateway and Ingress run cilium-envoy, below the Envoy release that made the hybrid a default.

## Detect

- `cilium version`, `cilium-dbg`, Helm values `encryption.enabled` and `encryption.type`, `cilium.io/v2` resources, `quay.io/cilium/` images, `gatewayClassName: cilium`, `ingressClassName: cilium`, `cilium-ipsec-keys`, `cilium-ztunnel-secrets`, `clustermesh-apiserver`, `hubble-relay`.

## Check

```bash
cilium version                                                             # CLI and running Cilium
kubectl -n kube-system get cm cilium-config -o yaml | grep -E 'enable-(wireguard|ipsec|ztunnel):'
kubectl -n kube-system exec ds/cilium -- cilium-dbg status | grep Encryption
kubectl -n kube-system get ds -o yaml | grep -A1 COMPLIANCE_POLICY                 # ztunnel only
kubectl get gateway -A -o yaml | grep -n 'cilium.io/tls-ecdh-curves'
openssl s_client -connect <clustermesh-or-gateway-host>:<port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Path | Status |
| --- | --- |
| WireGuard (`cilium_wg0`) | `classical`. Noise IK on Curve25519, no PSK setting in Cilium. Owner `you`, because the mode is your choice |
| IPsec | No key exchange on the wire. Keys are pre-shared from the `cilium-ipsec-keys` Secret. `pq` only if that Secret only ever crossed hybrid connections `[inferred]`. The documented key is AES-128 `[inferred]`, a [symmetric.md](symmetric.md) item |
| ztunnel (beta) | `classical` by default `[inferred]`. Its rustls lists `X25519MLKEM768` after X25519. `COMPLIANCE_POLICY=pqc` makes it the only group |
| Gateway API, Ingress | `classical` through 1.20 `[inferred]`. Bundled Envoy 1.38.9 (1.18, 1.19) and 1.39.6 (1.20). 1.21.0-pre.5 bundles Envoy 1.40.2 and adds `cilium.io/tls-ecdh-curves` on Gateway listeners |
| Hubble Relay, peer service, clustermesh-apiserver | Go defaults, no curve list. Hybrid from v1.16.10 and v1.17.4, the first releases with `go 1.24` in `go.mod`. The clustermesh-apiserver bundles etcd v3.6.16 (1.18, 1.19) or v3.7.3 (1.20) |

- `pq`: the endpoint check prints `Negotiated TLS1.3 group: X25519MLKEM768`, or ztunnel runs with `COMPLIANCE_POLICY=pqc`.
- `classical`: `Encryption: Wireguard`, `<NULL>` on an endpoint, or no ML-KEM group in `cilium.io/tls-ecdh-curves`.
- `unknown`: no cluster access. Hubble and clustermesh ask for a client certificate, but the group line prints before that.

## Fix

1. `remote` WireGuard: switch to IPsec, or move sensitive traffic to ztunnel or a mesh such as [linkerd.md](linkerd.md). Rollback: set `encryption.type=wireguard` again and roll the agents.
2. `key` IPsec: create the key with `cilium encrypt create-key` or the documented `kubectl create secret` from a machine whose API server connection is hybrid, see [kubernetes.md](kubernetes.md). Rotate by raising the key ID as the docs describe.
3. `remote` ztunnel: add `COMPLIANCE_POLICY=pqc` with `encryption.ztunnel.extraEnv` and roll the DaemonSet. Rollback: remove the variable and roll again.
4. `remote` Gateway: on 1.21 set the listener option `cilium.io/tls-ecdh-curves: "X25519MLKEM768,X25519"`. On 1.20 and older, terminate TLS in front with a proxy that offers the hybrid. Rollback: remove the option.
5. `remote` Hubble and clustermesh: upgrade Cilium to a supported release. Rollback: `helm rollback cilium`.

## Verify

Rerun the endpoint check against the Gateway, Hubble on each node (4244) and the clustermesh-apiserver (2379). For ztunnel, capture on port 15008 and read the ServerHello group. `4588` is `X25519MLKEM768`.

```bash
sudo tshark -i any -f 'tcp port 15008' -Y 'tls.handshake.type == 2' -T fields -e tls.handshake.extensions_key_share_group -c 5   # ENGINEER-RUN (packet capture, needs root)
```

## Quiet failures

- ztunnel encrypts only namespaces labelled `io.cilium/mtls-enabled=true`, and only TCP. Its built-in CA is RSA 2048 and is for testing only.
- WireGuard and IPsec cover traffic between nodes. Pods on the same node are not encrypted.
- Images come from `quay.io`, which refused a hybrid-only offer on 8 December 2026. Public images only, so low value. Owner `vendor`.

## Sources

- https://docs.cilium.io/en/stable/security/network/encryption-wireguard/
- https://docs.cilium.io/en/stable/security/network/encryption-ipsec/
- https://docs.cilium.io/en/v1.20/security/network/encryption-ztunnel/
- https://www.wireguard.com/protocol/
- https://github.com/cilium/ztunnel/blob/v1.0.0/src/tls/lib.rs
- https://github.com/rustls/rustls/blob/v/0.23.36/rustls/src/crypto/aws_lc_rs/mod.rs
- https://github.com/cilium/cilium/blob/v1.20.5/install/kubernetes/cilium/values.yaml
- https://github.com/cilium/cilium/blob/v1.20.5/images/clustermesh-apiserver/Dockerfile
- https://github.com/cilium/cilium/pull/50075
- https://github.com/cilium/cilium/blob/v1.17.4/go.mod
- https://github.com/cilium/cilium/blob/v1.16.10/go.mod
- https://github.com/envoyproxy/envoy/releases/tag/v1.40.0
