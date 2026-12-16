# NATS

As of: 2026-12-08
Bucket: key-exchange

nats-server is a Go program with its own curve list, so the server version decides. From 2.12.0 that list puts `X25519MLKEM768` first. Through 2.11 it names only classical curves, whatever Go built it. A `curve_preferences` setting replaces the default list.

## Detect

- `nats-server --version`, `nats --version`, `nats-server.conf`, `nats.conf`.
- `nats://` and `tls://` URLs, `tls {` blocks, `curve_preferences`, `handshake_first`.
- Clients: `github.com/nats-io/nats.go`, npm `nats` and `@nats-io/transport-node`, `nats-py`, `io.nats:jnats`, `NATS.Client`, `async-nats`.
- Managed: `connect.ngs.global`, Synadia Cloud credentials files (`*.creds`, report the path only).

## Check

First find where each local server listens. A server only on `127.0.0.1` or `::1` is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address.

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep nats-server                 # macOS and Linux. ss -ltnp on Linux without lsof
nats-server --version                                          # 2.12.0+ = hybrid by default
curl -s http://<host>:8222/varz | grep -E '"(version|go|tls_required)"'   # monitoring port, when enabled
grep -nE 'curve_preferences|handshake_first|tls *\{' <path>/nats-server.conf
openssl s_client -connect <host>:<port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # TLS-first ports only
```

- NATS sends a plain-text `INFO` line before TLS starts. `openssl s_client` works only on ports with `handshake_first`, on WebSocket ports, and on the `https_port` monitoring listener `[inferred]`. Elsewhere, the version and config decide.
- `pq`: nats-server 2.12.0 or later with no `curve_preferences`, or a list with `X25519MLKEM768`. Or the wire check prints `X25519MLKEM768`.
- `classical`: 2.11 or older, `curve_preferences` without an ML-KEM name, `GODEBUG=tlsmlkem=0`, or no `tls` block on a port that leaves the host.
- `unknown`: no access to the version or config, and no TLS-first port.

Clients: nats.go follows [go.md](go.md), nats.js follows [nodejs.md](nodejs.md), nats-py follows [python.md](python.md), jnats follows [java.md](java.md), async-nats follows [rust.md](rust.md). Synadia Cloud has no statement found and is `unknown`.

## Fix

1. `remote` Upgrade nats-server to 2.12.0 or later, one server at a time. Rollback: the previous binary or image.
2. `local` Remove `curve_preferences`, or list the hybrid first:
   ```
   tls {
     curve_preferences: ["X25519MLKEM768", "X25519", "CurveP256"]
   }
   ```
3. `remote` Add a `tls` block to client, cluster, gateway and leafnode listeners that leave the host. Rollback: remove the block and reload.
4. `local` Raise client runtimes per their cookbooks.

## Verify

Rerun `nats-server --version` and the config check on every server. Where a port is TLS-first, rerun the `openssl s_client` check.

## Quiet failures

- Cluster, gateway, leafnode, WebSocket and MQTT listeners each have their own `tls` block and their own `curve_preferences`.
- A client that sets its own Go `CurvePreferences` stays classical against a post-quantum server.

## Sources

- https://github.com/nats-io/nats-server/blob/v2.12.0/server/ciphersuites.go
- https://github.com/nats-io/nats-server/blob/v2.11.0/server/ciphersuites.go
- https://github.com/nats-io/nats-server/releases/tag/v2.12.0
- https://github.com/nats-io/nats-server/blob/main/server/opts.go
- https://tip.golang.org/src/crypto/tls/defaults.go
