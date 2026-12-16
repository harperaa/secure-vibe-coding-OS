# Caddy

As of: 2026-12-08
Bucket: key-exchange

Caddy is a Go program that sets its own curve list, so the Caddy version decides. From v2.10.0 (18 April 2025) the default list is `x25519mlkem768`, `x25519` and `secp256r1`. Before that it was `x25519` and `secp256r1`, whatever Go built it. A `curves` line replaces the default list.

## Detect

- `caddy version`, a `Caddyfile`, a Caddy JSON config, `FROM caddy:` or `image: caddy`, `xcaddy` builds.

## Check

```bash
caddy version                                                   # v2.10.0+ = hybrid by default
caddy build-info | grep -E '^go|DefaultGODEBUG'                 # tlsmlkem=0 here removes the hybrid
grep -rnE '^[[:space:]]*(curves|tls_curves)[[:space:]]' --include='Caddyfile*' .   # a pin replaces the default
grep -rnE '"curves"' --include='*.json' .
openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

- `pq`: the endpoint check prints `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: Caddy below v2.10.0, a `curves` list without `x25519mlkem768`, `tlsmlkem=0` in `DefaultGODEBUG` or the `GODEBUG` environment, `<NULL>`, no group line, or a reset.
- `unknown`: host unreachable, or the local `openssl` is below 3.5, see [openssl.md](openssl.md#check).
- HTTP/3 is a separate handshake. Run the QUIC variant in [openssl.md](openssl.md#check) too.

## Fix

1. `remote` Upgrade to Caddy v2.10.0 or later. The current release is v2.11.9. For images, move `caddy:2.x` tags and digests to a current one. Rollback: the previous binary or tag.
2. `local` Remove `curves` from `tls` blocks, or put the hybrid first:
   ```
   tls {
     curves x25519mlkem768 x25519 secp256r1
   }
   ```
3. `local` Remove `GODEBUG=tlsmlkem=0` from service files, Dockerfiles and compose files.
4. `local` Custom `xcaddy` builds: rebuild with a current Go and Caddy v2.10.0 or later.

## Verify

```bash
openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

## Quiet failures

- An old image digest. `caddy:2` pinned to a digest from before v2.10.0 stays classical.
- The upstream hop. `reverse_proxy https://...` is a separate TLS connection. With no `tls_curves` it uses Go's defaults, which include the hybrid on Go 1.24 or later `[inferred]`. A `tls_curves` list replaces them.
- A load balancer or CDN in front of Caddy terminates TLS itself. Check it with its own cookbook.

## Sources

- https://github.com/caddyserver/caddy/releases/tag/v2.10.0
- https://github.com/caddyserver/caddy/releases/tag/v2.11.9
- https://github.com/caddyserver/caddy/blob/master/modules/caddytls/values.go
- https://github.com/caddyserver/caddy/blob/v2.9.1/modules/caddytls/values.go
- https://github.com/caddyserver/caddy/blob/master/modules/caddyhttp/reverseproxy/httptransport.go
- https://tip.golang.org/src/crypto/tls/defaults.go
- https://go.dev/doc/godebug
