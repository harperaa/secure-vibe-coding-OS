# containerd

As of: 2026-12-08
Bucket: key-exchange

containerd pulls images over TLS with Go's `crypto/tls` and sets no groups, so it offers `X25519MLKEM768` once its `go.mod` says `go 1.24` or later. Every 2.0.x release, 2.1.0 to 2.1.5, and 1.7.29 and older say `go 1.23` or lower. That bakes in `tlsmlkem=0`, so they stay classical whatever toolchain built them. containerd has no setting for groups yet, so the release and the registry decide.

## Detect

- `containerd --version`, `ctr version`, `/etc/containerd/config.toml`, `/etc/containerd/certs.d/*/hosts.toml`, `config_path` in the CRI registry section.
- Kubernetes nodes report `containerd://<version>` as their container runtime. Each node pool is separate.

## Check

```bash
containerd --version                                                  # 1.7.30+, 2.1.6+, 2.2.0+ = hybrid by default. Any 2.0.x = classical
go version -m "$(command -v containerd)" 2>/dev/null | grep -oE 'tlsmlkem=[01]'   # tlsmlkem=0 = classical
strings "$(command -v containerd)" | grep -c 'tlsmlkem=0'               # no Go on the node: 0 passes
systemctl show containerd -p Environment 2>/dev/null | grep -oE 'GODEBUG=[^ ]*'
kubectl get nodes -o custom-columns=NODE:.metadata.name,RUNTIME:.status.nodeInfo.containerRuntimeVersion
grep -rnE 'server|\[host\.' /etc/containerd/certs.d 2>/dev/null       # registries and mirrors the node pulls from
```

Then run both endpoint probes in [openssl.md](openssl.md#check) against each registry and mirror in that list.

- `pq`: a passing release, no `tlsmlkem=0` in build info or environment, and the registry passes both probes.
- `classical`: a release in the table below marked classical, `tlsmlkem=0`, or a registry that refuses the hybrid. The registry's owner owns that part.
- `unknown`: no shell on a managed node and no runtime column. Ask the provider for the node image's containerd version.

| Line | `go` line in `go.mod` | Status |
| --- | --- | --- |
| 1.7 | `go 1.24.0` from 1.7.30 (18 December 2025). End of life 30 September 2026 | 1.7.30+ hybrid |
| 2.0 LTS | `go 1.23.0` in every release through 2.0.14 (13 October 2026). Supported to March 2027 | classical |
| 2.1 | `go 1.24.2` from 2.1.6 (18 December 2025). End of life | 2.1.6+ hybrid |
| 2.2 | `go 1.24.3` from 2.2.0 (6 November 2025). End of life 6 November 2026 | hybrid |
| 2.3 LTS, 2.4 | `go 1.26.x` | hybrid |

Registries: Docker Hub in [docker.md](docker.md), quay.io in [quay.md](quay.md), Harbor in [harbor.md](harbor.md), ghcr.io in [github.md](github.md), ECR in [aws.md](aws.md), Artifact Registry in [gcp.md](gcp.md), ACR in [azure.md](azure.md), registry.gitlab.com in [gitlab.md](gitlab.md), registry.k8s.io in [kubernetes.md](kubernetes.md). Measured 8 December 2026: `mcr.microsoft.com` and its `*.data.mcr.microsoft.com` blob hosts refused the hybrid. Owner Microsoft.

## Fix

1. `remote` Upgrade containerd to 2.3.x LTS or 2.4.x on each node. Drain the node, upgrade the package, run `sudo systemctl restart containerd`, then uncordon. Rollback: reinstall the previous package and restart. Managed node pools: move to a node image with a passing containerd, see [kubernetes.md](kubernetes.md).
2. `remote` Remove `GODEBUG=tlsmlkem=0` from the containerd unit or drop-in, then `sudo systemctl daemon-reload && sudo systemctl restart containerd`. Rollback: restore the line and restart.
3. `remote` A registry that refuses the hybrid: mirror the images into one that passes and list it as a `[host."https://<mirror>"]` in `hosts.toml` `[inferred]`. Rollback: delete the mirror entry.
4. No group pin exists. Pull request #14707 adds `tls_groups` to `hosts.toml`. It was open on 8 December 2026.

## Verify

Rerun the `go version -m` or `strings` line on the upgraded binary, and both endpoint probes against each registry and mirror.

## Quiet failures

- A distro package built outside Go module mode gets old GODEBUG defaults, including `tlsmlkem=0`, whatever its version `[inferred]`. Read the build info, not the version number.
- `ctr`, `nerdctl` and `crictl` are separate binaries. `ctr` and `nerdctl` can fetch in their own process. Check each one with `go version -m` `[inferred]`.
- The registry often redirects layers to a storage or CDN host. Probe that host too.
- kubelet talks to containerd over a Unix socket. That hop is not on the wire.

## Sources

- https://github.com/containerd/containerd/blob/v2.0.14/go.mod
- https://github.com/containerd/containerd/blob/v2.1.6/go.mod
- https://github.com/containerd/containerd/blob/v2.2.0/go.mod
- https://github.com/containerd/containerd/blob/v1.7.30/go.mod
- https://github.com/containerd/containerd/blob/main/RELEASES.md
- https://github.com/containerd/containerd/blob/main/docs/hosts.md
- https://github.com/containerd/containerd/pull/14707
- https://github.com/containerd/containerd/issues/13663
- https://go.dev/doc/godebug
- https://github.com/golang/go/blob/release-branch.go1.26/src/internal/godebugs/table.go
