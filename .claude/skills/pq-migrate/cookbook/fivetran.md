# Fivetran

As of: 2026-12-13
Bucket: key-exchange

Fivetran's REST API, dashboard, webhook collector and Hybrid Deployment control hosts all refused a hybrid-only offer on 13 December 2026. They are `classical` with Fivetran as owner. The data hops are split: Fivetran connects out to your databases, so your database's TLS groups and your SSH bastion set the server half, and Fivetran's connector sets the client half, which is `unknown`. With a Hybrid Deployment Agent the rows stay in your network and only metadata and logs cross to Fivetran. No Fivetran statement on post-quantum was found.

## Detect

- Terraform `fivetran_connector`, `fivetran_destination` and other `fivetran_*` resources. PyPI `fivetran-connector-sdk`. Airflow `airflow-provider-fivetran-async`.
- Hybrid Deployment Agent: `hdagent.sh`, `conf/config.json` (holds the agent token, report the path only), the `ldp-agent` image from `us-docker.pkg.dev`.
- Hosts: `api.fivetran.com`, `fivetran.com/dashboard`, `webhooks.fivetran.com`, `gateway.fivetran.com`, `ldp.orchestrator.fivetran.com`.
- A `fivetran` user and its `authorized_keys` on a bastion. A database login made for Fivetran. Env var names that start with `FIVETRAN_`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. The loop sends the hybrid-only offer, then the mixed offer:

```bash
grep -rnoE '[a-z0-9.-]*\.fivetran\.com|fivetran_[a-z_]+|fivetran[-_]connector[-_]sdk|FIVETRAN_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in api.fivetran.com fivetran.com webhooks.fivetran.com gateway.fivetran.com hdt.gateway.fivetran.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s offer=%s ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no answer'; done; done
openssl s_client -connect <your-db-host>:5432 -starttls postgres -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # a database Fivetran reads or writes
sudo sshd -T | grep -i '^kexalgorithms'                                                                    # on the bastion Fivetran tunnels through
ssh -o KexAlgorithms=mlkem768x25519-sha256 -o BatchMode=yes -v <fivetran-supplied-host> exit 2>&1 | grep 'kex: algorithm'   # reverse SSH tunnel only
```

`pq` when both offers print `X25519MLKEM768`. `classical`, owner `vendor`, when the hybrid-only offer prints no group (`<NULL>` or `NID: 0`) and the mixed offer prints `X25519`.

| Hop, 13 December 2026 | Who decides | Status |
| --- | --- | --- |
| `api.fivetran.com` (REST API), `fivetran.com` (dashboard), `webhooks.fivetran.com` (webhook collector) | Fivetran | `classical`, X25519. Hybrid-only offer refused. Owner `vendor`. |
| `gateway.fivetran.com`, `hdt.gateway.fivetran.com` (agent control, mTLS), and the old names `ldp.orchestrator.fivetran.com`, `hdt.orchestrator.fivetran.com` | Fivetran | `classical`, X25519. Refused. Owner `vendor`. The old names retire on 31 January 2027. |
| Fivetran to your database, direct or over private networking | Your server sets the groups. Fivetran's connector makes the offer. | Your half: [postgresql.md](postgresql.md), [mysql.md](mysql.md). Fivetran's half is `unknown`. |
| SSH tunnel | Fivetran is the SSH client. Your `sshd` lists what it accepts. | `unknown` until the test in fix 3. |
| Reverse SSH tunnel | Your `ssh` is the client. Fivetran runs the server at an address it gives you. | `unknown` until the `kex: algorithm` check runs on your host. |
| Hybrid Deployment Agent to your database | The agent container and your database, both in your network. | Run the database check. The agent's offer is `unknown`. |
| `www.fivetran.com`, `status.fivetran.com` | Fivetran | `pq`. Marketing and status pages only. |

## Fix

1. API, dashboard, webhook and agent control hosts: record as `classical`, owner `vendor`, with the refused probe as evidence. There is no fix on your side.
2. `remote` Ready your half of the database hop. PostgreSQL 18 or later: set `ssl_groups` as in [postgresql.md](postgresql.md) fix 1. MySQL and MariaDB: see [mysql.md](mysql.md). The rollbacks are there. Keep `Require TLS through Tunnel` on for SSH connections.
3. `os` A bastion that only Fivetran uses, on OpenSSH 9.9 or later. The engineer runs this: write `/etc/ssh/sshd_config.d/pq.conf` with the line below, run `sshd -t`, reload, then run the connection test in the Fivetran dashboard. A pass proves the tunnel is hybrid. A failure means Fivetran's client is classical: delete the file, reload, and record the tunnel as `classical`, owner `vendor` `[inferred]`.
   ```
   KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512,sntrup761x25519-sha512@openssh.com
   ```
   Keep a second session open. See [openssh.md](openssh.md) fix 4.
4. `remote` Move connections that carry regulated or long-lived data to a Hybrid Deployment Agent where your plan has it. Rows then stay in your network. Plan it as a new connection, and keep the old one until the new one syncs `[inferred]`.
5. `key` Database passwords typed into the dashboard or sent to the REST API crossed a classical hop. Give Fivetran its own read-only database login and rotate its password, and the API key and secret, on a schedule `[inferred]`. Count the files that name them, never print them.
6. `local` Limit what the Fivetran login can read with grants or a view, so columns you never want recorded do not leave the database `[inferred]`. Show the diff.

## Verify

Rerun the host loop and the database check. For a tunnel, rerun the dashboard connection test with `pq.conf` in place.

## Quiet failures

- Column blocking and hashing run inside Fivetran. Blocked data "still passes through our systems", so neither protects the wire.
- With `Require TLS through Tunnel` off, Fivetran falls back to clear text inside the SSH tunnel when TLS fails.
- `KexAlgorithms` cannot go in a `Match` block. The hybrid-only line applies to every user of that bastion, and admins then need OpenSSH 9.0 or later.
- Fivetran's SSH login key is RSA with a SHA-2 signature. That is authentication, not key exchange, and a recording of it does not expose the session.
- Agent metadata and logs still cross classical hosts. The agent image and log buckets are Google hosts, see [gcp.md](gcp.md).
- No PostgreSQL view shows the negotiated group, so the database cannot tell you what Fivetran offered.

## Sources

- https://fivetran.com/docs/core-concepts/deployment-models/hybrid-deployment/troubleshooting/access-ip-address
- https://fivetran.com/docs/deployment-models/hybrid-deployment
- https://fivetran.com/docs/connectors/databases/connection-options
- https://fivetran.com/docs/connectors/databases/connection-options/ssh-tunnel
- https://fivetran.com/docs/connectors/databases/connection-options/reverse-ssh-tunnel
- https://fivetran.com/docs/connectors/events/webhooks/setup-guide
- https://fivetran.com/docs/using-fivetran/features/column-blocking-hashing
- https://fivetran.com/docs/security-and-privacy/security
- https://raw.githubusercontent.com/fivetran/hybrid_deployment/main/hdagent.sh
