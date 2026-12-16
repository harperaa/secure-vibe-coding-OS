# CircleCI: cloud hosts, executor images, runners, checkout, OIDC

As of: 2026-12-13
Bucket: key-exchange

Every CircleCI cloud host tested negotiated `X25519MLKEM768` on 13 December 2026: the web app, the API, the runner API, the OIDC issuer and the artifact and download hosts. What a job sends is decided by its executor image, and you control the tag: `cimg/base:current` and the images built on it are Ubuntu 24.04 with OpenSSL 3.0.13 and OpenSSH 9.6, so HTTPS calls from a job are `classical` and SSH is hybrid only to servers that accept sntrup. CircleCI owns its hosts and the OIDC token signature, which is `RS256`. No CircleCI statement on post-quantum was found.

## Detect

- `.circleci/config.yml`: `image:` under `docker:` or `machine:`, a `resource_class:` with a namespace (self-hosted runner), `add_ssh_keys`, `setup_remote_docker`.
- `circleci` on `PATH`. On a runner host: the `circleci-runner` binary and `circleci-runner-config.yaml`, or the `container-agent` Helm chart.
- Env var names: `CIRCLE_OIDC_TOKEN`, `CIRCLE_OIDC_TOKEN_V2`, `CIRCLE_TOKEN`, `CIRCLECI_CLI_TOKEN`. Report names only.

## Check

```bash
grep -nE 'image:|resource_class:|add_ssh_keys|setup_remote_docker|CIRCLE_OIDC_TOKEN' .circleci/config.yml
openssl version; ssh -V; git --version                                         # as the first step of a job. This is the proof for any image
ssh -o KexAlgorithms=mlkem768x25519-sha256 -o BatchMode=yes -v -T git@<git-host> 2>&1 | grep 'kex: algorithm'   # in a job. Missing result = unknown
ldd "$(git --exec-path)/git-remote-https" | grep -iE 'curl|gnutls|ssl'          # in a job. GnuTLS = classical, see curl-git-https.md
go version -m <path>/circleci-runner | head -1                                 # on a runner host. Prints the toolchain if the runner is a Go binary, see go.md
curl -s https://oidc.circleci.com/.well-known/openid-configuration | grep -o '"id_token_signing_alg_values_supported":[^]]*]'
# For each host below, run both TLS probes from the OpenSSL endpoint check.
```

| Host, 13 December 2026, both probes | Status |
| --- | --- |
| `circleci.com` (site and API), `app.circleci.com` | `pq` |
| `runner.circleci.com` (runner API), `oidc.circleci.com` | `pq` |
| `output.circle-artifacts.com` (artifacts) | `pq` |
| `circleci-binary-releases.s3.amazonaws.com` (runner downloads), `circleci-tasks-prod.s3.us-east-1.amazonaws.com` (caches, workspaces, artifacts) | `pq` |

| Executor image | Ubuntu base | OpenSSL, OpenSSH | Status |
| --- | --- | --- | --- |
| `cimg/base:current`, monthly `cimg/base:<YYYY.MM>`, `current-24.04` | 24.04 | 3.0.13, 9.6 | HTTPS `classical`. SSH `pq` to GitHub through sntrup only, `classical` to GitLab and Bitbucket |
| `cimg/base:current-26.04` | 26.04 | 3.5.5, 10.2 | `pq` client on SSH and HTTPS |
| `cimg/base:current-22.04` | 22.04 | 3.0.2, 8.9 | `classical`. 8.9 lists curve25519 before sntrup |
| `cimg/node`, `cimg/go`, `cimg/python` and other language images | built on the monthly `cimg/base` tag, so 24.04 | 3.0.13, 9.6 | As `cimg/base:current`. The runtime can differ, see [nodejs.md](nodejs.md) and [go.md](go.md) |
| Machine `ubuntu-2604:current` | 26.04 | not published | `pq` client expected `[inferred]`. Run the first check line in a job |
| Machine `ubuntu-2404:current`, `ubuntu-2204:current` | 24.04, 22.04 | not published | `classical` on HTTPS expected `[inferred]` |
| Machine `default`, macOS, Windows, Arm and GPU executors | not stated | not published | `unknown`. Run the first check line in a job |

