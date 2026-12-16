# GitHub: github.com, API, Actions runners, Enterprise Server, keys, OIDC, attestations

As of: 2026-12-08
Bucket: key-exchange

GitHub's SSH is hybrid. github.com accepts both `mlkem768x25519-sha256` and `sntrup761x25519-sha512` since 14 October 2026. Its HTTPS is not: github.com, the API, `ghcr.io` and the Actions service hosts refused a hybrid-only offer on 8 December 2026, and no setting changes that. What you control is the OpenSSH on laptops and runner images, and whether Git uses SSH. For the client side see [openssh.md](openssh.md) and [curl-git-https.md](curl-git-https.md).

## Detect

- `gh` on `PATH`. Git remotes on `github.com`, `<name>.ghe.com` or an Enterprise Server hostname.
- `.github/workflows/*.yml`: `runs-on:`, `container:`, `id-token: write`, `actions/attest-build-provenance`, `actions/attest`, `ssh-key:` on `actions/checkout`.
- `git config --get gpg.format` (`ssh`, `x509` or OpenPGP). gitsign is Sigstore, see [sigstore-cosign.md](sigstore-cosign.md).

## Check

```bash
ssh -o KexAlgorithms=mlkem768x25519-sha256 -o BatchMode=yes -v -T git@<host> 2>&1 | grep 'kex: algorithm'   # missing result = unknown until refusal is confirmed
ssh -G <host> | grep -i '^kexalgorithms'                                                                     # what this client picks first
# For HTTPS, run both TLS probes from the OpenSSL endpoint check for each host.
grep -rnE 'runs-on:|container:|id-token: *write|actions/attest|ssh-key:' .github/workflows | cut -d: -f1,2
ssh -V; openssl version                                                                                      # as a first step inside a job
```

Hosts, 8 December 2026, hybrid-only offer with `-tls1_3`:

| Host | Status |
| --- | --- |
| `github.com:22`, `ssh.github.com:443` (SSH) | `pq`. Both ML-KEM and sntrup accepted. |
| `github.com`, `api.github.com`, `codeload.github.com`, `uploads.github.com`, `gist.github.com`, `ghcr.io`, `objects-origin.githubusercontent.com` | `classical`, X25519. Owner GitHub. |
| `token.actions.githubusercontent.com`, `pipelines.actions.githubusercontent.com`, `results-receiver.actions.githubusercontent.com` | `classical`. The pipelines host negotiates secp521r1. Owner GitHub. |
| `raw.githubusercontent.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com`, `pkg-containers.githubusercontent.com`, `*.github.io` | `pq`. |

| Runner label, images of 29-30 November 2026 | OpenSSL, OpenSSH | Status |
| --- | --- | --- |
| `ubuntu-latest`, `ubuntu-26.04` | 3.5.5, 10.2 | `pq` client on SSH and HTTPS |
| `ubuntu-24.04`, `ubuntu-slim` | 3.0.13, 9.6 | HTTPS `classical`. SSH `pq` to GitHub through sntrup only, `classical` to GitLab and Bitbucket |
| `ubuntu-22.04` | 3.0.2, 8.9 | `classical`. 8.9 lists curve25519 before sntrup |
| `macos-latest`, `macos-26` | Homebrew 4.1.0, system OpenSSH | SSH `classical` unless overridden, see [openssh.md](openssh.md) fix 3 `[inferred]` |
| `macos-15` | 1.1.1w | `classical` |
| `windows-latest`, `windows-2022` | 3.6.5, varies | `unknown`. Which `ssh` runs depends on `PATH`. Run the check in a job |

- OIDC tokens for cloud login are `RS256`. The JWKS at `token.actions.githubusercontent.com` holds only RSA keys. Owner GitHub. See [jwt-jose.md](jwt-jose.md).
- Artifact attestations are Sigstore signatures with ECDSA P-256 `[reported]`. Owner GitHub.
- SSH, deploy and signing keys: GitHub lists RSA, ECDSA and Ed25519 only. New RSA keys must be 3072 bits since 14 October 2026.
- Enterprise Server gets `mlkem768x25519-sha256` in 3.24. The newest release, 3.23, had no GA date on 8 December 2026. GHE.com data residency has it, except the U.S. region.

## Fix

1. `local` Workflows on `ubuntu-24.04`, `ubuntu-22.04` or `macos-15`: move to `ubuntu-26.04` or `ubuntu-latest`. Show the diff. Jobs with `container:` need a base image with OpenSSL 3.5+ and OpenSSH 9.9+.
2. `local` macOS runners and laptops: add `KexAlgorithms ^mlkem768x25519-sha256,sntrup761x25519-sha512` to `~/.ssh/config` in a job step, as in [openssh.md](openssh.md) fix 3. On a laptop, show the line, back up `~/.ssh/config` and add it only after the user confirms.
3. `local` Git over HTTPS to GitHub stays classical on any client. Switch remotes to SSH as in [curl-git-https.md](curl-git-https.md) fix 2.
4. `key` `actions/checkout` clones over HTTPS. To clone over SSH, create an Ed25519 deploy key, store it as a secret and pass it as `ssh-key:`. Weigh this against a long-lived secret in CI `[inferred]`.
5. `remote` Enterprise Server: upgrade to 3.24 when it ships. Take a backup-utils snapshot first. Rollback is restoring that snapshot `[inferred]`.
6. `remote` HTTPS hosts, OIDC tokens and attestations: no fix. Record each as `classical` with GitHub as owner.

## Verify

Rerun the `kex: algorithm` line from the laptop and from a job log, and the endpoint check per host. A job passes when `ssh -v` prints `mlkem768x25519-sha256` or `sntrup761x25519-sha512`.

## Quiet failures

- Codespaces port forwarding (`*.app.github.dev`) and the dev tunnels relay (`global.rel.tunnels.api.visualstudio.com`) refused the hybrid and gave X25519 on 8 December 2026. Owner GitHub.
- Copilot hosts and `models.github.ai` are classical. See [github-copilot.md](github-copilot.md).
- `gh`, `actions/checkout`, `actions/cache` and every API call go over HTTPS to hosts that refuse the hybrid. Only Git over SSH is post-quantum today.
- `ubuntu-latest` moves gradually. A job can still land on an older image during a migration window.
- Self-hosted runners use their own OS and packages. Check them like any server.
- A pinned `KexAlgorithms` in a workflow or Docker image overrides a good OpenSSH.

## Sources

- https://blog.github.com/changelog/2026-09-22-security-improvements-for-ssh/
- https://github.com/actions/runner-images
- https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2604-Readme.md
- https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md
- https://docs.github.com/en/actions/concepts/security/openid-connect
- https://token.actions.githubusercontent.com/.well-known/jwks
- https://docs.github.com/en/authentication/connecting-to-github-with-ssh/checking-for-existing-ssh-keys
- https://docs.github.com/enterprise-server/admin/all-releases
- https://github.com/sigstore/architecture-docs/blob/main/algorithm-registry.md
- https://www.openssh.com/releasenotes.html
