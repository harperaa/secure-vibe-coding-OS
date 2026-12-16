# PostgreSQL

As of: 2026-12-08
Bucket: key-exchange

The server passes its own group list to OpenSSL, so upgrading OpenSSL alone changes nothing. Every version stays classical until `ssl_groups` lists `X25519MLKEM768`, and `ssl_groups` exists only from PostgreSQL 18. The client hop is separate: libpq sets no groups, so it offers the hybrid once it links OpenSSL 3.5 or later.

## Detect

- `psql --version`, `postgres --version`, `postgresql.conf`, `pg_hba.conf`, `postgres://` and `postgresql://` URLs, `sslmode=`.
- Drivers: `psycopg`, `psycopg2-binary`, `asyncpg`, npm `pg` and `postgres`, `github.com/jackc/pgx`, `github.com/lib/pq`, `org.postgresql`, `tokio-postgres`, `sqlx`, `Npgsql`. Managed: `aws_db_instance`, `aws_rds_cluster`, `aws_db_parameter_group`, `*.rds.amazonaws.com`, `pooler.supabase.com`, `*.neon.tech`.

## Check

First find where each local server listens. A server only on `127.0.0.1`, `::1` or a Unix socket is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address. For the rest, use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep postgres          # macOS and Linux. On Linux without lsof: ss -ltnp | grep postgres
psql -h <host> -U <user> -d <db> -XAt -c 'SHOW server_version' -c 'SHOW ssl_groups'   # 17 and older: ssl_groups is unrecognized
openssl s_client -connect <host>:5432 -starttls postgres -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
aws rds describe-db-parameters --db-parameter-group-name <group> --query "Parameters[?ParameterName=='ssl_groups'].ParameterValue"
pip show psycopg-binary psycopg2-binary 2>/dev/null | grep -E '^(Name|Version)'   # client wheels that bundle OpenSSL
```

- `pq`: `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: `<NULL>`, no group line, a reset, version 17 or older, `ssl_groups` without an ML-KEM group, or `sslmode=disable`. The default `X25519:prime256v1` is classical.
- `unknown`: host unreachable, or the local `openssl` is below 3.5.

Clients: libpq (`psql`, psycopg, psycopg2, Ruby `pg`, PHP) follows its OpenSSL. `psycopg-binary` 3.2.8+ and `psycopg2-binary` 2.9.11+ bundle OpenSSL 3.5. pgjdbc follows [java.md](java.md), node-postgres and postgres.js [nodejs.md](nodejs.md), asyncpg [python.md](python.md), pgx and lib/pq [go.md](go.md), Npgsql [dotnet.md](dotnet.md). sqlx needs `tls-rustls-aws-lc-rs`, because `tls-rustls` selects the classical `ring`.

| Managed | Status, 8 December 2026 |
| --- | --- |
| RDS, Aurora PostgreSQL | 18 or later with `ssl_groups` edited. Default `prime256v1:X25519`. Dynamic, no reboot. Owner `you` |
| RDS Proxy | No hybrid groups. Clients fall back to classical. Owner `vendor` |
| Cloud SQL, Azure | Cloud SQL Auth Proxy v2.15.2+ offers the hybrid. Neither vendor documents the server side. `unknown` |
| Supabase | Measured 8 December 2026: `db.<ref>.supabase.co` 5432 and 6543, and `*.pooler.supabase.com` 5432 and 6543, all classical. "Under evaluation". Owner `vendor`, see [supabase.md](supabase.md) |
| Render | Measured 8 December 2026: `<region>-postgres.render.com:5432` negotiated the hybrid. No Render statement, see [render.md](render.md) |
| Neon, PlanetScale | A probe saw the hybrid on 7 December 2026. No vendor statement. Neon's open-source proxy builds rustls on `ring`. Rerun the check |

## Fix

1. `remote` PostgreSQL 18 or later on OpenSSL 3.5. Set `ssl_groups = 'X25519MLKEM768:X25519:prime256v1'` in `postgresql.conf`, then run `SELECT pg_reload_conf();`. Rollback: restore the old line and reload. On 17 or older, upgrade the major version first.
2. `remote` RDS (`modify-db-cluster-parameter-group` for Aurora):
   ```bash
   aws rds modify-db-parameter-group --db-parameter-group-name <group> \
     --parameters "ParameterName='ssl_groups',ParameterValue='X25519MLKEM768:X25519:prime256v1',ApplyMethod=immediate"
   ```
   Rollback: set it back to `prime256v1:X25519`. To refuse classical clients, also set `ssl_min_protocol_version` to `TLSv1.3`. Bypass RDS Proxy for sensitive paths.
3. `local` Raise drivers per the client list. Show the diff.
4. `local` Replace `sslmode=disable` and `prefer` with `require` or `verify-full`. `prefer` is the libpq and pgjdbc default and falls back to plain text.

## Verify

Rerun the `openssl s_client` check after the reload. No PostgreSQL view shows the group, so verify clients with the `kex=` check in their language cookbook.

## Quiet failures

- On OpenSSL below 3.5 the hybrid name fails. At startup the server stops. On reload it logs `SSL configuration was not reloaded` and keeps the old groups.
- Poolers are their own hop. PgBouncer with the default `client_tls_ecdhcurve = auto` follows OpenSSL's defaults `[inferred]`. A named curve pins one classical group.
- Replication uses libpq too. Check `primary_conninfo` hosts. RHEL 9 crypto-policies keep OpenSSL 3.5 classical, see [os-defaults.md](os-defaults.md).

## Sources

- https://www.postgresql.org/docs/18/runtime-config-connection.html
- https://github.com/postgres/postgres/blob/master/src/backend/libpq/be-secure-openssl.c
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html
- https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraPostgreSQL.Security.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html
- https://github.com/GoogleCloudPlatform/cloud-sql-proxy#post-quantum-cryptography-pqc
- https://supabase.com/blog/post-quantum-cryptography-and-your-supabase-project
- https://github.com/neondatabase/neon/blob/main/proxy/src/tls/server_config.rs
- https://github.com/psycopg/psycopg/blob/master/.github/workflows/packages-bin.yml
- https://github.com/psycopg/psycopg2/blob/master/.github/workflows/packages.yml
- https://github.com/launchbadge/sqlx/blob/main/Cargo.toml
- https://github.com/pgbouncer/pgbouncer/blob/master/doc/config.md
