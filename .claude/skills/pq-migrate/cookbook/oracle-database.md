# Oracle Database: TCPS listener, sqlnet.ora, thick and thin drivers

As of: 2026-12-13
Bucket: key-exchange

Oracle Database 19c from Release Update 19.32, and Oracle AI Database 26ai, support hybrid ML-KEM key exchange on TLS 1.3. On 19c it is opt-in: the default legacy cryptographic provider has no TLS 1.3, so every 19c database is `classical` until the next-generation provider is switched on. With that provider active, an unset `TLS_KEY_EXCHANGE_GROUPS` already prefers `hybrid`. Client, listener and server must all support it, and on a self-hosted database you own all three. Connections that use Native Network Encryption in place of TCPS are `classical`.

## Detect

- `sqlplus`, `lsnrctl`, `tnsping` or `orapki` on `PATH`. `ORACLE_HOME` and `TNS_ADMIN` set. Report names only.
- `sqlnet.ora`, `listener.ora`, `tnsnames.ora`, by default in `$ORACLE_HOME/network/admin`. Wallet files `cwallet.sso` and `ewallet.p12`, by location only.
- Connect strings: `(PROTOCOL=tcps)`, `(PROTOCOL=tcp)`, `jdbc:oracle:thin:@`, `jdbc:oracle:oci:@`. Report hosts only.
- Drivers: PyPI `oracledb` and `cx_Oracle`, npm `oracledb`, Maven `com.oracle.database.jdbc`, NuGet `Oracle.ManagedDataAccess`, Go `godror` and `go-ora`.

## Check

