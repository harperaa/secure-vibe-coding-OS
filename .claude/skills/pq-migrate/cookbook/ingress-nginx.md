# ingress-nginx (community Kubernetes controller)

As of: 2026-12-08
Bucket: key-exchange

The community controller from `kubernetes/ingress-nginx` runs nginx on the Alpine OpenSSL in its image, with `ssl-ecdh-curve: auto`, which keeps OpenSSL's own group list. Images v1.11.8, v1.12.4, v1.13.0 and later ship OpenSSL 3.5 and offer `X25519MLKEM768` by default, while earlier images ship 3.3 and stay classical. The project was archived on 24 March 2026 and gets no more fixes, so a passing check still leaves a move to plan.

## Detect

- `ingressClassName: nginx`, `nginx.ingress.kubernetes.io/` annotations, `registry.k8s.io/ingress-nginx/controller` images, Helm chart `ingress-nginx`. The AKS application routing add-on (`webapprouting.kubernetes.azure.com`) runs it too.
- `ssl-ecdh-curve`, `ssl-protocols`, `http-snippet` or `server-snippet` in the controller ConfigMap or Helm `controller.config`.

## Check

```bash
kubectl get pods -A -l app.kubernetes.io/name=ingress-nginx -o jsonpath='{range .items[*]}{.metadata.namespace}{" "}{.spec.containers[0].image}{"\n"}{end}'
kubectl get cm -A -l app.kubernetes.io/name=ingress-nginx -o yaml | grep -nE 'ssl-ecdh-curve|ssl-protocols|ssl_ecdh_curve'
kubectl exec -n <ns> deploy/<controller> -- nginx -V 2>&1 | grep -i openssl          # 3.5+ passes. Reads the binary only
grep -rnE 'ssl-ecdh-curve|ssl_ecdh_curve|ingress-nginx/controller:v' --include='*.yaml' --include='*.yml' .
```

Then run both endpoint probes in [openssl.md](openssl.md#check) against each ingress host from outside the cluster.

- `pq`: both probes print `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: an image below v1.11.8, v1.12.4 or v1.13.0, OpenSSL below 3.5 in `nginx -V`, or `ssl-ecdh-curve` set to a list without an ML-KEM group. Owner `you`.
- `unknown`: no cluster access and the host is unreachable, or the local `openssl` is below 3.5.

| Controller | OpenSSL in the image, read 8 December 2026 |
| --- | --- |
| v1.11.7, v1.12.3 and earlier | 3.3.x on Alpine 3.21. Classical |
| v1.11.8, v1.12.4, v1.13.0 | 3.5.0 on Alpine 3.22. Hybrid by default |
| v1.13.9, v1.14.5, v1.15.1 (last) | 3.5.5 on Alpine 3.23. Hybrid by default |

## Fix

1. `remote` Upgrade the controller to v1.15.1, or at least v1.11.8, v1.12.4 or v1.13.0. Rollback: `helm rollback <release> <revision>` or the previous image tag.
2. `local` Remove a pinned `ssl-ecdh-curve` from the ConfigMap or Helm values, or list the hybrid first. Show the diff:
   ```yaml
   controller:
     config:
       ssl-ecdh-curve: "X25519MLKEM768:X25519:prime256v1"
   ```
3. `local` Remove `ssl_ecdh_curve` from `http-snippet`, `server-snippet` and `nginx.ingress.kubernetes.io/server-snippet`.
4. `remote` Plan the move off the archived controller. Gateway API: [envoy-gateway.md](envoy-gateway.md), [istio.md](istio.md), [nginx-gateway-fabric.md](nginx-gateway-fabric.md), [traefik.md](traefik.md). Ingress API: [nginx-ingress-controller.md](nginx-ingress-controller.md). `ingress2gateway` converts manifests. Run old and new side by side, then move DNS. Rollback: move DNS back.

## Verify

Rerun both endpoint probes against every ingress host. Each host can sit behind a different controller or load balancer.

## Quiet failures

- A cloud load balancer in front that terminates TLS decides instead. See [aws.md](aws.md), [gcp.md](gcp.md), [azure.md](azure.md).
- The hop from the controller to the pod is separate. `backend-protocol: HTTPS` uses nginx's proxy TLS. Plain HTTP needs a mesh.
- TLS 1.2 clients always get a classical exchange. `ssl-protocols` defaults to `TLSv1.2 TLSv1.3`.
- AKS application routing got security patches only through November 2026. Its image is not the upstream one. Probe it.

## Sources

- https://github.com/kubernetes/ingress-nginx
- https://github.com/kubernetes/ingress-nginx/releases/tag/controller-v1.11.8
- https://github.com/kubernetes/ingress-nginx/releases/tag/controller-v1.12.4
- https://github.com/kubernetes/ingress-nginx/releases/tag/controller-v1.15.1
- https://github.com/kubernetes/ingress-nginx/blob/controller-v1.15.1/images/nginx/rootfs/Dockerfile
- https://github.com/kubernetes/ingress-nginx/blob/controller-v1.15.1/internal/ingress/controller/config/config.go
- https://github.com/kubernetes/ingress-nginx/blob/controller-v1.15.1/rootfs/etc/nginx/template/nginx.tmpl
- https://github.com/nginx/nginx/blob/master/src/event/ngx_event_openssl.c
- https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/
- https://learn.microsoft.com/en-us/azure/aks/app-routing-nginx-to-gateway-api-migration
- https://github.com/kubernetes-sigs/ingress2gateway
