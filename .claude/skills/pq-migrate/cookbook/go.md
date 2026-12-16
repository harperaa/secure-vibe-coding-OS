# Go

As of: 2026-12-07
Bucket: key-exchange

`crypto/tls` offers `X25519MLKEM768` by default from Go 1.24, for clients and servers. Go 1.26 adds `SecP256r1MLKEM768` and `SecP384r1MLKEM1024`. Go binaries are statically linked, so two things decide: the toolchain that built the binary, and the `go` line of its main module. A `go` line below 1.24 bakes in `tlsmlkem=0` even on a new toolchain.

## Detect

- `go version`, a `go.mod`, or a Go binary on a server.

## Check

```bash
go version
grep -nE '^(go|toolchain) ' go.mod
go version -m <binary> | head -1                         # toolchain that built a deployed binary
go version -m <binary> | grep -i tlsmlkem                # prints tlsmlkem=0 when the module's go line is below 1.24
grep -rnE 'CurvePreferences|tlsmlkem|tlssecpmlkem' --include='*.go' --include='*.env' --include='Dockerfile*' . | cut -d: -f1,2
grep -nE 'golang.org/x/crypto ' go.mod                   # SSH needs v0.38.0+
```

- `classical`: built with Go below 1.24, or a `go` line below 1.24 in `go.mod`, or `CurvePreferences` set without `tls.X25519MLKEM768`, or `GODEBUG=tlsmlkem=0`.
- `pq`: Go 1.24 or later in both places and none of the above.
- Third-party binaries are the common miss. A `go 1.23` line in `go.mod` keeps `tlsmlkem=0` even when built with Go 1.24 or later. Check a binary with `go version -m <binary> | grep -o "tlsmlkem=[01]"`. Known classical builds: kubectl 1.32 ([kubernetes.md](kubernetes.md)), containerd 2.0.x and before 1.7.30 and 2.1.6 ([containerd.md](containerd.md)), the Docker CLI through 29.10.1, dockerd before 28.5.0, BuildKit before v0.25.0, buildx before v0.29.0 and Compose before v2.39.3 ([docker.md](docker.md)), etcd before 3.5.23 and 3.6.5 ([etcd.md](etcd.md)), cert-manager before v1.18.4 ([cert-manager.md](cert-manager.md)), Istio 1.25 and older ([istio.md](istio.md)), Envoy Gateway v1.3 and older ([envoy-gateway.md](envoy-gateway.md)), the linkerd CLI of stable 2.18 ([linkerd.md](linkerd.md)), Cilium before v1.16.10 and v1.17.4 ([cilium.md](cilium.md)), and Traefik before v3.4.2 and v2.11.26 ([traefik.md](traefik.md)).

## Fix

1. `local` Raise the `go` and `toolchain` lines in `go.mod` and the builder image in the Dockerfile. Show the diff.
2. `local` Delete `CurvePreferences`, or put `tls.X25519MLKEM768` first in the list.
3. `local` Remove `tlsmlkem=0` and `tlssecpmlkem=0` from `GODEBUG`.
4. `local` For SSH clients or servers written in Go, raise `golang.org/x/crypto` to v0.38.0 or later.
5. Primitives: `crypto/mlkem` is in the standard library. ML-DSA is in the standard library from Go 1.27.

## Verify

Server: the endpoint check in [openssl.md](openssl.md#check). Client:

```go
resp, _ := http.Get("https://www.cloudflare.com/cdn-cgi/trace") // body must contain kex=X25519MLKEM768
```

## Quiet failures

- A copied `tls.Config` with `CurvePreferences: []tls.CurveID{tls.X25519, tls.CurveP256}`.
- A CI builder image older than the `go.mod` version.
- Vendored forks of `crypto/tls`.

## Sources

- https://github.com/kubernetes/kubernetes/blob/release-1.32/go.mod
- https://github.com/containerd/containerd/blob/v2.0.14/go.mod
- https://github.com/docker/cli/pull/7577
- https://tip.golang.org/src/crypto/tls/defaults.go
- https://go.dev/doc/godebug
- https://words.filippo.io/2025-state/
