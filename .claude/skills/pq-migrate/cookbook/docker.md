# Docker: Engine, CLI, Desktop, BuildKit, Docker Hub

As of: 2026-12-08
Bucket: key-exchange

Docker's programs use Go's `crypto/tls` with no group list, so each one follows its `go` line. The daemon from 28.5.0 and BuildKit from v0.25.0 offer the hybrid. The Docker CLI through 29.10.1 is built in GOPATH mode, which applies old GODEBUG defaults with `tlsmlkem=0`, so it is classical. Docker Hub's registry, sign-in and layer CDN hosts negotiated the hybrid on 8 December 2026.

## Detect

- `docker`, `dockerd`, `docker buildx`, `docker compose`, Docker Desktop, `/etc/docker/daemon.json`, `DOCKER_HOST=tcp://`, port 2376, `docker-bake.hcl`, `moby/buildkit` builder images.

## Check

```bash
docker version --format 'client {{.Client.Version}} server {{.Server.Version}}'   # server 28.5.0+ passes. Client 29.10.1 and older is classical
strings "$(command -v docker)" | grep -c 'tlsmlkem=0'                 # 0 passes. Or: go version -m "$(command -v docker)" | grep tlsmlkem
docker buildx version; docker compose version                        # buildx v0.29.0+, Compose v2.39.3+ pass
docker buildx inspect | grep -iE 'driver|buildkit'                   # the BuildKit inside a docker-container builder: v0.25.0+
systemctl show docker -p Environment 2>/dev/null | grep -oE 'GODEBUG=[^ ]*'
```

- `pq`: a passing release, no `tlsmlkem=0`, and both endpoint probes in [openssl.md](openssl.md#check) pass against each registry you use and any remote daemon on port 2376.
- `classical`: the CLI through 29.10.1, dockerd 28.4.0 or older, BuildKit before v0.25.0, buildx before v0.29.0, Compose before v2.39.3, or `tlsmlkem=0` in the environment.
- What the CLI touches itself: `docker login` to Docker Hub, a remote daemon over `tcp://`, `docker manifest` and `docker trust`. Image pulls and pushes run in the daemon or BuildKit.

| Component | First release with `go 1.24` or a fix |
| --- | --- |
| dockerd | 28.5.0 (2 October 2025). 28.4.0 and older say `go 1.23` or lower |
| Docker CLI | Not released. The fix adds `//go:debug default=go1.26`. It merged on 7 December 2026 for 29.11.0 and on 8 December for 29.10.2 |
| BuildKit, buildx, Compose | BuildKit v0.25.0 and buildx v0.29.0 (both 30 September 2025), Compose v2.39.3 |
| Docker Desktop | Bundles the Engine and CLI above. 4.101.0 ships Engine v29.10.1 |

| Docker Hub host, 8 December 2026 | Result |
| --- | --- |
| `registry-1.docker.io`, `auth.docker.io`, `index.docker.io`, `login.docker.com`, `hub.docker.com`, `dhi.io`, `production.cloudfront.docker.com` (layer CDN on Docker's allowlist), `desktop.docker.com`, `download.docker.com` | `pq` |
| `production.cloudflare.docker.com` (older layer CDN) | `classical`, TLS 1.2 only. Owner Docker |

Docker's 4 December 2026 post said `docker.io` pulls did not use the hybrid yet and would move first. The probes above were taken after it. Rerun them.

## Fix

1. `local` Until CLI 29.10.2 ships, run CLI commands that leave the machine with `GODEBUG=tlsmlkem=1` set, for example `GODEBUG=tlsmlkem=1 docker login` `[inferred]`. Then upgrade Docker Desktop or the `docker-ce-cli` package to 29.10.2 or later.
2. `remote` Upgrade Docker Engine to 28.5.0 or later, current 29.x preferred. Rollback: reinstall the previous `docker-ce` version and restart.
3. `remote` Remove `GODEBUG=tlsmlkem=0` from the docker unit or drop-in, then `sudo systemctl daemon-reload && sudo systemctl restart docker`. Restarting stops running containers: show the command and get confirmation first. Rollback: restore the line.
4. `remote` docker-container builders: `docker buildx create --name pq --driver docker-container --driver-opt image=moby/buildkit:v0.35.1 --use`. Rollback: `docker buildx use <old-builder>`.
5. `local` Remote daemons: prefer an `ssh://` Docker context. Then OpenSSH decides, see [openssh.md](openssh.md).

## Verify

Rerun the `strings` count on the upgraded CLI, `docker version`, and both endpoint probes against each registry and the remote daemon.

## Quiet failures

- On Docker Desktop the daemon and BuildKit run inside the VM. A proxy set in Desktop that inspects TLS terminates the connection itself. On Linux with the containerd image store, check [containerd.md](containerd.md) too.
- Containers carry their own TLS library. Check images with [openssl.md](openssl.md#check). Docker Hardened Images FIPS variants use the OpenSSL 3.1.2 FIPS provider, which has no hybrid.
- Signing keys for Docker Official Images and Hardened Images are classical. Docker plans a move with no algorithm or date. Content Trust: see [sigstore-cosign.md](sigstore-cosign.md).

## Sources

- https://www.docker.com/blog/docker-and-the-move-to-post-quantum-cryptography/
- https://github.com/docker/cli/pull/7577
- https://github.com/docker/cli/pull/7581
- https://github.com/docker/cli/blob/v29.10.1/scripts/build/binary
- https://github.com/moby/moby/blob/v28.5.0/vendor.mod
- https://github.com/moby/buildkit/blob/v0.25.0/go.mod
- https://github.com/docker/buildx/blob/v0.29.0/go.mod
- https://github.com/docker/compose/blob/v2.39.3/go.mod
- https://github.com/golang/go/blob/release-branch.go1.26/src/cmd/go/internal/modload/init.go
- https://docs.docker.com/desktop/setup/allow-list/
- https://docs.docker.com/desktop/release-notes/
