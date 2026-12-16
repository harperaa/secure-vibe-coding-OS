# MySQL, MariaDB

As of: 2026-12-08
Bucket: key-exchange

The two servers differ. MySQL through 9.7, the current LTS, hard-codes P-256, P-384 and P-521 on the server side, so it stays classical on any OpenSSL. MySQL 26.7 and later on OpenSSL 3.5 offer the hybrid by default. MariaDB sets no groups, so the OpenSSL it links decides.

## Detect

- `mysql --version`, `mysqld --version`, `mariadb --version`, `mariadbd --version`, `my.cnf`, `mariadb.cnf`.
- `mysql://`, `mariadb://`, `tls_kex`, `require_secure_transport`, `ssl-mode`.
- Drivers: `com.mysql:mysql-connector-j`, `org.mariadb.jdbc`, npm `mysql2`, PyPI `mysqlclient`, `PyMySQL`, `aiomysql`, `github.com/go-sql-driver/mysql`, `MySqlConnector`.
- Managed: `engine = "mysql"`, `"aurora-mysql"` or `"mariadb"` in Terraform, `*.rds.amazonaws.com`, `*.psdb.cloud`.

## Check

First find where each local server listens. A server only on `127.0.0.1`, `::1` or a Unix socket is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address. For the rest, use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep -E 'mysqld|mariadbd'   # macOS and Linux. On Linux without lsof: ss -ltnp
mysql -h <host> -u <user> -p -e "SELECT VERSION(); SHOW GLOBAL STATUS LIKE 'Tls_library_version'; SHOW GLOBAL VARIABLES LIKE 'tls_kex';"
mariadb -h <host> -u <user> -p -e "SELECT VERSION(); SHOW GLOBAL VARIABLES LIKE 'version_ssl_library';"
openssl s_client -connect <host>:3306 -starttls mysql -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

- `pq`: `Negotiated TLS1.3 group: X25519MLKEM768`. On 26.7 or later, `SHOW SESSION STATUS LIKE 'Tls_key_exchange_algorithm'` also names the group.
- `classical`: `<NULL>`, no group line, a reset, MySQL 9.7 or older, a library below OpenSSL 3.5, or a `tls_kex` list without an ML-KEM group.
- `unknown`: host unreachable, or the local `openssl` is below 3.5.

| Server | Post-quantum when |
| --- | --- |
| MySQL 8.0, 8.4, 9.x | Never. The server pins P-256, P-384, P-521 |
| MySQL 26.7+ | Linked OpenSSL 3.5+. The default list includes hybrids. `tls_kex` and `force_pqc` control it |
| MariaDB | Linked OpenSSL 3.5+. Images `mariadb:13.x` (Ubuntu 26.04) and `-ubi` 12.3+ (UBI 10) pass `[inferred]`. 12.3, 11.8, 11.4 on Ubuntu 24.04 do not |
| RDS for MySQL, Aurora MySQL | RDS 8.4.11+, Aurora 8.4.8+, built on AWS-LC. Upgrading is enough. Owner `you` |
| RDS for MariaDB | 12.3.3+. Owner `you` |
| RDS Proxy | No hybrid groups. Owner `vendor` |
| Cloud SQL, Azure Database for MySQL | No statement found. `unknown` |
| PlanetScale | A probe saw the hybrid on 7 December 2026. No vendor statement. Rerun the check |

Clients: libmysqlclient, MariaDB Connector/C and `mysqlclient` set no groups through 9.7 and follow their OpenSSL. Connector/J follows the JDK ([java.md](java.md)), `mysql2` follows Node ([nodejs.md](nodejs.md)), `PyMySQL` follows Python ([python.md](python.md)), and the Go driver follows [go.md](go.md).

## Fix

1. `remote` MySQL: upgrade to 26.7 or later on OpenSSL 3.5. 9.7 LTS has no option. Take a backup first. Rollback is a restore, because in-place downgrades are not supported.
2. `remote` MariaDB: move to a build or image on OpenSSL 3.5 and restart. Rollback: the previous image tag.
3. `remote` RDS: `aws rds modify-db-instance --db-instance-identifier <id> --engine-version 8.4.11 --apply-immediately`. Rollback is a snapshot restore, because RDS does not downgrade.
4. `remote` To refuse classical clients on 26.7 or later: `SET PERSIST force_pqc = ON;`. Rollback: `SET PERSIST force_pqc = OFF;`.
5. `local` Drivers: raise the runtime per the client list. Replace `ssl-mode=DISABLED` and `PREFERRED` with `VERIFY_IDENTITY`.

## Verify

Rerun the `openssl s_client` check. On 26.7 or later, also read `Tls_key_exchange_algorithm` from a real client session.

## Quiet failures

- `openssl version` on the host is not the library the server loaded. Read `Tls_library_version` or `version_ssl_library`.
- `tls_kex` also has `admin_`, `replication_`, `group_replication_` and `mysqlx_` variants. Each channel is its own hop.
- MariaDB Windows packages and Linux binary tarballs link a bundled wolfSSL, not OpenSSL. Only DEB and RPM packages use the system OpenSSL. Trust the wire check there.
- RHEL 9 crypto-policies keep OpenSSL 3.5 classical, see [os-defaults.md](os-defaults.md).

## Sources

- https://dev.mysql.com/doc/refman/26.7/en/post-quantum-crytpography-ssl.html
- https://dev.mysql.com/doc/relnotes/mysql/26.7/en/news-26-7-0.html
- https://dev.mysql.com/doc/refman/9.7/en/encrypted-connections.html
- https://github.com/mysql/mysql-server/blob/9.7/include/dh_ecdh_config.h
- https://github.com/MariaDB/server/blob/main/vio/viosslfactories.c
- https://github.com/MariaDB/mariadb-docker/blob/master/versions.json
- https://mariadb.com/docs/server/security/encryption/tls-and-cryptography-libraries-used-by-mariadb
- https://packages.ubuntu.com/resolute/openssl
- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/MySQL.Concepts.SSLSupport.html
- https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html
