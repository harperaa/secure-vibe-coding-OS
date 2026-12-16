# Linkerd

As of: 2026-12-08
Bucket: key-exchange

Linkerd's proxy encrypts traffic between meshed pods with TLS 1.3 and prefers `X25519MLKEM768` from edge-25.8.4, which became stable 2.19. Two things decide: the proxy version in each running pod, and whether that proxy is a FIPS build. The FIPS build offers only P-256 and P-384, so it stays classical.

## Detect

- `linkerd version`, `linkerd.io/inject` annotations, the `linkerd` and `linkerd-viz` namespaces, `cr.l5d.io/linkerd/proxy` images, Helm charts `linkerd-control-plane` and `linkerd-crds`.
- Buoyant Enterprise for Linkerd runs the same proxy. Its FIPS build reports `tls_fips="true"` in the metric below.

## Check

```bash
linkerd version --short                                       # client and control plane. 2.19+ or edge-25.8.4+
linkerd version --proxy --short                               # every data-plane proxy version in the cluster
linkerd diagnostics proxy-metrics -n <ns> deploy/<name> | grep '^rustls_info'
go version -m "$(command -v linkerd)" 2>/dev/null | grep -i tlsmlkem   # CLI to API server. tlsmlkem=0 = classical
```

- `pq`: `tls_kx_groups` starts with `X25519MLKEM768`, `tls_fips="false"`, and both ends of the connection run that proxy.
- `classical`: a proxy older than edge-25.8.4 or 2.19, `tls_kx_groups="SECP256R1,SECP384R1,"`, `tls_fips="true"`, or no `rustls_info` line. Stable 2.18 maps to edge-25.4.4 and is classical.
- `unknown`: no cluster access, or the pod is not meshed. An unmeshed pod gets no Linkerd TLS at all.
- The metric shows what the proxy offers, not what one connection negotiated. Both proxies use the same group list, so the hybrid wins when both offer it `[inferred]`. Verify proves it on the wire.

| Version | What changes |
| --- | --- |
| edge-25.8.4 (22 August 2025) | Proxy prefers `X25519MLKEM768` |
| 2.19 = edge-25.10.7 (October 2025) | Stable with aws-lc and ML-KEM-768 on by default. `rustls_info` metric exported |
| FIPS feature `rustls-aws-lc-fips` | Offers only `SECP256R1` and `SECP384R1`. Open request to add `SECP256R1MLKEM768`, no release yet |

Certificates (bucket `auth-cert`): the trust anchor, issuer and every proxy certificate must be ECDSA P-256. The proxy verifies only ECDSA, Ed25519 and RSA signatures. There is no ML-DSA option.

## Fix

1. `remote` Upgrade the control plane to 2.19 or later, or edge-25.8.4 or later. Rollback: reinstall the previous chart version with the same values.
2. `remote` Restart meshed workloads so they get the new proxy: `kubectl -n <ns> rollout restart deploy`. Proxies are injected at pod creation, so pods keep the old one until restarted. Rollback: `kubectl rollout undo` per workload.
3. `local` CLI: install a `linkerd` CLI from 2.19 or later. The 2.18 CLI has a `go 1.23` line, which bakes in `tlsmlkem=0`.
4. `remote` FIPS proxies: no hybrid option exists. Weigh FIPS against key exchange per namespace, or wait for the upstream change. Show the tradeoff, do not pick for the user.
5. `key` Certificates: no post-quantum option. Keep the issuer short-lived and rotated, see [private-pki-mtls.md](private-pki-mtls.md).

## Verify

Rerun `linkerd version --proxy` until no old proxy remains. For wire proof, capture on a node (root, read-only) and read the ServerHello group. `4588` is `X25519MLKEM768`, `29` is X25519.

```bash
sudo tshark -i any -f 'tcp port 4143' -Y 'tls.handshake.type == 2' -T fields -e tls.handshake.extensions_key_share_group -c 5   # ENGINEER-RUN (packet capture, needs root)
```

## Quiet failures

- A mixed rollout. A new proxy talking to a pod that was never restarted falls back to X25519.
- Traffic Linkerd does not see: unmeshed pods, `config.linkerd.io/skip-outbound-ports`, opaque or host-network pods. That hop is plain unless the app adds TLS.
- The ingress hop into the mesh belongs to the ingress controller. Check it with its own cookbook.
- Images come from `cr.l5d.io`, which refused a hybrid-only offer on 8 December 2026 and picked X25519 when offered both. Public images only, so low value. Owner `vendor`.

## Sources

- https://linkerd.io/2025/10/31/announcing-linkerd-2.19/
- https://linkerd.io/2025/09/05/linkerd-edge-release-roundup/
- https://github.com/linkerd/linkerd2/releases/tag/edge-25.8.4
- https://linkerd.io/releases/
- https://github.com/linkerd/linkerd2-proxy/blob/main/linkerd/rustls/src/crypto.rs
- https://github.com/linkerd/linkerd2-proxy/blob/main/linkerd/app/core/src/tls_info.rs
- https://github.com/linkerd/linkerd2/issues/15842
- https://github.com/linkerd/linkerd2/blob/edge-25.4.4/go.mod
- https://github.com/linkerd/linkerd2/blob/edge-25.10.7/go.mod
- https://linkerd.io/2-edge/tasks/generate-certificates/
- https://www.wireshark.org/docs/dfref/t/tls.html
