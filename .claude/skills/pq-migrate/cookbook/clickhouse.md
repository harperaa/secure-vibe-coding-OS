# ClickHouse and ClickHouse Cloud

As of: 2026-12-13
Bucket: key-exchange

The ClickHouse server ships its own OpenSSL inside the binary, so the server version decides. Builds with OpenSSL 3.5 prefer `X25519MLKEM768` on every TLS port: 25.11 and later, and 25.8 LTS from 25.8.23. Earlier builds, 25.9 and 25.10 included, are `classical`, and the fix is a server upgrade you own. ClickHouse Cloud's API and two vendor demo services negotiated the hybrid on 13 December 2026, and your own Cloud service is `unknown` until you probe it.

## Detect

- Programs: `clickhouse`, `clickhouse-server`, `clickhouse-client`, `clickhouse-keeper`. Files: `config.xml`, `config.d/*.xml` and `keeper_config.xml` under `/etc/clickhouse-server` or `/etc/clickhouse-keeper`. Images: `clickhouse/clickhouse-server`, `clickhouse/clickhouse-keeper`.
- Clients: PyPI `clickhouse-connect`, `clickhouse-driver`, npm `@clickhouse/client`, `@clickhouse/client-web`, Go `github.com/ClickHouse/clickhouse-go/v2` and `ch-go`, Maven `com.clickhouse:clickhouse-jdbc` and `client-v2`, Rust `clickhouse`.
- Hosts and settings: `*.clickhouse.cloud`, `jdbc:clickhouse:`, `tcp_port_secure`, `https_port`, `interserver_https_port`, `<openSSL>`.
- Env var names: `CLICKHOUSE_HOST`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `OPENSSL_CONF`. Report names only.

## Check

