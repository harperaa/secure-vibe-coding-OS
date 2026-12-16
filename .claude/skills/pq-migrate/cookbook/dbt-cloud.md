# dbt Cloud (the dbt platform), dbt Core, dbt CLI

As of: 2026-12-13
Bucket: key-exchange

Every dbt platform host probed on 13 December 2026 refused a hybrid-only offer: the legacy region hosts, the base host of every cell on AWS, GCP and Azure, the login host, and the Discovery and Semantic Layer API hosts. They are `classical` with dbt Labs as owner. The hop from dbt to your warehouse is separate. The warehouse endpoint sets the groups and dbt's driver makes the offer. When dbt runs on your machine, your Python and the warehouse adapter decide that hop. No dbt Labs statement on post-quantum was found.

## Detect

- `dbt` on `PATH`. It can be dbt Core (dbt v1, Python), the Rust engine (dbt v2) or the dbt platform CLI. `dbt --version` says which.
- Files: `dbt_project.yml`, `profiles.yml`, `packages.yml`, `~/.dbt/dbt_cloud.yml`. The last one holds a token. Report the path only.
- PyPI `dbt-core`, `dbt-postgres`, `dbt-snowflake`, `dbt-bigquery`, `dbt-redshift`, `dbt-databricks`. Terraform `dbtcloud_*` resources.
- Hosts: `cloud.getdbt.com`, `emea.dbt.com`, `au.dbt.com`, `<prefix>.<cell>.dbt.com` with cells such as `us1`, `eu1`, `au1` and `jp1`, and the `metadata.` and `semantic-layer.` API hosts.
- Env var names: `DBT_CLOUD_TOKEN`, `DBT_CLOUD_ACCOUNT_ID`, `DBT_CLOUD_HOST_URL`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Use your access URL host from Account settings. The loop sends the hybrid-only offer, then the mixed offer:

```bash
grep -rnoE '[a-z0-9.-]*cloud\.getdbt\.com|[a-z0-9.-]*(emea|au|(us|eu|au|jp)[0-9])\.dbt\.com|dbtcloud_[a-z_]+|DBT_CLOUD_[A-Z_]+' . | cut -d: -f1,3 | sort -u
dbt --version                                                        # which dbt, and which adapters
python3 -c "import ssl; print(ssl.OPENSSL_VERSION)"                  # dbt Core only. Use the interpreter of dbt's virtualenv
grep -nE '^[[:space:]]*(type|sslmode):' ~/.dbt/profiles.yml          # adapter type and sslmode lines only
for h in <your-access-url-host> cloud.getdbt.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s offer=%s ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no answer'; done; done
```

`pq` when both offers print `X25519MLKEM768`. `classical`, owner `vendor`, when the hybrid-only offer prints no group (`<NULL>` or `NID: 0`) and the mixed offer prints `X25519`.

| Item, 13 December 2026 | Status |
| --- | --- |
| `cloud.getdbt.com`, `emea.dbt.com`, `au.dbt.com` (legacy region hosts) | `classical`, X25519. Hybrid-only offer refused. Owner `vendor`. Support for these names ends on 3 February 2027. |
| Cell base hosts `us1`, `us2`, `us3`, `us5`, `eu1`, `eu2`, `eu3`, `eu4`, `au1`, `au2`, `jp1` under `dbt.com`, and `login.dbt.com` | `classical`, X25519. Refused. Owner `vendor`. |
| `metadata.cloud.getdbt.com` (Discovery API), `semantic-layer.cloud.getdbt.com` (Semantic Layer) | `classical`, X25519. Refused. Owner `vendor`. |
| Your `<prefix>.<cell>.dbt.com` host and its `metadata` and `semantic-layer` hosts, single tenant, Virtual Private dbt | `unknown` until the wire check runs on your host. Every cell base host was classical. |
| `hub.getdbt.com` (package index for `dbt deps`) | `pq`. |
| dbt platform to your warehouse | The warehouse endpoint sets the groups. What dbt's driver offers is `unknown`. |
| dbt platform SSH tunnel to your bastion (PostgreSQL, Redshift) | dbt is the SSH client. `unknown` until the test in fix 5. |
| dbt platform to Git, by Git URL | An SSH clone with a deploy key. What dbt's SSH client offers is `unknown`. See [github.md](github.md). |
| dbt Core on your machine | Follows [python.md](python.md) and the adapter's driver. `dbt-postgres` installs `psycopg2-binary`, see [postgresql.md](postgresql.md). |
| The Rust engine on your machine | A separate binary with its own TLS. `unknown` until its handshake to the warehouse is captured. |
| dbt platform CLI | Runs commands on the platform. It only talks to the classical hosts above. |

