# Istio

As of: 2026-12-08
Bucket: key-exchange

Sidecars, gateways and waypoints are Envoy, so the Envoy inside each Istio release sets the default. Istio 1.32 ships Envoy 1.40 and sets no curves of its own, so its Envoy proxies offer `X25519MLKEM768` by default `[inferred]`. 1.31 and older stay classical unless you set curves or `COMPLIANCE_POLICY=pqc`. Ambient's ztunnel is rustls and lists the hybrid last, so ztunnel traffic is classical unless `COMPLIANCE_POLICY=pqc` is set on it `[inferred]`.

## Detect

- `istioctl`, `istio-system`, `networking.istio.io`, `kind: IstioOperator`, `istio.io/rev`, `istio.io/dataplane-mode: ambient`, `tlsDefaults`, `ecdhCurves`, `COMPLIANCE_POLICY`.

## Check

```bash
istioctl version                                                           # control and data plane, 1.32+ passes for Envoy proxies
istioctl proxy-status                                                      # VERSION per proxy. Old sidecars keep the old Envoy
kubectl -n istio-system get deploy,ds -o yaml | grep -nE 'image:|COMPLIANCE_POLICY' -A1
kubectl -n istio-system get cm -o yaml | grep -nE 'tlsDefaults|ecdhCurves|X25519|P-256'
kubectl get gateways.networking.istio.io -A -o yaml | grep -nE '^  name:|ecdhCurves|X25519'
kubectl -n <ns> exec <pod> -c istio-proxy -- pilot-agent request GET stats | grep 'ssl.curves'
```

| Path | Post-quantum when |
| --- | --- |
| Sidecars and waypoints (`ISTIO_MUTUAL`) | 1.32 or later `[inferred]`, or 1.27 or later with `COMPLIANCE_POLICY=pqc`. Mesh mTLS ignores `ecdhCurves` |
| Ingress, egress gateways, `DestinationRule` TLS | 1.32 or later `[inferred]`. From 1.25, `meshConfig.tlsDefaults.ecdhCurves` with the hybrid `[inferred]`. From 1.32, per server with `servers[].tls.ecdhCurves` |
| Ambient ztunnel (HBONE, port 15008) | `COMPLIANCE_POLICY=pqc` on istiod and ztunnel, 1.27 or later |
| istiod, pilot-agent (Go) | 1.26 or later declares `go 1.24`. 1.25 and older bake in `tlsmlkem=0`. See [go.md](go.md) |

- `pq`: a gateway address passes both endpoint probes in [openssl.md](openssl.md#check). Inside the mesh, `ssl.curves.X25519MLKEM768` grows on the proxy, or `COMPLIANCE_POLICY=pqc` is set and traffic flows, because that policy leaves no classical group.
- `classical`: proxies on 1.31 or older without the policy, ztunnel without the policy, a curve list without the hybrid, or `COMPLIANCE_POLICY=fips-140-3`, which allows only P-256 and P-384.
- `unknown`: no cluster access, or no `ssl.curves` lines. Istio keeps only a few Envoy stats by default, so a missing line is not proof. Use Fix step 4.

Certificates (bucket `auth-cert`): istiod's self-signed CA and workload keys are RSA 2048 by default, ECDSA with `ECC_SIGNATURE_ALGORITHM=ECDSA`. 1.32 has no ML-DSA option.

## Fix

1. `remote` Upgrade to 1.32.1 or later with a canary revision, then restart workloads so sidecars get the new Envoy. Rollback: move the namespace `istio.io/rev` label back and restart.
2. `local` Gateways on 1.25 to 1.31: add `meshConfig.tlsDefaults.ecdhCurves: [X25519MLKEM768, X25519, P-256]`. Show the diff.
3. `remote` Ambient, or a hybrid-only mesh: set `COMPLIANCE_POLICY=pqc` in istiod's env (Helm `pilot.env`) and in the ztunnel container, then restart. It forces TLS 1.3 and the hybrid only on all mesh and gateway TLS, so classical clients and external services fail. Istio marks it experimental. Pilot it on one revision. Rollback: remove the variable and restart.
4. `local` To prove sidecar traffic, annotate one workload and restart it: `proxy.istio.io/config: '{"proxyStatsMatcher":{"inclusionRegexps":[".*ssl\\.curves.*"]}}'`.

## Verify

Rerun both gateway probes and the `pilot-agent` stats line. `ssl.curves.X25519MLKEM768` must grow.

## Quiet failures

- `tlsDefaults.ecdhCurves` never reaches sidecar mTLS. `COMPLIANCE_POLICY` on istiod alone leaves ztunnel classical. Pods keep the sidecar they started with.
- AKS app routing's managed Istio gateway does not expose `tlsDefaults` and stays classical `[reported]`. Owner `vendor`.

## Sources

- https://istio.io/latest/news/releases/1.27.x/announcing-1.27/change-notes/
- https://istio.io/latest/news/releases/1.32.x/announcing-1.32/change-notes/
- https://istio.io/latest/docs/reference/commands/pilot-discovery/
- https://istio.io/latest/docs/reference/config/istio.mesh.v1alpha1/
- https://istio.io/latest/docs/ops/configuration/telemetry/envoy-stats/
- https://github.com/istio/istio/blob/1.32.1/pkg/model/fips.go
- https://github.com/istio/istio/blob/1.32.1/pilot/pkg/networking/core/listener.go
- https://github.com/istio/proxy/blob/1.32.0/MODULE.bazel
- https://github.com/istio/proxy/blob/release-1.31/WORKSPACE
- https://github.com/istio/ztunnel/blob/1.32.1/src/tls/lib.rs
- https://github.com/rustls/rustls/blob/v/0.23.46/rustls/src/crypto/aws_lc_rs/mod.rs
- https://github.com/istio/istio/blob/1.26.0/go.mod
- https://github.com/istio/istio/blob/1.32.1/pilot/cmd/pilot-agent/options/options.go
- https://github.com/istio/istio/blob/1.32.1/pilot/pkg/bootstrap/istio_ca.go
- https://github.com/Azure/AKS/issues/6139
