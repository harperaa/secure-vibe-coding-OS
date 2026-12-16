# Snowflake

As of: 2026-12-13
Bucket: key-exchange

Every Snowflake-owned host probed on 13 December 2026 negotiated `X25519MLKEM768`, and your account host is `unknown` until you probe it. Snowflake's driver source says the account endpoint follows the client's order, and the newest drivers (Python 5.3.0, JDBC 5.0.0, ODBC 4.5.0) send a classical key share first. They stay `classical` until you set `tls_prefer_post_quantum`, so the owner is `you`. No Snowflake statement on post-quantum for the service itself was found.

## Detect

- Programs: `snow` (Snowflake CLI), `snowsql`. Files: `connections.toml`, `config.toml`, `rsa_key.p8`, `rsa_key.pub`.
- Drivers: PyPI `snowflake-connector-python`, `snowflake-sqlalchemy`, `snowflake-snowpark-python`, `dbt-snowflake`, Maven `net.snowflake:snowflake-jdbc`, npm `snowflake-sdk`, Go `github.com/snowflakedb/gosnowflake`, NuGet `Snowflake.Data`, the ODBC driver, Terraform `snowflake_*`.
- Hosts: `*.snowflakecomputing.com`, `*.privatelink.snowflakecomputing.com`, `app.snowflake.com`, `jdbc:snowflake://`.
- Env var names: `SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER`, `SNOWFLAKE_PASSWORD`, `SNOWSQL_ACCOUNT`, `SNOWSQL_PWD`, `PRIVATE_KEY_PASSPHRASE`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later, plus a third probe that lists X25519 first. Run all three on your own account host:

```bash
grep -rnoE '[A-Za-z0-9_.-]+\.snowflakecomputing\.com|snowflake-connector-python|snowflake-jdbc|snowflake-sdk|gosnowflake|tls_prefer_post_quantum' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
pip show snowflake-connector-python 2>/dev/null | grep -E '^(Name|Version)'     # 5.x runs on the Rust core. 4.x uses Python's OpenSSL
H=<account-host>                                                               # <org>-<account>.snowflakecomputing.com, or the PrivateLink name
openssl s_client -connect $H:443 -servername $H -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert|error|failed|reset'
openssl s_client -connect $H:443 -servername $H -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
openssl s_client -connect $H:443 -servername $H -tls1_3 -groups X25519:X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'   # what a classical-first driver gets
```

- `pq`: the first two probes print `X25519MLKEM768`, and your driver lists the hybrid first.
- `classical`, owner `you`: the first two pass, the third prints `X25519`, and your driver sends X25519 first.
- `classical`, owner `vendor`: the hybrid-only probe is refused with an alert. `unknown`: a timeout, a reset, or no account host to test.

| Host | Status, 13 December 2026 |
| --- | --- |
| `app.snowflake.com`, `identity.snowflake.com` | `pq`. A classical-first offer is moved to the hybrid. |
| `apps-api.c1.us-west-2.aws.app.snowflake.com` (a regional Snowsight host), `signup.snowflake.com` | `pq` on both probes. They follow the client's order: X25519 first got X25519. |
| `client-telemetry.snowflakecomputing.com`, `sfc-repo.snowflakecomputing.com`, `sfc-repo.azure.snowflakecomputing.com` | `pq`. A classical-first offer is moved to the hybrid. |
| Your account host: `<org>-<account>`, `<locator>.<region>.<cloud>`, PrivateLink | `unknown` until the three probes run on your host. TLS 1.3 has been rolling out by region since July 2024. A TLS 1.2 answer is `classical`. |
| Internal stage files (PUT and GET) | Drivers talk straight to cloud storage. S3 and Cloud Storage were `pq`. Azure Blob Storage is `classical`, owner `vendor`. See [aws.md](aws.md), [gcp.md](gcp.md), [azure.md](azure.md). |
| OCSP and CRL fetches on port 80 | Plain HTTP that carries signed public data. No key exchange to record. |
| Key-pair authentication | RSA 2048 or larger, and ECDSA P-256, P-384 or P-521 on the Python driver and on Universal Core drivers from November 2026. No post-quantum key type. `classical`, bucket `auth-cert`. |

