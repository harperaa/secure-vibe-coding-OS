# Redis, Valkey

As of: 2026-12-08
Bucket: key-exchange

Redis and Valkey set no groups of their own, so the OpenSSL they link decides. On OpenSSL 3.5 or later a TLS port offers the hybrid by default. Two things make it classical: no TLS at all (`redis://`, a plain `port`), or a build on an older OpenSSL.

## Detect

- `redis-server --version`, `redis-cli --version`, `valkey-server --version`, `valkey-cli --version`, `redis.conf`, `valkey.conf`.
- `redis://`, `rediss://`, `tls-port`, `tls-groups`, `tls-replication`, `tls-cluster`.
- Clients: `redis` (PyPI), npm `redis` and `ioredis`, `github.com/redis/go-redis`, `valkey-glide`, `redis.clients:jedis`, `io.lettuce`, `StackExchange.Redis`.
- Managed: `aws_elasticache_*`, `*.cache.amazonaws.com`, `*.upstash.io`, `*.redis-cloud.com`.

## Check

First find where each local server listens. A server only on `127.0.0.1`, `::1` or a Unix socket is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address. For the rest, use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep -E 'redis|valkey'   # macOS and Linux. On Linux without lsof: ss -ltnp
grep -nE '^(port|tls-port|tls-groups|tls-protocols|tls-replication|tls-cluster) ' redis.conf valkey.conf 2>/dev/null
ldd "$(command -v redis-server)" 2>/dev/null | grep -E 'libssl|libcrypto'   # Linux: the library it loads
openssl s_client -connect <host>:<tls-port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

- `pq`: `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: `<NULL>`, no group line, a reset, no `tls-port`, a `redis://` URL to another host, or a `tls-groups` list without an ML-KEM group.
- `unknown`: host unreachable, or the local `openssl` is below 3.5.

| Server | Post-quantum when |
| --- | --- |
| Redis | Linked OpenSSL 3.5+. Official images 8.4 and later run Debian 13 and pass `[inferred]`. 8.2 and older run Debian 12 (OpenSSL 3.0) |
| Redis 8.12+ | Same, plus `tls-groups` and `redis-cli --tls-groups` to set the list |
| Valkey | Linked OpenSSL 3.5+. Official images for 7.2 to 9.2 run Debian 13 `[inferred]`. `tls-groups` is merged but in no release yet |
| ElastiCache | AWS lists post-quantum for the control plane API only. Data plane `unknown` |
| Render Key Value | Measured 8 December 2026: `<region>-keyvalue.render.com:6379` and `<region>-redis.render.com:6379` negotiated the hybrid. No Render statement |
| Upstash, Redis Cloud, Memorystore, Azure | No statement found. `unknown` |

Clients follow their runtime: redis-py ([python.md](python.md)), node-redis and ioredis ([nodejs.md](nodejs.md)), go-redis ([go.md](go.md)), Jedis and Lettuce ([java.md](java.md)). `redis-cli` follows the OpenSSL it links.

## Fix

1. `remote` Turn TLS on where traffic leaves the host: `tls-port 6379`, `port 0`, `tls-replication yes`, `tls-cluster yes`. Rollback: restore `port` and remove `tls-port`.
2. `remote` Move to a build or image on OpenSSL 3.5 and restart. Rollback: the previous image tag.
3. `remote` Redis 8.12+: remove a classical `tls-groups` pin, or set `CONFIG SET tls-groups "X25519MLKEM768:X25519:prime256v1"`. Rollback: `CONFIG SET tls-groups ""`.
4. `local` Connection strings: `redis://` to another host becomes `rediss://`.
5. `local` Raise client runtimes per their cookbooks.

## Verify

Rerun the `openssl s_client` check against every TLS port, including replicas and cluster bus ports.

## Quiet failures

- The plain `port` stays open next to `tls-port` unless it is set to `0`.
- Sentinel, replication and the cluster bus are separate hops with their own switches.
- A TLS proxy such as stunnel or an Envoy sidecar is its own hop.
- A running server keeps the OpenSSL it loaded at start. Restart after an upgrade.

## Sources

- https://redis.io/docs/latest/operate/oss_and_stack/management/security/encryption/
- https://redis.io/docs/latest/develop/whats-new/8-12/
- https://github.com/redis/redis/blob/8.0/src/tls.c
- https://github.com/redis/docker-library-redis/blob/release/8.4/debian/Dockerfile
- https://github.com/valkey-io/valkey/blob/unstable/src/tls.c
- https://github.com/valkey-io/valkey/issues/4501
- https://github.com/valkey-io/valkey-container/blob/mainline/9.0/debian/Dockerfile
- https://packages.debian.org/trixie/openssl
- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
- https://render.com/docs/key-value