This is self-hosted software, so there is no vendor host to probe for your database. Run the check against your own listener, with OpenSSL 3.5 or later, see [openssl.md](openssl.md#check). A TCPS endpoint starts TLS on connect, so no `-starttls` is needed. Read the port from `lsnrctl status`. Oracle's examples use 1522, and 2484 is also common.

```bash
sqlplus -V                                             # the Version line. 19.32 is the first 19c release with the next-generation provider
python $ORACLE_HOME/bin/crypto_provider.py status      # 19.33 and later. On 19.32: set_crypto_provider.py status
grep -inE 'TLS_KEY_EXCHANGE_GROUPS|TLS_VERSION|SSL_VERSION|TLS_DISABLE_VERSION|SQLNET\.ENCRYPTION' "${TNS_ADMIN:-$ORACLE_HOME/network/admin}"/*.ora
lsnrctl status | grep -iE 'PROTOCOL=tcps?'             # which endpoints are TCPS, and on which port
openssl s_client -connect <host>:<tcps-port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert|error|failed|reset'
openssl s_client -connect <host>:<tcps-port> -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
orapki wallet display -wallet <wallet_dir> -complete -details   # certificate algorithm and key length. Prints no private key
```

- `pq`: both probes print `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: the legacy provider is active, a 19c home is below 19.32, `TLS_KEY_EXCHANGE_GROUPS` lists neither `hybrid` nor `ml-kem`, `TLS_VERSION` stops at 1.2, the hybrid-only probe is refused, or the endpoint is `PROTOCOL=tcp`.
- `unknown`: listener unreachable, a reset or no group line, or the local `openssl` is below 3.5.

`hybrid` covers `X25519MLKEM768`, `SecP256r1MLKEM768` and `SecP384r1MLKEM1024`. `ml-kem` covers pure `MLKEM512`, `MLKEM768` and `MLKEM1024`. `ec` is the classical curves. The order you write is the order of preference.

| Client | Post-quantum when |
| --- | --- |
| OCI C client, JDBC OCI (thick), ODP.NET unmanaged | Oracle's own libraries. They read `TLS_KEY_EXCHANGE_GROUPS` from the client `sqlnet.ora` or the connect string |
| JDBC thin | The JDK has post-quantum TLS, see [java.md](java.md) |
| python-oracledb thin | Linux: the OpenSSL is 3.5 or later, see [python.md](python.md). Windows and macOS: the OS crypto stack decides |
| node-oracledb thin | The Node runtime decides, see [nodejs.md](nodejs.md) |
| ODP.NET Core | Linux yes. Windows no, TLS works without post-quantum, see [dotnet.md](dotnet.md) |
| ODP.NET managed, Windows | No |
| python-oracledb and node-oracledb in thick mode, `godror` | Follow the OCI client `[inferred]`. `go-ora` is pure Go, see [go.md](go.md) `[inferred]` |

Autonomous AI Database: no Oracle page on post-quantum for it was found. Its docs say clients connect with "standard TLS 1.3". Measured on 13 December 2026, `adb.us-ashburn-1.oraclecloud.com`, `adb.us-phoenix-1.oraclecloud.com` and `adb.eu-frankfurt-1.oraclecloud.com` negotiated `X25519MLKEM768` on both probes, on ports 1521 and 1522. Other regions and private endpoints are `unknown` until checked. For the rest of Oracle Cloud see [oracle-cloud.md](oracle-cloud.md).

## Fix

1. `remote` 19c: apply Release Update 19.32 or later to each Oracle home. 19.33 and later ship the utility as `crypto_provider`. Rollback: roll the Release Update back with OPatch `[inferred]`.
2. `remote` 19c: switch the provider, on every node and in both homes on RAC, then restart the instance and the listener. The switch is all-or-nothing for the instance. First remove TLS 1.0 and 1.1, SHA-1 and MD5 certificates and 3DES wallets.
   ```bash
   python $ORACLE_HOME/bin/crypto_provider.py next-generation   # 19.32: set_crypto_provider.py next-generation
   ```
   Rollback: the same command with `legacy`, restore the legacy FIPS settings, then restart both.
3. `remote` Key exchange. Unset means `hybrid, ec, weak, ml-kem` in that order, which is already hybrid first. To make it explicit and drop the weak curves, add `TLS_KEY_EXCHANGE_GROUPS=(hybrid,ec)` to the server `sqlnet.ora` and to `listener.ora`, then restart the listener and the instance. Rollback: remove the line and restart. Once every client negotiates the hybrid, `TLS_VERSION=(1.3)` with `TLS_KEY_EXCHANGE_GROUPS=(hybrid)` refuses classical clients. Oracle's own example `(hybrid,ml-kem)` does that too.
4. `remote` 26ai: the hybrid is the default when both ends are 26ai. Remove any `TLS_KEY_EXCHANGE_GROUPS` or `TLS_VERSION` line that excludes it. Release Update 23.26.1 lists post-quantum support as a new feature, so be on it or later.
5. `remote` Move `PROTOCOL=tcp` endpoints to TCPS with a server wallet. Keep the TCP endpoint until every connect descriptor has moved. Rollback: point the descriptors back.
6. `local` Raise each client per the table. A 19c thick client needs its own home on 19.32 or later with the provider switched `[inferred]`. Show the diff.
7. `key` Certificates are bucket `auth-cert`. `orapki` with JDK 24 or later makes self-signed ML-DSA certificates, for TLS 1.3 only. Oracle limits that to testing and internal use until public CAs issue them. Record RSA and ECC wallet certificates as `classical`.

## Verify

Rerun both probes against every listener address. In a session, `select sys_context('userenv','network_protocol'), sys_context('userenv','tls_version') from dual` shows `tcps` and the TLS version. Oracle documents no view for the negotiated group, so the probe is the proof for the server. Verify thin drivers with the client check in their language cookbook.

## Quiet failures

- Patching 19c to 19.32 changes nothing. The legacy provider stays the default until the switch.
- `TLS_VERSION=1.3` with the legacy provider active makes connections fail.
- When one side lacks the hybrid, the connection falls back to ECDHE with no error. A thick client on an old Instant Client does this `[inferred]`.
- `TLS_KEY_EXCHANGE_GROUPS=ec,ml-kem` on both sides negotiates ECDHE, because order is preference.
- Native Network Encryption (`SQLNET.ENCRYPTION_SERVER`) negotiates keys with Diffie-Hellman. The docs offer ML-KEM for TLS only. It reads as "encrypted" in an audit and is `classical`.
- Database links, Oracle Connection Manager, connection pools and gateways are separate client hops. Check each.
- ML-DSA certificates made under the next-generation provider fail after a switch back to legacy.
- The provider's FIPS 140-3 validation is pending and does not cover the post-quantum algorithms.

## Sources

- https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/config-post-quantum-crypto.html
- https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/switching-crypto-providers.html
- https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/configuring-tls-1.3.html
- https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/post-quantum-cryptography-reference.html
- https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/tls-and-oracle-database.html
- https://docs.oracle.com/en/database/oracle/oracle-database/19/netrf/parameters-for-the-sqlnet.ora.html
- https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/diffie-hellman-based-key-negotiation.html
- https://docs.oracle.com/en/database/oracle/oracle-database/26/dbseg/configuring-transport-layer-security-encryption.html
- https://docs.oracle.com/en/database/oracle/oracle-database/26/netrf/parameters-for-the-sqlnet.ora.html
- https://docs.oracle.com/en/database/oracle/oracle-database/26/nfcoa/ru23_26_1.html
- https://docs.oracle.com/en/cloud/paas/autonomous-database/serverless/adbsb/connect-introduction.html
