# Teleport: proxy, SSH certificates, CA key types, tsh, Cloud and self-hosted

As of: 2026-12-08
Bucket: key-exchange

Teleport says hybrid ML-KEM is the default for TLS and SSH in every supported version outside FIPS mode. FIPS mode got it in v19.0.0, with a v18 backport in progress. Your cluster's version, FIPS mode, pinned `kex_algos` and any load balancer decide the result, so a self-hosted cluster is owner `you`. The certificate authorities still sign with RSA, ECDSA or Ed25519. The ML-DSA suite `pqc-v1` is planned for Q1 2027.

## Detect

- Binaries: `tsh`, `tctl`, `teleport`, `tbot`. Profiles in `~/.tsh/`. Never read the keys there.
- Config: `teleport.yaml` with `kex_algos:`, `ciphers:`, `signature_algorithm_suite:`, `fips`. Helm charts `teleport-cluster`, `teleport-kube-agent`.
- Repos: Go `github.com/gravitational/teleport/api`, Terraform provider `terraform.releases.teleport.dev/gravitational/teleport`, actions `teleport-actions/setup`, `teleport-actions/auth`.
- Hosts: `<tenant>.teleport.sh` (Teleport Cloud) or your own proxy address. Env names `TELEPORT_PROXY`, `TELEPORT_AUTH_SERVER`, `TELEPORT_IDENTITY_FILE`.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
P=<tenant>.teleport.sh   # or your proxy host
openssl s_client -connect $P:443 -servername $P -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect $P:443 -servername $P -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
ssh -o KexAlgorithms=mlkem768x25519-sha256 -o BatchMode=yes -p 3022 -v <node> true 2>&1 | grep 'kex: algorithm'   # direct-dial nodes only
tsh version; tctl version; tctl status            # tctl status lists each CA and its key algorithm (needs your own login)
grep -rnE 'kex_algos|signature_algorithm_suite|fips' /etc/teleport.yaml teleport.yaml 2>/dev/null
```

| Host or part | Status, 8 December 2026 |
| --- | --- |
| `goteleport.com`, `cdn.teleport.dev`, `apt.releases.teleport.dev`, `rpm.releases.teleport.dev`, `get.gravitational.com`, `platform.teleport.sh` | `pq`. Both probes. |
| `<tenant>.teleport.sh` (Cloud proxy) | Not probed. Unknown tenant names reset the connection. Run the check against your tenant. |
| Self-hosted proxy and auth, non-FIPS | Hybrid by default per Teleport. Go 1.26 and x/crypto list it first. `pq` once both probes pass. Owner `you`. |
| FIPS mode before v19.0.0 | `classical`. FIPS SSH key exchange is `ecdh-sha2-nistp256` and `ecdh-sha2-nistp384` only. Owner `you`. |
| `tsh`, `tctl`, `tbot` | `pq` clients on current releases `[inferred]`. Go 1.26 builds, no curve pinning in source. |
| User and host CAs | `legacy` RSA 2048, `balanced-v1` Ed25519 for SSH and P-256 for TLS, `fips-v1` and `hsm-v1` P-256. `classical`, owner `vendor`. |
| Database, SAML IdP, OIDC IdP CAs | RSA 2048 in every suite. `classical`, owner `vendor`. |

## Fix

1. `remote` Self-hosted on FIPS: upgrade to v19.0.0 or later, or the v18 release that carries the backport. Follow the upgrade order auth, then proxy, then agents. Rollback: reinstall the previous version from your package repo before agents upgrade `[inferred]`.
2. `local` Remove a pinned `kex_algos:` list from `teleport.yaml`, or put `mlkem768x25519-sha256` first. Show the diff. Rollback: restore the old list and restart.
3. `remote` A TLS-terminating load balancer in front of the proxy must offer the hybrid. See [aws.md](aws.md), [nginx.md](nginx.md) or [haproxy.md](haproxy.md). Rollback: restore the old listener policy.
4. Record the CAs as `classical`, owner `vendor`. Switching `legacy` to `balanced-v1` does not make them post-quantum. When `pqc-v1` ships, set it with `tctl edit cap` and rotate each CA with the CA rotation guide.

## Verify

Rerun both probes against every proxy address and the `ssh -v` line against direct-dial nodes. Expect `X25519MLKEM768` and `mlkem768x25519-sha256`.

## Quiet failures

- Agentless OpenSSH nodes follow their own OpenSSH, see [openssh.md](openssh.md). Database access ends at the database's own TLS. Check it with [postgresql.md](postgresql.md) or [mysql.md](mysql.md).
- Teleport Cloud web certificates stay classical until 2027. Teleport has no ETA yet.

## Sources

- https://goteleport.com/blog/post-quantum-cryptography-support/
- https://goteleport.com/docs/reference/deployment/signature-algorithms/
- https://goteleport.com/docs/changelog/
- https://github.com/gravitational/teleport/blob/master/lib/defaults/defaults.go
- https://github.com/golang/crypto/blob/master/ssh/common.go
