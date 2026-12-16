# Databricks

As of: 2026-12-13
Bucket: key-exchange

Every reachable Databricks-owned host negotiated `X25519MLKEM768` on 13 December 2026, on AWS, Azure and Google Cloud: account consoles, login, regional control planes and cluster relays. Your workspace host is `unknown` until you probe it, and the driver's runtime must offer the hybrid. Databricks' CEO announced hybrid key exchange in a post on 11 December 2026 `[reported]`, read through a mirror because the original needs a login. No Databricks documentation on post-quantum was found.

## Detect

- Programs: `databricks` (the CLI, a Go binary). Files: `.databrickscfg`, `databricks.yml`.
- Drivers: PyPI `databricks-sql-connector`, `databricks-connect`, `databricks-sdk`, `dbt-databricks`, Maven `com.databricks:databricks-jdbc`, npm `@databricks/sql`, Go `github.com/databricks/databricks-sql-go` and `databricks-sdk-go`, the ODBC connector, Terraform `databricks_*`.
- Hosts: `*.cloud.databricks.com`, `*.azuredatabricks.net`, `*.gcp.databricks.com`, `*.cloud.databricks.us`, `jdbc:databricks://`.
- Env var names: `DATABRICKS_HOST`, `DATABRICKS_TOKEN`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET`, `DATABRICKS_SERVER_HOSTNAME`, `DATABRICKS_HTTP_PATH`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Run both probes on your own workspace host:

```bash
grep -rnoE '[a-z0-9.-]+\.(cloud\.databricks\.com|azuredatabricks\.net|gcp\.databricks\.com)|databricks-sql-connector|databricks-connect|databricks-jdbc|@databricks/sql|databricks-sql-go' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
databricks --version                                                   # v0.250.0 and later are built from a go 1.24 or later module
go version -m "$(command -v databricks)" | grep -o 'tlsmlkem=[01]'      # prints tlsmlkem=0 on a classical build. Needs Go on PATH
pip show databricks-sql-connector databricks-connect grpcio 2>/dev/null | grep -E '^(Name|Version)'
H=<workspace-host>                                                     # dbc-<id>.cloud.databricks.com, adb-<id>.<n>.azuredatabricks.net, <id>.<n>.gcp.databricks.com
openssl s_client -connect $H:443 -servername $H -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert|error|failed|reset'
openssl s_client -connect $H:443 -servername $H -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
```

| Host | Status, 13 December 2026 |
| --- | --- |
| `accounts.cloud.databricks.com`, `login.databricks.com`, `signup.databricks.com`, `community.cloud.databricks.com`, `marketplace.databricks.com` | `pq`. The account consoles on all three clouds moved a classical-first offer to the hybrid. |
| AWS regional control planes: `oregon`, `nvirginia` and `frankfurt.cloud.databricks.com` | `pq`. |
| AWS cluster relays: `tunnel.cloud.databricks.com`, `tunnel.us-east-1` and `tunnel.eu-central-1.cloud.databricks.com` | `pq`. |
| AWS GovCloud: `accounts.cloud.databricks.us`, `pendleton.cloud.databricks.us`, `tunnel.us-gov-west-1.cloud.databricks.us` | `pq`. |
| AWS GovCloud DoD: `pendleton-dod.cloud.databricks.mil` | `unknown`. The probe got no answer. |
| Azure: `accounts.azuredatabricks.net`, `eastus`, `eastus2` and `westeurope.azuredatabricks.net` | `pq`. |
| Google Cloud: `accounts.gcp.databricks.com`, `us-central1` and `europe-west1.gcp.databricks.com` | `pq`. |
| Your workspace host, custom URL or PrivateLink front end | `unknown` until both probes run on your host. |
| Cloud Fetch result files (results over 1 MB) | The driver downloads them straight from the workspace's cloud storage. S3 and Cloud Storage were `pq`. Azure Storage is `classical`, owner `vendor`. See [aws.md](aws.md), [gcp.md](gcp.md), [azure.md](azure.md). |

| Client | What decides the key share |
| --- | --- |
| JDBC (`com.databricks:databricks-jdbc` 3.x, legacy Simba JDBC) | The JDK `[inferred]`. The driver's floor is Java 11, and `pq` needs JDK 25.0.5 or 27. See [java.md](java.md). |
| ODBC connector (Simba based) | Its bundled OpenSSL. 2.12.0 (12 June 2026) moved from 3.0.19 to 3.5.7, which can offer the hybrid `[inferred]`. Earlier versions are `classical`. |
| Databricks ODBC Driver 0.x, `databricks-sql-kernel` | A Rust kernel on rustls. `unknown`. See [rust.md](rust.md). |
| `databricks-sql-connector`, `databricks-sdk` (Python) | Python's OpenSSL. See [python.md](python.md). |
| `@databricks/sql` | Node. See [nodejs.md](nodejs.md). |
| `databricks-sql-go`, `databricks-sdk-go`, Terraform provider | Go. Your module's `go` line decides. See [go.md](go.md). |
| Databricks CLI | v0.250.0 and later come from a `go 1.24` or later module and offer the hybrid. v0.245.0 and earlier are `classical`. |
| Databricks Connect | Spark Connect over gRPC. `grpcio` bundles BoringSSL and offers the hybrid from 1.83.0. `databricks-connect` 19.4.0 accepts `grpcio` 1.76.0. See [grpc.md](grpc.md). |

## Fix

1. `local` Raise the runtime under each driver: the JDK, Python's OpenSSL, the Node version, or the `go` line. Show the diff.
2. `local` Databricks Connect: pin `grpcio>=1.83.0` beside `databricks-connect`. Show the diff.
3. `local` Upgrade a CLI older than v0.250.0 with the package manager that installed it. Rollback: reinstall the previous version.
4. `remote` Upgrade the ODBC connector to 2.12.0 or later on each host and BI gateway that runs it. Rollback: reinstall the previous package.
5. Azure Cloud Fetch: record as `classical`, owner `vendor`, with the Blob Storage probe from [azure.md](azure.md) as evidence. In the Python connector, `use_cloud_fetch=False` keeps results on the workspace hop, and large results get slower.
6. A workspace host that refuses the hybrid-only probe: record as `classical`, owner `vendor`, with the refused probe as evidence.

## Verify

Rerun both probes on the workspace host. Then run the [client check](openssl.md#client-check) with the runtime your driver uses, and `go version -m` on the CLI.

## Quiet failures

- Compute to storage. Clusters and SQL warehouses read your S3, ADLS or Cloud Storage buckets from inside the cloud. The Databricks Runtime and the storage service decide that hop, and you cannot probe it from outside. Record it as `unknown`.
- An account console passing says nothing about a workspace behind a custom URL, a private endpoint or your own proxy.
- BI tools and gateways ship their own copy of the ODBC or JDBC driver. Check that copy.
- The legacy `databricks-cli` package on PyPI is Python, not Go. It follows Python's OpenSSL.
- Lakebase is a Postgres wire endpoint with its own handshake. Check it with [postgresql.md](postgresql.md).
- The same post says most certificates moved to RSA-3072 or ECDSA P-384. Those are still classical signatures, bucket `auth-cert`.

## Sources

- https://x.com/alighodsi/status/2131432359325323388
- https://docs.databricks.com/aws/en/resources/ip-domain-region
- https://docs.databricks.com/aws/en/workspace/workspace-details
- https://learn.microsoft.com/en-us/azure/databricks/workspace/workspace-details
- https://docs.databricks.com/gcp/en/workspace/workspace-details
- https://docs.databricks.com/aws/en/integrations/jdbc-oss/
- https://docs.databricks.com/aws/en/integrations/jdbc/capability
- https://learn.microsoft.com/en-us/azure/databricks/integrations/jdbc/capability
- https://databricks-bi-artifacts.s3.amazonaws.com/simba-databricks-odbc-drivers/2.14.0/docs/release-notes.txt
- https://databricks-bi-artifacts.s3.us-east-2.amazonaws.com/databricks-drivers/odbc-oss/0.9.0/docs/release-notes.txt
- https://github.com/databricks/cli/blob/v0.250.0/go.mod
- https://github.com/databricks/cli/blob/v0.245.0/go.mod
- https://github.com/databricks/databricks-sql-python/blob/main/src/databricks/sql/client.py
- https://pypi.org/pypi/databricks-connect/json
- https://docs.databricks.com/aws/en/dev-tools/databricks-connect/
