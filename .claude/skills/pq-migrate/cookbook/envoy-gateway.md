# Envoy Gateway

As of: 2026-12-08
Bucket: key-exchange

Envoy Gateway runs Envoy proxies from a default image and passes `ecdhCurves` to Envoy only when you set it. v1.10.0 ships Envoy 1.40.2, so its listeners and backend TLS offer `X25519MLKEM768` by default. v1.3.0 to v1.9.x ship Envoy 1.33 to 1.39 and stay classical until `ecdhCurves` lists the hybrid. The CRD comments still say the default is `X25519, P-256`. The Envoy version decides, not that text.

## Detect

- `gateway.envoyproxy.io/v1alpha1`, `kind: EnvoyProxy`, `kind: ClientTrafficPolicy`, `controllerName: gateway.envoyproxy.io/gatewayclass-controller`, chart `gateway-helm`, namespace `envoy-gateway-system`.

## Check

```bash
kubectl get pods -A -o jsonpath='{range .items[*]}{range .spec.containers[*]}{.image}{"\n"}{end}{end}' | grep -E 'envoyproxy/(gateway|envoy):' | sort -u   # gateway v1.10.0+ and envoy v1.40+ pass
kubectl get clienttrafficpolicies.gateway.envoyproxy.io -A -o yaml | grep -nE '^  name:|ecdhCurves|X25519|P-256'
kubectl get envoyproxies.gateway.envoyproxy.io -A -o yaml | grep -nE '^  name:|image:|backendTLS|ecdhCurves|X25519'
kubectl get backends.gateway.envoyproxy.io -A -o yaml 2>/dev/null | grep -nE '^  name:|ecdhCurves|X25519'
```

Then run both endpoint probes in [openssl.md](openssl.md#check) against each Gateway listener address.

- `pq`: both probes print `X25519MLKEM768`. For backend TLS, the stats check in Verify shows the hybrid on the cluster.
- `classical`: proxy image below `envoy:*-v1.40` with no `ecdhCurves`, or an `ecdhCurves` list without `X25519MLKEM768`.
- `unknown`: no cluster access, listener unreachable, or local `openssl` below 3.5.

| Envoy Gateway | Bundled Envoy | Default |
| --- | --- | --- |
| v1.2.x and older | 1.32 and older | Cannot offer the hybrid |
| v1.3.0 to v1.9.x | 1.33.0 to 1.39.x | Classical. `ecdhCurves` accepts the hybrid |
| v1.10.0 | 1.40.2 | Hybrid, downstream and upstream |

## Fix

1. `remote` Upgrade Envoy Gateway to v1.10.0 or later with `helm upgrade`. The proxies roll to Envoy 1.40.2. Rollback: `helm rollback <release> <revision>`.
2. `local` On v1.3 to v1.9, list the hybrid for clients on each Gateway. Show the diff.
   ```yaml
   apiVersion: gateway.envoyproxy.io/v1alpha1
   kind: ClientTrafficPolicy
   metadata: {name: pq-tls, namespace: <gateway-namespace>}
   spec:
     targetRefs: [{group: gateway.networking.k8s.io, kind: Gateway, name: <gateway>}]
     tls:
       ecdhCurves: [X25519MLKEM768, X25519, P-256]
   ```
3. `local` Backend hop: the same list under `spec.backendTLS.ecdhCurves` in the `EnvoyProxy`, or `spec.tls.ecdhCurves` on a `Backend`. A `Backend` value overrides the `EnvoyProxy` default.
4. `local` Remove or raise a pinned `spec.provider.kubernetes.envoyDeployment.container.image` that names Envoy below 1.40.

## Verify

Rerun both endpoint probes. For backend TLS, read the proxy's admin stats on loopback port 19000:

```bash
kubectl -n envoy-gateway-system port-forward pod/<envoy-pod> 19000:19000 &
curl -s localhost:19000/stats | grep -E '\.ssl\.curves\.'     # X25519MLKEM768 counters must grow
```

## Quiet failures

- A `ClientTrafficPolicy` covers only its target Gateway or listener. The hop to the pod is backend TLS, the mesh or plain HTTP.
- A cloud load balancer in front of the Gateway Service terminates TLS itself. Check it with its cloud cookbook.

## Sources

- https://github.com/envoyproxy/gateway/blob/v1.10.0/api/v1alpha1/shared_types.go
- https://github.com/envoyproxy/gateway/blob/v1.3.0/api/v1alpha1/shared_types.go
- https://github.com/envoyproxy/gateway/blob/v1.10.0/api/v1alpha1/tls_types.go
- https://github.com/envoyproxy/gateway/blob/v1.10.0/api/v1alpha1/backend_types.go
- https://github.com/envoyproxy/gateway/blob/v1.10.0/internal/xds/bootstrap/bootstrap.go
- https://gateway.envoyproxy.io/news/releases/notes/v1.10.0/
