# F5 NGINX Gateway Fabric

As of: 2026-12-08
Bucket: key-exchange

NGINX Gateway Fabric (NGF) implements the Gateway API with a Go control plane and an nginx data plane image. The data plane sets no `ssl_ecdh_curve` unless a listener asks for one, so the OpenSSL in the nginx image decides. That image has OpenSSL 3.5 from NGF v2.1.0, so v2.1.0 and later are hybrid by default.

## Detect

- `gatewayClassName: nginx`, `gateway.nginx.org/` resources (`NginxProxy`, `ClientSettingsPolicy`, `SnippetsFilter`), Helm chart `nginx-gateway-fabric`.
- Images `ghcr.io/nginx/nginx-gateway-fabric` (control plane) and `ghcr.io/nginx/nginx-gateway-fabric/nginx` (data plane).
- `nginx.org/ssl-ecdh-curve` or `nginx.org/ssl-protocols` under a Gateway listener's `tls.options`.

## Check

```bash
kubectl get pods -A -o jsonpath='{range .items[*]}{.metadata.namespace}/{.metadata.name}{" "}{.spec.containers[*].image}{"\n"}{end}' | grep nginx-gateway-fabric
kubectl exec -n <ns> <data-plane-pod> -c nginx -- nginx -V 2>&1 | grep -i openssl   # 3.5+ passes. Reads the binary only
kubectl get gateways -A -o yaml | grep -nE 'gatewayClassName|nginx.org/ssl-ecdh-curve|nginx.org/ssl-protocols'
kubectl get snippetsfilters,snippetspolicies -A -o yaml 2>/dev/null | grep -n 'ssl_ecdh_curve'
```

Then run both endpoint probes in [openssl.md](openssl.md#check) against each Gateway listener host.

- `pq`: both probes print `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: a data plane image below v2.1.0, OpenSSL below 3.5, or `nginx.org/ssl-ecdh-curve` set without an ML-KEM group. Owner `you`.
- `unknown`: no cluster access and the host is unreachable, or the local `openssl` is below 3.5.

| Data plane image `nginx-gateway-fabric/nginx`, read 8 December 2026 | OpenSSL |
| --- | --- |
| 1.6.2, 2.0.0 to 2.0.2 | 3.3.x. Classical |
| 2.1.0 (14 August 2025) | 3.5.1. Hybrid by default |
| 2.9.1 (latest) | 3.5.9. Hybrid by default |
| NGINX Plus data plane | Not read. The probe decides |

## Fix

1. `remote` Upgrade NGF to v2.9.1, or at least v2.1.0. Rollback: `helm rollback <release> <revision>`.
2. `local` Leave `nginx.org/ssl-ecdh-curve` unset to keep OpenSSL's default. To pin groups per listener (v2.7.0 and later), list the hybrid first. Show the diff:
   ```yaml
   listeners:
   - name: https
     protocol: HTTPS
     port: 443
     tls:
       options:
         nginx.org/ssl-ecdh-curve: "X25519MLKEM768:X25519:prime256v1"
   ```
3. `local` Remove a classical `ssl_ecdh_curve` from any `SnippetsFilter` or `SnippetsPolicy`.

## Verify

Rerun both endpoint probes against each listener host. Options are per listener, so check one host per listener.

## Quiet failures

- `nginx.org/ssl-protocols: "TLSv1.2"` without `TLSv1.3` stays classical with any OpenSSL.
- A `TLSRoute` in `Passthrough` mode leaves the handshake to the backend. Check the backend.
- The control plane talks to its data plane over gRPC with its own TLS. Upgrading NGF covers both `[inferred]`.
- A cloud load balancer that terminates TLS in front decides instead. See [aws.md](aws.md), [gcp.md](gcp.md), [azure.md](azure.md).

## Sources

- https://github.com/nginx/nginx-gateway-fabric/releases/tag/v2.1.0
- https://github.com/nginx/nginx-gateway-fabric/releases/tag/v2.9.1
- https://github.com/nginx/nginx-gateway-fabric/blob/main/CHANGELOG.md
- https://github.com/nginx/nginx-gateway-fabric/pull/5534
- https://github.com/nginx/nginx-gateway-fabric/blob/main/internal/controller/state/graph/gateway_listener.go
- https://github.com/nginx/nginx-gateway-fabric/blob/main/examples/https-termination/gateway.yaml
- https://github.com/nginx/nginx-gateway-fabric/blob/v2.9.1/build/Dockerfile.nginx