First find where the server listens. The default config binds `127.0.0.1` and `::1` and leaves the TLS ports commented out. That is `loopback only`, not a finding. For the rest, use the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later, on every TLS port.

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep -i clickhouse     # TLS: 8443 HTTPS, 9440 native, 9010 interserver, 9281 Keeper. Plain: 8123, 9000, 9009, 9181
clickhouse-server --version; clickhouse-client --version
clickhouse-client --host <host> --secure -q "SELECT version(), value FROM system.build_options WHERE name = 'OPENSSL_VERSION'"   # 3.5 or later prefers the hybrid
grep -rnE 'disableProtocols|ecdhCurve|tcp_port_secure|https_port|interserver_https_port' /etc/clickhouse-server/ 2>/dev/null | cut -d: -f1,2
systemctl show clickhouse-server -p Environment | grep -o 'OPENSSL_CONF=[^ ]*'      # a file named here can replace the group list
for p in 8443 9440; do openssl s_client -connect <host>:$p -servername <host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert|error|failed|reset'; done
for p in 8443 9440; do openssl s_client -connect <host>:$p -servername <host> -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'; done
```

- `pq`: both probes print `Negotiated TLS1.3 group: X25519MLKEM768` on each TLS port.
- `classical`, owner `you`: a self-managed server whose `OPENSSL_VERSION` is below 3.5, `disableProtocols` naming `tlsv1_3`, an `OPENSSL_CONF` file whose `Groups` line has no ML-KEM group, or a plain port bound to a non-loopback address.
- `unknown`: host unreachable, a timeout, or a local `openssl` below 3.5.

| Host | Status, 13 December 2026 |
| --- | --- |
| `api.clickhouse.cloud`, `console.clickhouse.cloud`, `auth.clickhouse.cloud`, `clickhouse.cloud` | `pq`. |
| `sql-clickhouse.clickhouse.com` on 443, 8443 and 9440 (vendor demo service) | `pq` on every port. A classical-first offer was moved to the hybrid. |
| `play.clickhouse.com` on 443 and 9440 (vendor demo service) | `pq`. Port 8443 timed out, so it is `unknown`. |
| `packages.clickhouse.com`, `builds.clickhouse.com`, `clickhouse.com` | `pq`. |
| Your Cloud service: `<id>.<region>.<cloud>.clickhouse.cloud` on 8443 and 9440 | `unknown` until both probes run on your host. ClickHouse's statement covers TLS that the server ends itself, not Cloud endpoints. |

| Self-managed server | Key exchange |
| --- | --- |
| 25.11 and later, 25.8.23 and later on 25.8 LTS | OpenSSL 3.5. Prefers the hybrid, and asks a classical-first client to retry with it. |
| 25.5 to 25.10, 25.8 before 25.8.23 | OpenSSL below 3.5. `classical`. |
| 25.4 and earlier | One classical curve. `prime256v1` unless `<ecdhCurve>` names another. |

Clients: `clickhouse-client` 25.11 or later offers the hybrid first. `clickhouse-connect` and `clickhouse-driver` follow [python.md](python.md), `clickhouse-go` and `ch-go` [go.md](go.md), `clickhouse-jdbc` and `client-v2` [java.md](java.md), `@clickhouse/client` [nodejs.md](nodejs.md), `@clickhouse/client-web` [browsers.md](browsers.md). The Rust `clickhouse` crate follows [rust.md](rust.md): `rustls-tls` selects aws-lc-rs, and `native-tls` follows the system library.

## Fix

1. `remote` Upgrade each server and Keeper node to 25.8.23 or later on the LTS line, or to 25.11 or later, one replica at a time. Rollback: reinstall the previous package version.
2. `local` Move `clickhouse/clickhouse-server` and `clickhouse/clickhouse-keeper` image tags in compose files, Helm values or operator manifests to one of those versions. Show the diff.
3. `local` Remove `tlsv1_3` from `<disableProtocols>`, and delete `<ecdhCurve>`. Show the diff.
4. `remote` Move clients and replicas off the plain ports: set `https_port`, `tcp_port_secure`, `interserver_https_port` and the Keeper secure port, then close 8123, 9000, 9009 and 9181 to other hosts. Rollback: restore the old config.
5. `remote` To refuse classical clients, write an OpenSSL config file with `Groups = X25519MLKEM768` and `MinProtocol = TLSv1.3`, set `Environment=OPENSSL_CONF=<file>` with `sudo systemctl edit clickhouse-server`, then restart. Do this only after every client and peer offers the hybrid. Rollback: remove the drop-in and restart.
6. `local` Raise each client's runtime per the client list. Show the diff.
7. A Cloud service that refuses the hybrid-only probe: record as `classical`, owner `vendor`, with the refused probe as evidence.

## Verify

Rerun both probes on every TLS port after the restart. With step 5 in place, `openssl s_client -connect <host>:9440 -groups X25519 </dev/null` must fail.

## Quiet failures

- The system OpenSSL does not matter. Upgrading the distro package changes nothing for ClickHouse.
- `<ecdhCurve>` is parsed but ignored from 25.5 on, and the issue is still open. If a later release honors it again, a leftover line pins one classical curve.
- `OPENSSL_CONF` covers the whole process, outgoing connections included: replication, `s3` and `url` functions, dictionary sources. One peer without the hybrid then fails with `handshake failure`.
- A load balancer or proxy in front ends TLS itself. Probe it, then check the hop behind it.
- Replication on 9009 and Keeper on 9181 are plain text unless the secure ports are set.
- Encrypted disks default to `AES_128_CTR`. See [symmetric.md](symmetric.md).
- The SSH interface negotiates `mlkem768x25519-sha256` from 26.7, 25.8.31 and 26.3.20. See [openssh.md](openssh.md).

## Sources

- https://clickhouse.com/docs/resources/support-center/knowledge-base/general-faqs/post-quantum-cryptography
- https://github.com/ClickHouse/ClickHouse/issues/136771
- https://github.com/ClickHouse/ClickHouse/blob/master/programs/server/config.xml
- https://clickhouse.com/docs/guides/sre/network-ports
- https://clickhouse.com/docs/operations/server-configuration-parameters/settings
- https://github.com/ClickHouse/clickhouse-connect/issues/1426
- https://github.com/ClickHouse/clickhouse-rs/blob/main/Cargo.toml
- https://github.com/ClickHouse/clickhouse-java/blob/main/client-v2/pom.xml
- https://github.com/ClickHouse/clickhouse-go/blob/main/go.mod
