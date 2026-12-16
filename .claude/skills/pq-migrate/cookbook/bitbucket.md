# Bitbucket: bitbucket.org, Pipelines, Data Center

As of: 2026-12-08
Bucket: key-exchange

bitbucket.org is hybrid on HTTPS and on SSH. Its SSH offers only `mlkem768x25519-sha256`, with no sntrup, so any client below OpenSSH 9.9 falls back to classical. That includes the Pipelines default image, which is Ubuntu 14.04. Bitbucket Data Center offers ML-KEM over SSH from 10.2.0.

## Detect

- `bitbucket-pipelines.yml`: `image:`, `oidc: true`, `runs-on:` for self-hosted runners.
- Git remotes on `bitbucket.org`. Data Center: `bitbucket.properties` in the shared home directory.

## Check

```bash
ssh -o KexAlgorithms=mlkem768x25519-sha256 -o BatchMode=yes -v -T git@<host> 2>&1 | grep 'kex: algorithm'   # (no match) = server refuses
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
grep -nE '^\s*image:|oidc:|runs-on:' bitbucket-pipelines.yml
ssh -V; openssl version                                                    # as the first command of a Pipelines step
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `bitbucket.org`, `api.bitbucket.org`, `*.bitbucket.io` (HTTPS) | `pq`, observed. |
| `bitbucket.org:22`, `altssh.bitbucket.org:443` (SSH) | `pq` with `mlkem768x25519-sha256` offered alone. sntrup refused, so OpenSSH 9.0 to 9.8 negotiates classical. Same result earlier the same week. |
| Pipelines step with no `image:` | `atlassian/default-image:latest`, which is version 1, Ubuntu 14.04. `classical`. |
| Pipelines `atlassian/default-image:5` | Ubuntu 24.04, OpenSSL 3.0 and OpenSSH 9.6. `classical` against bitbucket.org `[inferred]`. |
| Pipelines OIDC tokens | `RS256`. Each workspace JWKS holds only RSA keys. Owner Atlassian. See [jwt-jose.md](jwt-jose.md). |
| SSH and access keys | Ed25519, ECDSA, RSA and DSA. No post-quantum type. |
| Data Center below 10.2.0, SSH | `classical`. |
| Data Center 10.2.0 and later, SSH | `pq` when the client offers ML-KEM. |
| Data Center HTTPS | Your reverse proxy or the Java runtime decides. See [nginx.md](nginx.md) or [java.md](java.md). |

## Fix

1. `local` `bitbucket-pipelines.yml`: set `image:` to a base with OpenSSL 3.5+ and OpenSSH 9.9+, for example Debian 13 (`trixie`, OpenSSL 3.5, OpenSSH 10.0). Show the diff.
2. `local` Laptops below OpenSSH 9.9: upgrade, see [openssh.md](openssh.md). On macOS also apply its fix 3.
3. `remote` Data Center below 10.2.0: upgrade to 10.2.0 or later. Back up the database and shared home first. Rollback is restoring both on the old version.
4. `remote` Data Center HTTPS: terminate TLS at a proxy built with OpenSSL 3.5 or later, see [nginx.md](nginx.md). Rollback: point DNS or the load balancer back at the old proxy.
5. `remote` OIDC tokens: no fix. Record them as `classical` with Atlassian as owner.

## Verify

Rerun the `kex: algorithm` line from a laptop and inside a Pipelines step. It must print `mlkem768x25519-sha256`. Rerun the endpoint check on a Data Center hostname.

## Quiet failures

- The clone at the start of each Pipelines step runs before your script. Its client was not observed here, so it stays `unknown`.
- Self-hosted runners use the image and host you give them. Check those like any server.
- `atlassian/default-image:latest` stays on version 1 for compatibility. Pinning `:2`, `:3` or `:4` is still classical.
- `[reported]` Bitbucket Server and Data Center use Apache MINA SSHD, not OpenSSH. `sshd -T` on the host says nothing about the Bitbucket SSH port.

## Sources

- https://jira.atlassian.com/browse/BSERV-20202
- https://support.atlassian.com/bitbucket-cloud/docs/use-docker-images-as-build-environments/
- https://hub.docker.com/r/atlassian/default-image
- https://support.atlassian.com/bitbucket-cloud/docs/configure-ssh-and-two-step-verification/
- https://api.bitbucket.org/2.0/workspaces/atlassian/pipelines-config/identity/oidc/.well-known/openid-configuration
- https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md
- https://packages.debian.org/trixie/openssh-client