| Driver | What decides the key share |
| --- | --- |
| Python 5.3.0+, JDBC 5.0.0+, ODBC 4.5.0 | The Rust Universal Core (rustls on aws-lc-rs). X25519 first by default. `tls_prefer_post_quantum` lists the hybrid first. The JDK and Python's OpenSSL no longer decide. |
| Python 5.0 to 5.2, ODBC 4.0 to 4.4 | The same core before the change. Hybrid first `[inferred]`. |
| Python 4.x, JDBC 4.x and older | The runtime. See [python.md](python.md) and [java.md](java.md). |
| ODBC 3.x | Its bundled OpenSSL. 3.19.0 (23 July 2026) moved to OpenSSL 3.5.7, which can offer the hybrid `[inferred]`. Earlier 3.x bundle 3.0 and are `classical`. |
| Go, Node.js 3.x, .NET | The runtime. See [go.md](go.md), [nodejs.md](nodejs.md), [dotnet.md](dotnet.md). |
| Snowflake CLI, SnowSQL, dbt, BI tools | Each carries its own driver copy. `unknown` until you read that copy's version. |

## Fix

1. `local` Python connector 5.3.0 or later: add `tls_prefer_post_quantum=True` to `snowflake.connector.connect(...)`. Show the diff.
2. `local` JDBC 5.0.0 or later: add `tls_prefer_post_quantum=true` to the connection properties. `jdk.tls.namedGroups` has no effect on 5.x.
3. ODBC 4.5.0 has the same parameter in its source, but the ODBC docs do not list it. Record the hop as `unknown` and ask Snowflake support for the DSN spelling.
4. `local` Older drivers: raise the runtime under them (OpenSSL 3.5 for Python 4.x, JDK 25.0.5 or 27 for JDBC 4.x) or move ODBC 3.x to 3.19.0 or later. Show the diff.
5. An account host that refuses the hybrid-only probe: record as `classical`, owner `vendor`, with the refused probe as evidence.
6. Azure stages: record as `classical`, owner `vendor`. Internal stages of type `SNOWFLAKE_FULL` encrypt each file in the driver before upload. The file key arrives over the account hop, so fix that hop first. For an external stage, encrypt before upload with [age.md](age.md).
7. `key` Key-pair keys have no post-quantum option. Record them as `classical`, owner `vendor`. A forged login needs a quantum computer at login time, so this ranks below the key exchange.

## Verify

Rerun the three probes. No driver prints the negotiated group. The second probe matches a driver with `tls_prefer_post_quantum` set, and the third matches the default.

## Quiet failures

- Upgrading can lose the hybrid. Python 5.2 to 5.3, and JDBC 4.x on JDK 27 to JDBC 5.0, both move from hybrid first to X25519 first.
- `app.snowflake.com` passing says nothing about your account host. It runs on a different front end.
- The parameter covers login, queries and stage transfers. CRL downloads and platform detection still prefer a classical group.
- PrivateLink keeps traffic off the internet, but the TLS handshake is the same. Run the probes from inside that network.
- A TLS-inspecting proxy re-originates TLS. Its stack decides the outer hop.

## Sources

- https://docs.snowflake.com/en/developer-guide/python-connector/python-connector-connect
- https://docs.snowflake.com/en/release-notes/clients-drivers/python-connector-2026
- https://docs.snowflake.com/en/developer-guide/jdbc/jdbc-parameters
- https://github.com/snowflakedb/drivers/blob/main/jdbc/behavior_differences/connection/tls-classical-key-share-first.yaml
- https://github.com/snowflakedb/drivers/blob/main/sf_core/src/tls/crypto_module.rs
- https://github.com/snowflakedb/drivers/blob/main/sf_params_spec/src/lib.rs
- https://docs.snowflake.com/en/release-notes/clients-drivers/odbc-2026
- https://docs.snowflake.com/en/release-notes/bcr-bundles/un-bundled/bcr-1727
- https://docs.snowflake.com/en/user-guide/key-pair-auth
- https://docs.snowflake.com/en/sql-reference/sql/create-stage
- https://docs.snowflake.com/en/sql-reference/functions/system_allowlist
- https://docs.snowflake.com/en/developer-guide/drivers
