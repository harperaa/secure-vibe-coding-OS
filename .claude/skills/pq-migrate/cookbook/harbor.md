# Harbor

As of: 2026-12-08
Bucket: key-exchange

Harbor's own nginx (`goharbor/nginx-photon`) terminates client TLS with no `ssl_ecdh_curve`, so its OpenSSL's defaults decide. The v2.16.0 and v2.15.5 images carry OpenSSL 3.5.9, which offers `X25519MLKEM768` first. Harbor's Go services pin `P256, X25519` for internal TLS in every release through v2.16.0, so the hops between Harbor components are classical when internal TLS is on.

## Detect

- `harbor.yml`, `goharbor/` images, `internal_tls:`, `strong_ssl_ciphers`, the `harbor/harbor` Helm chart with `expose.type`, `internalTLS.enabled`.

## Check

```bash
docker exec nginx nginx -V 2>&1 | grep -iE 'OpenSSL'                       # Compose install. 3.5+ is needed
kubectl -n <ns> exec deploy/<release>-nginx -- nginx -V 2>&1 | grep -i openssl   # Helm install
docker exec nginx sh -c 'grep -rn ssl_ecdh_curve /etc/nginx'                # no line = OpenSSL defaults
grep -nA3 'internal_tls' harbor.yml
helm get values <release> -n <ns> | grep -nE 'expose|type:|internalTLS' -A2
```

Run both endpoint probes in [openssl.md](openssl.md#check) against the Harbor host.

- `pq`: both probes print `X25519MLKEM768`.
- `classical`: nginx linked below OpenSSL 3.5, a pinned `ssl_ecdh_curve` without an ML-KEM group, or probe 1 prints `<NULL>`.
- Helm with `expose.type: ingress`: the ingress controller terminates TLS, so check it with its own cookbook, for example [ingress-nginx.md](ingress-nginx.md) or [traefik.md](traefik.md).
- Internal TLS on: `classical` for core, jobservice and registryctl, whatever the version. Owner Harbor.

| Part | Status, 8 December 2026 |
| --- | --- |
| Client TLS in `nginx-photon` v2.16.0, v2.15.5 | OpenSSL 3.5.9, no group pin. Hybrid by default `[inferred]`. Probe to confirm |
| Go services, `src/go.mod` | `go 1.24.6` from v2.14.0, `go 1.27.3` in v2.16.0. Go defaults apply except where pinned |
| `NewServerTLSConfig` (internal TLS servers) | Pins `CurveP256, X25519`. Issue #23709 open |
| Robot and registry tokens | RS256 only. Bucket `auth-cert`. Issue #23709 open |

## Fix

1. `remote` Upgrade to v2.15.5 or v2.16.0 along Harbor's upgrade path. Back up the database first. Rollback: restore that backup on the old version.
2. `local` To pin the order, add a file the template includes in the HTTPS server block, `harbor.https.pq.conf`, holding `ssl_ecdh_curve X25519MLKEM768:X25519;` `[inferred]`. Show the diff. Rollback: delete the file and restart nginx.
3. `remote` Internal TLS: no setting removes the pin. Keep the components on one host or private network, or wrap them in hybrid mesh mTLS, see [istio.md](istio.md) or [linkerd.md](linkerd.md) `[inferred]`.
4. `key` Token signing stays RSA. Nothing to rotate until Harbor adds other algorithms.

## Verify

Rerun both endpoint probes against the Harbor host after nginx restarts.

## Quiet failures

- `prepare` regenerates the nginx config. A hand edit to `nginx.conf` is lost on the next run. Use the include file.
- `demo.goharbor.io` answered with TLS 1.2 only on 8 December 2026. It is not a guide to your install.
- Replication and proxy-cache pulls to upstream registries are separate client hops. Check each upstream registry's cookbook.

## Sources

- https://github.com/goharbor/harbor/blob/v2.16.0/src/common/http/tls.go
- https://github.com/goharbor/harbor/blob/v2.16.0/make/photon/prepare/templates/nginx/nginx.https.conf.jinja
- https://github.com/goharbor/harbor/blob/v2.16.0/make/photon/nginx/Dockerfile.base
- https://github.com/goharbor/harbor/blob/v2.14.0/src/go.mod
- https://github.com/goharbor/harbor/blob/v2.16.0/src/go.mod
- https://github.com/goharbor/harbor/issues/23709
- https://github.com/goharbor/harbor/releases/tag/v2.16.0
- https://hub.docker.com/r/goharbor/nginx-photon/tags