## Fix

1. Platform hosts: record as `classical`, owner `vendor`, with the refused probe as evidence. There is no fix on your side.
2. `local` dbt Core: run it on a Python that links OpenSSL 3.5 or later, as in [python.md](python.md) fix 1. Raise `psycopg2-binary` to 2.9.11 or later. Show the diff.
3. `local` PostgreSQL profiles: set `sslmode: verify-full` in `profiles.yml`. Unset, dbt uses `prefer`, which falls back to plain text. Show the diff.
4. `remote` A PostgreSQL warehouse you run: set `ssl_groups` as in [postgresql.md](postgresql.md) fix 1, with the rollback given there. This readies your half of the platform hop too.
5. `os` A bastion that only dbt uses, on OpenSSH 9.9 or later. The engineer runs this: write `/etc/ssh/sshd_config.d/pq.conf` with `KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512,sntrup761x25519-sha512@openssh.com`, run `sshd -t`, reload, then test the connection in the platform. A pass proves the tunnel is hybrid. A failure means dbt's client is classical: delete the file, reload, and record owner `vendor` `[inferred]`. Keep a second session open. See [openssh.md](openssh.md) fix 4.
6. `key` Warehouse credentials saved in the platform, service tokens and personal access tokens crossed a classical hop. Give dbt its own warehouse login and rotate its secret and the tokens on a schedule `[inferred]`. Count the files that name them, never print them.
7. `local` Query previews, Semantic Layer results and run artifacts leave the platform over classical hosts. For tables that must stay private for years, run previews with dbt Core over a warehouse hop you have verified `[inferred]`.

## Verify

Rerun the host loop with your access URL host. For dbt Core, rerun the Python check in dbt's own environment, then the endpoint check against the warehouse.

## Quiet failures

- A hybrid warehouse endpoint does not make the platform hop hybrid. Results and credentials still cross the platform's classical hosts.
- API requests to the legacy region hosts are served directly, not redirected. Moving to the account URL changes the name, not the key exchange.
- A platform PostgreSQL connection has no SSL inputs, so `sslmode` cannot be set there.
- The Semantic Layer JDBC URL carries the token in its query string. Keep it out of logs and reports.
- `python3` on `PATH` is often not the interpreter dbt uses. Check the virtualenv, pipx or container.
- `KexAlgorithms` cannot go in a `Match` block, so the hybrid-only line applies to every user of the bastion.

## Sources

- https://docs.getdbt.com/docs/cloud/about-cloud/access-regions-ip-addresses
- https://docs.getdbt.com/docs/platform/about-platform/account-url-migration
- https://docs.getdbt.com/docs/dbt-cloud-apis/discovery-querying
- https://docs.getdbt.com/docs/dbt-cloud-apis/sl-jdbc
- https://docs.getdbt.com/docs/platform/connect-data-platform/connect-postgresql-alloydb
- https://docs.getdbt.com/docs/local/connect-data-platform/postgres-setup
- https://docs.getdbt.com/docs/cloud/git/import-a-project-by-git-url
- https://docs.getdbt.com/docs/cloud/cloud-cli-installation
- https://docs.getdbt.com/docs/fusion/about-fusion
- https://docs.getdbt.com/docs/build/packages
- https://raw.githubusercontent.com/dbt-labs/terraform-provider-dbtcloud/main/docs/index.md
