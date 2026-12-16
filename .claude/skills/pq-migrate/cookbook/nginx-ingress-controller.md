# F5 NGINX Ingress Controller

As of: 2026-12-08
Bucket: key-exchange

F5's controller from `nginx/kubernetes-ingress` is a separate project from the archived community ingress-nginx. Its nginx keeps OpenSSL's default groups because the controller sets no `ssl_ecdh_curve`, so the OpenSSL in the image decides. The default Debian image has OpenSSL 3.5 from v5.3.0 and the Alpine image from v5.1.1, and both are hybrid by default from there.

## Detect

- Image `nginx/nginx-ingress` (OSS) or `nginx-plus-ingress` (Plus, from F5's private registry), Helm chart `nginx-ingress`.
- `nginx.org/` annotations, `k8s.nginx.org/v1` resources (`VirtualServer`, `TransportServer`, `Policy`).
- `ingressClassName: nginx` is the default class for both this controller and ingress-nginx. The image tells them apart.

## Check

```bash
kubectl get pods -A -l app.kubernetes.io/name=nginx-ingress -o jsonpath='{range .items[*]}{.metadata.namespace}{" "}{.spec.containers[0].image}{"\n"}{end}'
kubectl exec -n <ns> <controller-pod> -- nginx -V 2>&1 | grep -i openssl          # 3.5+ passes. Reads the binary only
kubectl get cm,virtualservers,transportservers,ingresses -A -o yaml 2>/dev/null | grep -nE 'ssl_ecdh_curve|ssl-protocols'
```

Then run both endpoint probes in [openssl.md](openssl.md#check) against each host from outside the cluster.

- `pq`: both probes print `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: an image from the table below that ships OpenSSL 3.0 or 3.3, or an `ssl_ecdh_curve` in a snippet without an ML-KEM group. Owner `you`.
- `unknown`: no cluster access and the host is unreachable, or the local `openssl` is below 3.5.

| Image, read 8 December 2026 | OpenSSL |
| --- | --- |
| `nginx/nginx-ingress:5.2.x` and earlier (Debian 12) | 3.0.x. Classical |
| `nginx/nginx-ingress:5.3.0` and later (Debian 13) | 3.5.x. Hybrid by default |
| `-alpine` 5.1.0 and earlier | 3.3.x. Classical |
| `-alpine` 5.1.1 and later | 3.5.x. Hybrid by default |
| 5.8.1, Debian and Alpine | 3.5.9 per F5. Hybrid by default |
| UBI, NGINX Plus and FIPS images | Not read. The probe decides |

## Fix

1. `remote` Upgrade to v5.8.1 or another release in the table that passes. Rollback: `helm rollback <release> <revision>` or the previous image tag.
2. `local` There is no ConfigMap key for groups. To set them, add one line to `http-snippets`. It applies to every HTTPS host. Show the diff:
   ```yaml
   controller:
     config:
       entries:
         http-snippets: |
           ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1;
   ```
3. `local` Remove a classical `ssl_ecdh_curve` from `http-snippets`, `server-snippets`, `nginx.org/server-snippets` and VirtualServer `server-snippets`.

## Verify

Rerun both endpoint probes against every host. To log the group per request, add `$ssl_curve` to the `log-format` key.

## Quiet failures

- `nginx.org/server-snippets` and VirtualServer snippets need `-enable-snippets`. A pin there can override the ConfigMap for one host.
- TLS passthrough in a `TransportServer` leaves the handshake to the backend. Check the backend.
- A cloud load balancer that terminates TLS in front decides instead. See [aws.md](aws.md), [gcp.md](gcp.md), [azure.md](azure.md).
- TLS 1.2 clients always get a classical exchange.

## Sources

- https://blog.nginx.org/blog/post-quantum-tls-in-nginx-ingress-controller
- https://github.com/nginx/kubernetes-ingress/releases/tag/v5.3.0
- https://github.com/nginx/kubernetes-ingress/releases/tag/v5.8.1
- https://github.com/nginx/kubernetes-ingress/blob/v5.8.1/build/Dockerfile
- https://github.com/nginx/kubernetes-ingress/blob/main/internal/configs/version1/nginx.tmpl
- https://github.com/nginx/kubernetes-ingress/blob/main/internal/configs/configmaps.go
- https://github.com/nginx/kubernetes-ingress/blob/main/cmd/nginx-ingress/flags.go
- https://github.com/nginx/kubernetes-ingress/blob/main/charts/nginx-ingress/values.yaml
