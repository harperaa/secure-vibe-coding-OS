# Traefik

As of: 2026-12-08
Bucket: key-exchange

Traefik terminates TLS with Go's `crypto/tls` and keeps Go's default groups, so with no TLS option it offers `X25519MLKEM768`. Two things decide: the `go` line Traefik was released with, and any `curvePreferences` in a TLS option. Releases before v3.4.2 and v2.11.26 have a `go` line below 1.24, which bakes in `tlsmlkem=0` and stays classical even on a newer toolchain.

## Detect

- `traefik version`, `traefik.yml`, `traefik.yaml`, `traefik.toml`, `FROM traefik:` or `image: traefik`.
- `curvePreferences`, `tls.options`, Kubernetes `kind: TLSOption`, `traefik.io/v1alpha1`, `traefik.http.routers` labels.

## Check

```bash
traefik version                                                       # v3.4.2+ or v2.11.26+ = hybrid by default
go version -m "$(command -v traefik)" 2>/dev/null | grep -i tlsmlkem   # tlsmlkem=0 = classical
grep -rnE 'curvePreferences|minVersion' --include='*.yml' --include='*.yaml' --include='*.toml' .
kubectl get tlsoptions.traefik.io -A -o yaml 2>/dev/null | grep -nE 'name:|curvePreferences|X25519|MLKEM'
openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

- `pq`: the endpoint check prints `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: Traefik below v3.4.2 or v2.11.26, `tlsmlkem=0`, a `curvePreferences` list without an ML-KEM group, `<NULL>`, no group line, or a reset.
- `unknown`: host unreachable, or the local `openssl` is below 3.5, see [openssl.md](openssl.md#check).
- Each TLS option is separate. A router that names a pinned option stays classical while `default` passes. Check one host per option.

| Version | What changes |
| --- | --- |
| v3.4.2, v2.11.26 | First releases with `go 1.24` in `go.mod`. The hybrid is on by default |
| v3.5.0 | `curvePreferences` accepts `X25519MLKEM768` |
| v3.7.21, v3.8.1, v2.11.65 | Also accept `SecP256r1MLKEM768`, `SecP384r1MLKEM1024` and `MLKEM1024`, and log a warning when `curvePreferences` has no post-quantum group |

## Fix

1. `remote` Upgrade to v3.8.1, or v2.11.65 on the v2 line. Rollback: the previous binary or image tag.
2. `local` Remove `curvePreferences` from TLS options to keep Go's defaults. Or list the hybrid:
   ```yaml
   tls:
     options:
       default:
         curvePreferences:
           - X25519MLKEM768
           - X25519
           - CurveP256
   ```
3. `local` Remove `GODEBUG=tlsmlkem=0` from the deployment, Dockerfile or Helm values.
4. `local` To refuse classical clients, set `minVersion: VersionTLS13` and list only hybrids. Traefik's docs show this for `default`.

## Verify

```bash
openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

## Quiet failures

- Go ignores the order of `curvePreferences`. Only which groups are listed matters.
- The upstream hop. `serversTransport` to an `https://` backend is a separate TLS connection that uses Go's defaults `[inferred]`. Check the backend with its own cookbook.
- A load balancer in front of Traefik terminates TLS itself. Check it with its own cookbook.
- An old Helm chart or image tag pins a Traefik version below v3.4.2.

## Sources

- https://github.com/traefik/traefik/blob/master/docs/content/security/tls-algorithms.md
- https://github.com/traefik/traefik/blob/master/pkg/tls/certificate.go
- https://github.com/traefik/traefik/blob/master/pkg/tls/tlsmanager.go
- https://github.com/traefik/traefik/blob/v3.4.2/go.mod
- https://github.com/traefik/traefik/blob/v3.4.1/go.mod
- https://github.com/traefik/traefik/blob/v2.11.26/go.mod
- https://github.com/traefik/traefik/releases/tag/v3.8.1
- https://tip.golang.org/src/crypto/tls/defaults.go
- https://go.dev/doc/godebug
