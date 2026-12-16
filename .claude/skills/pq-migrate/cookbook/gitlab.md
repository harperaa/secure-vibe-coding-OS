# GitLab: gitlab.com, runners, self-managed, CI OIDC

As of: 2026-12-08
Bucket: key-exchange

gitlab.com is hybrid on HTTPS and on SSH, but its SSH offers only `mlkem768x25519-sha256`, with no sntrup. Any client below OpenSSH 9.9 falls back to classical, and so does the default CI image. On self-managed GitLab the version decides: the Linux package bundles OpenSSL 3.4.4 up to 18.10 and OpenSSL 3.5 or later from 18.11, and SSH follows the server's OpenSSH or `gitlab-sshd`.

## Detect

- `glab` on `PATH`. `.gitlab-ci.yml`: `image:`, `id_tokens:`. Git remotes on `gitlab.com` or a self-managed host.
- Self-managed: `/etc/gitlab/gitlab.rb`, `gitlab-ctl`, `/opt/gitlab/embedded/`. Helm chart values with `gitlab-shell` and `sshDaemon`.

## Check

```bash
ssh -o KexAlgorithms=mlkem768x25519-sha256 -o BatchMode=yes -v -T git@<host> 2>&1 | grep 'kex: algorithm'   # (no match) = server refuses
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
grep -nE '^\s*image:|id_tokens:' .gitlab-ci.yml
head -1 /opt/gitlab/version-manifest.txt; /opt/gitlab/embedded/bin/openssl version       # self-managed: GitLab and bundled OpenSSL
sudo grep -nE "ssl_ecdh_curve|gitlab_sshd\['(enable|kex_algorithms)'\]" /etc/gitlab/gitlab.rb   # ENGINEER-RUN (needs root; gitlab.rb holds secrets, never widen the pattern)
ssh -V                                                                                     # on the server, when gitlab-sshd is off
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `gitlab.com`, `registry.gitlab.com`, `packages.gitlab.com` (HTTPS) | `pq`, observed. |
| `gitlab.com:22`, `altssh.gitlab.com:443` (SSH) | `pq` with `mlkem768x25519-sha256`. sntrup refused, so OpenSSH 9.0 to 9.8 negotiates classical. |
| GitLab Pages, `*.gitlab.io` | `classical`. Refuses a hybrid-only offer and negotiates X25519. Owner GitLab. |
| Hosted runner jobs with no `image:` | Default image `ruby:3.1`, a Debian 12 base with OpenSSL 3.0 and OpenSSH 9.2. `classical` on HTTPS and SSH `[inferred]`. |
| CI `id_tokens` (OIDC) | `RS256`. The gitlab.com JWKS holds only RSA keys. Owner GitLab. See [jwt-jose.md](jwt-jose.md). |
| SSH and deploy keys | ED25519, ECDSA, RSA and their `_SK` variants. No post-quantum type. |
| Self-managed 18.10 or older, HTTPS | `classical`. Bundled OpenSSL 3.4.4 has no ML-KEM. |
| Self-managed 18.11 and 19.x, HTTPS | `pq` by default. 18.11 and 19.0 bundle 3.6.1, 19.6 bundles 3.5.9. A classical-only `ssl_ecdh_curve` pin makes it `classical`. |
| Self-managed SSH, OpenSSH | `pq` when the server's OpenSSH is 9.9 or later. GitLab does not ship OpenSSH. |
| Self-managed SSH, `gitlab-sshd` | `pq` from 18.2.4 `[reported]`. Since 18.3 its defaults come from Go `x/crypto/ssh`. A `kex_algorithms` list without ML-KEM makes it `classical`. |

## Fix

1. `local` `.gitlab-ci.yml`: set `image:` to a base with OpenSSL 3.5+ and OpenSSH 9.9+, for example Debian 13 (`trixie`, OpenSSL 3.5, OpenSSH 10.0). Show the diff.
2. `local` Laptops below OpenSSH 9.9: upgrade, see [openssh.md](openssh.md). On macOS also apply its fix 3.
3. `remote` Self-managed on 18.10 or older: upgrade along the supported upgrade path to 18.11 or later. Take a `gitlab-backup` and keep `/etc/gitlab/gitlab-secrets.json` first. Rollback is restoring that backup on the old version.
4. `remote` Remove a classical-only `nginx['ssl_ecdh_curve']` from `gitlab.rb`, then `sudo gitlab-ctl reconfigure`. Rollback: restore the line and reconfigure.
5. `remote` SSH: upgrade the server's OpenSSH to 9.9 or later as in [openssh.md](openssh.md) fix 4, or with `gitlab-sshd` put `mlkem768x25519-sha256` first in `gitlab_sshd['kex_algorithms']` or remove the setting. Rollback: restore the previous list and reconfigure.
6. `remote` Pages and OIDC tokens: no fix. Record them as `classical` with GitLab as owner.

## Verify

Rerun the `kex: algorithm` line from a laptop and inside a CI job, and the endpoint check against the instance hostname.

## Quiet failures

- `[reported]` After 18.11, some OpenID Connect logins to Keycloak failed. The published workaround forces OpenSSL back to X25519. Look for it before calling an instance `pq`.
- The runner helper image does the clone. Its OpenSSL is not your job image's. It was not checked here, so it stays `unknown`.
- Helm installs run NGINX, GitLab Shell and the registry from separate images. Check each endpoint, not the chart version.
- `gitlab-sshd` drops algorithm names it does not know without an error. A typo in `kex_algorithms` silently removes ML-KEM.

## Sources

- https://docs.gitlab.com/administration/operations/gitlab_sshd/
- https://gitlab.com/gitlab-org/omnibus-gitlab/-/blob/master/gitlab-ci-config/variables.yml
- https://gitlab.com/gitlab-org/omnibus-gitlab/-/merge_requests/9062
- https://support.gitlab.com/hc/en-us/articles/23586531345820-Troubleshooting-Post-Quantum-SSH-Key-Exchange-Warning-When-Connecting-to-GitLab
- https://support.gitlab.com/hc/en-us/articles/27724575695388-OpenIDConnect-SSL-Error-with-Keycloak-After-Upgrade-to-GitLab-18-11
- https://docs.gitlab.com/ci/runners/hosted_runners/linux/
- https://docs.gitlab.com/user/ssh/
- https://gitlab.com/oauth/discovery/keys
- https://packages.debian.org/trixie/openssh-client