- The version columns are the Ubuntu package versions for that release. CircleCI publishes no OpenSSL or OpenSSH versions for its images.
- Checkout: GitHub OAuth, GitLab and Bitbucket pipelines clone over SSH. For GitHub OAuth and Bitbucket Cloud, CircleCI creates a read-only deploy key. GitHub App pipelines clone over HTTPS. See [github.md](github.md), [gitlab.md](gitlab.md), [bitbucket.md](bitbucket.md) and [openssh.md](openssh.md).
- OIDC tokens are `RS256` only, and the JWKS holds one RSA key. Bucket `auth-cert`. Owner CircleCI. See [jwt-jose.md](jwt-jose.md).
- Self-hosted runners: CircleCI publishes no build details for `circleci-runner` or `container-agent`, so read them from the binary. Job steps use the runner host's own OpenSSL and OpenSSH.
- The `circleci` CLI 1.23.0 (8 December 2026) has `go 1.27.3` in its `go.mod`, which offers the hybrid.

## Fix

1. `local` Jobs on `cimg/base`: pin the 26.04 variant. Show the diff.
   ```diff
   -      - image: cimg/base:current
   +      - image: cimg/base:current-26.04
   ```
2. `local` Machine executor jobs on `ubuntu-2404` or `ubuntu-2204`: move to `image: ubuntu-2604:current`. Show the diff.
3. `local` Language images and custom images: use a base with OpenSSL 3.5+ and OpenSSH 9.9+, as in [openssl.md](openssl.md) fix 3. Rollback for 1 to 3 is the old tag.
4. `key` Git over HTTPS to GitHub stays classical on any client. To clone over SSH in a GitHub App pipeline, create an Ed25519 key with no passphrase, add it as an additional SSH key, load it with `add_ssh_keys` and clone with an SSH URL. Weigh this against a long-lived secret in CI `[inferred]`.
5. `os` Self-hosted runners. The engineer runs this: [openssl.md](openssl.md) fix 2 and [openssh.md](openssh.md) fix 1 on the runner host, then a runner upgrade.
6. `remote` OIDC tokens: no fix. Record them as `classical` with CircleCI as owner.

## Verify

Rerun the first check line and the `kex: algorithm` line in a job log. A job passes when `openssl version` prints 3.5 or later and `ssh -v` prints `mlkem768x25519-sha256` or `sntrup761x25519-sha512`.

## Quiet failures

- `cimg/base:current` is still 24.04. The README says the newest LTS becomes the default four months after release, but the push script on 13 December 2026 tags 24.04 as `current`. Pin `-26.04` and do not wait for the default to move.
- Git in `cimg` images comes from the `git-core` PPA. Ubuntu builds of Git link libcurl with GnuTLS, so HTTPS clones can stay classical even on 26.04 `[inferred]`. Run the `ldd` line.
- The task agent that uploads caches, workspaces and artifacts is CircleCI's binary, not your image's OpenSSL. It was not checked here, so it stays `unknown`.
- `setup_remote_docker` and image pulls use Docker's Go stack. See [docker.md](docker.md).
- Deploy keys and additional SSH keys are classical signature keys. No Git host accepts a post-quantum key type yet, see [openssh.md](openssh.md) fix 6.
- CircleCI Server is self-hosted. Check its hostname like any server.

## Sources

- https://github.com/CircleCI-Public/cimg-base/blob/main/push-monthly-images.sh
- https://github.com/CircleCI-Public/cimg-base/blob/main/README.md
- https://github.com/CircleCI-Public/cimg-go/blob/main/Dockerfile.template
- https://circleci.com/developer/machine/image/ubuntu-2604
- https://circleci.com/docs/guides/execute/machine-convenience-image-lifecycle/
- https://circleci.com/docs/reference/configuration-reference/
- https://circleci.com/docs/guides/integration/add-ssh-key/
- https://circleci.com/docs/guides/permissions-authentication/openid-connect-tokens/
- https://oidc.circleci.com/.well-known/openid-configuration
- https://circleci.com/docs/runner/runner-overview/
- https://github.com/CircleCI-Public/circleci-cli/blob/v1.23.0/go.mod
- https://launchpad.net/ubuntu/+source/openssl
- https://launchpad.net/ubuntu/+source/openssh
