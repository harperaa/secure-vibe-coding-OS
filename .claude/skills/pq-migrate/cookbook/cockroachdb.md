# CockroachDB: SQL and node TLS, DB Console, CockroachDB Cloud

As of: 2026-12-13
Bucket: key-exchange

CockroachDB v26.2 and later offer `X25519MLKEM768` by default on TLS 1.3, for SQL clients, the DB Console and node-to-node traffic. It is Preview in v26.2 and generally available in v26.4. Releases before v26.2 are `classical`. There is no setting to edit, so the cluster version decides the server side, and you own it on self-hosted clusters. The client's TLS library decides the other half. Node and client certificates stay RSA or ECDSA.

## Detect

- `cockroach` on `PATH`, the `cockroachdb/cockroach` image, a certs directory with `ca.crt`, `node.crt` and `client.<user>.crt`.
- Connection URLs with port `26257` or a `*.cockroachlabs.cloud` host. Report hosts only, a URL can hold a password.
- Drivers: the PostgreSQL drivers in [postgresql.md](postgresql.md), plus `sqlalchemy-cockroachdb`, `django-cockroachdb` and `github.com/cockroachdb/cockroach-go`.
- Cloud: Terraform provider `cockroachdb/cockroach` with `cockroach_cluster`, and the Cloud API at `cockroachlabs.cloud/api/v1`.
- Env var names: `COCKROACH_URL`, `COCKROACH_CERTS_DIR`, `COCKROACH_API_KEY`. Report names only.

## Check

First find where each local node listens. A node only on `127.0.0.1` or `::1` is `loopback only`, not a finding. The SQL port speaks the PostgreSQL wire protocol, so the check is the STARTTLS variant in [openssl.md](openssl.md#check), with OpenSSL 3.5 or later.

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep cockroach        # macOS and Linux. On Linux without lsof: ss -ltnp | grep cockroach
cockroach version --build-tag                       # this binary. v26.2.0 or later offers the hybrid
cockroach node status --certs-dir=<certs-dir> --host=<host>   # the build column shows the version of every node
openssl s_client -starttls postgres -connect <host>:26257 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert|error|failed|reset'
openssl s_client -starttls postgres -connect <host>:26257 -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
openssl s_client -connect <host>:8080 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # DB Console, direct TLS
openssl x509 -in <certs-dir>/node.crt -noout -text | grep -E 'Public Key Algorithm|Public-Key|Not After'   # the certificate only, never a .key file
```

- `pq`: both SQL probes print `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: a build below v26.2 on any node, a refused hybrid-only probe, `sslmode=disable`, or a cluster started with `--insecure`.
- `unknown`: host unreachable, a reset or no group line, or the local `openssl` is below 3.5.

Hosts, 13 December 2026, both probes:

| Host | Status |
| --- | --- |
| `cockroachlabs.cloud` (Cloud Console and Cloud API), `auth.cockroachlabs.cloud` (login) | `pq` |
| `free-tier.gcp-us-central1.cockroachlabs.cloud:26257`, `free-tier14.aws-us-east-1.cockroachlabs.cloud:26257` (shared SQL gateways, `-starttls postgres`) | `pq` |
| `binaries.cockroachdb.com`, `docs.cockroachlabs.com`, `www.cockroachlabs.com` | `pq` |
| Your Cloud cluster's SQL host and DB Console | `unknown` until the wire check runs on your host. Cockroach Labs says the hybrid is on by default in Basic, Standard and Advanced |
| Self-hosted v26.4 | `X25519MLKEM768`, `SecP256r1MLKEM768`, `SecP384r1MLKEM1024` offered. Generally available |
| Self-hosted v26.2 | `X25519MLKEM768` offered. Preview |
| Self-hosted before v26.2 | `classical`. Owner `you` |

Clients: the TLS library the client loads decides, not the driver. A client without ML-KEM falls back to classical with no error. pgx and lib/pq follow [go.md](go.md), pgjdbc [java.md](java.md), node-postgres [nodejs.md](nodejs.md), asyncpg [python.md](python.md), Npgsql [dotnet.md](dotnet.md). libpq clients (`psql`, psycopg) follow their OpenSSL, see [postgresql.md](postgresql.md). `cockroach sql` is part of the Go binary, so it follows the binary's version `[inferred]`.

## Fix

1. `remote` Self-hosted below v26.2: upgrade one node at a time to v26.4, or to the latest v26.2 patch. A cluster must run v26.2 or v26.3 before it can move to v26.4. To keep a way back, run `cockroach sql -e "SET CLUSTER SETTING cluster.auto_upgrade.enabled = false"` first. Rollback: put the old binary back on each node before the upgrade is finalized. After finalization there is no rollback.
2. `remote` CockroachDB Cloud: Basic upgrades by itself. On Advanced, and on Standard with automatic upgrades off, start the major-version upgrade from the cluster's Actions menu in the Cloud Console. Automatic upgrades finalize at once and cannot be rolled back.
3. `local` Raise each client runtime per the client list. Show the diff.
4. `local` Replace `sslmode=disable` with `verify-full` in connection URLs. Remove `--insecure` from start commands. Show the diff.
5. `key` Certificates are bucket `auth-cert` and this upgrade does not change them. `cockroach cert` makes 2048-bit keys with a 10 year lifetime by default. Cockroach Labs advises reissuing CA, node and client certificates with `--key-size` 3072 or greater, or P-384 certificates from your own CA, with shorter lifetimes. No ML-DSA option is documented. Record them as `classical`.
6. `key` Encryption at rest on self-hosted clusters defaults to AES-128. Cockroach Labs advises a 256-bit store key from `cockroach gen encryption-key`, see [symmetric.md](symmetric.md).

## Verify

Rerun both SQL probes against every node and every load balancer address, then the DB Console probe. Verify each client with the client check in its language cookbook.

## Quiet failures

- A client on TLS 1.2 still connects, on classical key exchange. Node-to-node traffic is always TLS 1.3.
- During a rolling upgrade the nodes still on the old binary are classical `[inferred]`. Probe every node.
- A proxy or load balancer that ends TLS in front of the cluster is its own hop. Some older ones mishandle the larger handshake.
- Changefeed sinks, backups to cloud storage and KMS calls offer the hybrid, but it is used only when the destination supports it. Replication streams need both clusters on v26.2 or later.
- FIPS-ready builds do not offer standalone `X25519`. A client that offers only `X25519` is refused. Strict FIPS mode (`GODEBUG=fips140=only`) needs v26.4, and on 13 December 2026 the FIPS page still listed v26.4 FIPS-ready runtimes as not yet available.
- The shared gateways in the table are not your cluster. Check your own host.

## Sources

- https://www.cockroachlabs.com/blog/post-quantum-cockroachdb/
- https://docs.cockroachlabs.com/docs/stable/security-reference/transport-layer-security
- https://docs.cockroachlabs.com/docs/v26.2/security-reference/transport-layer-security
- https://docs.cockroachlabs.com/docs/releases/v26.2
- https://docs.cockroachlabs.com/docs/releases/v26.4
- https://docs.cockroachlabs.com/docs/stable/upgrade-cockroach-version
- https://docs.cockroachlabs.com/docs/cockroachcloud/upgrade-cockroach-version
- https://docs.cockroachlabs.com/docs/stable/authentication
- https://docs.cockroachlabs.com/docs/stable/cockroach-cert
- https://docs.cockroachlabs.com/docs/stable/fips
- https://docs.cockroachlabs.com/docs/cockroachcloud/cloud-api
