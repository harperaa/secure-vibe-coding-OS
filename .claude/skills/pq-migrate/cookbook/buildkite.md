# Buildkite: API and agent hosts, the agent, hosted agents, OIDC, signed pipelines

As of: 2026-12-13
Bucket: key-exchange

Every Buildkite host tested negotiated `X25519MLKEM768` on 13 December 2026: the dashboard, the REST and GraphQL APIs, both Agent API endpoints, artifact storage and the package hosts. The agent is a Go binary on your own machines, and its own traffic is hybrid from agent 3.100.1, the first release with a Go 1.24 `go.mod` `[inferred]`. What a job's commands send (`git`, `curl`, `ssh`) is decided by the OS or image the agent runs on, which you control, and Buildkite owns its hosts and the OIDC token signature, which is `RS256`. No Buildkite statement on post-quantum TLS was found.

## Detect

- `buildkite-agent` on `PATH`, `buildkite-agent.cfg`, the `buildkite/agent` image, the Elastic CI Stack for AWS, the `agent-stack-k8s` Helm chart.
- `.buildkite/pipeline.yml`: plugin lines such as `docker#v5.0.0:`, `buildkite-agent oidc request-token`, `ssh_secret`.
- Hosts: `api.buildkite.com`, `graphql.buildkite.com`, `agent-edge.buildkite.com`, `agent.buildkite.com`, `buildkiteartifacts.com`, `packages.buildkite.com`.
- Env var names: `BUILDKITE_AGENT_TOKEN`, `BUILDKITE_API_TOKEN`, `BUILDKITE_AGENT_ENDPOINT`. Report names only.

## Check

```bash
buildkite-agent --version                                                    # 3.100.1 or later = Go 1.24+ go.mod. 4.19.0 is built with Go 1.27.4
go version -m "$(command -v buildkite-agent)" | grep -E 'go1\.|tlsmlkem'      # toolchain, and tlsmlkem=0 on old builds. See go.md
grep -nE '^(endpoint|signing-jwks-key-id|signing-aws-kms-key|signing-gcp-kms-key|verification-jwks-file|verification-failure-behavior)=' <path>/buildkite-agent.cfg
jq -r '.keys[] | [.kid, .kty, .alg, .crv] | @tsv' <verification-jwks-file>    # the public key set only. Never print the signing set
grep -rnE 'oidc request-token|ssh_secret|tool sign|git@' .buildkite | cut -d: -f1,2
openssl version; ssh -V; git --version                                       # as the first command of a step, once per queue
curl -s https://agent.buildkite.com/.well-known/openid-configuration | grep -o '"id_token_signing_alg_values_supported":[^]]*]'
# For each host below, run both TLS probes from the OpenSSL endpoint check.
```

| Host, 13 December 2026, both probes | Status |
| --- | --- |
| `buildkite.com`, `api.buildkite.com`, `graphql.buildkite.com` | `pq` |
| `agent-edge.buildkite.com` (default agent endpoint from 3.122.0), `agent.buildkite.com` (older agents, OIDC issuer) | `pq` |
| `buildkiteartifacts.com` (managed artifact storage) | `pq` |
| `packages.buildkite.com`, `download.buildkite.com`, `apt.buildkite.com`, `yum.buildkite.com` | `pq` |
| `webhook.buildkite.com`, `analytics-api.buildkite.com`, `badge.buildkite.com` | `pq` |

| Item | Status, 13 December 2026 |
| --- | --- |
| Agent 3.100.1 and later, all of 4.x | `pq` client by build. 4.19.0 (11 December 2026) has `go 1.27.3` in its `go.mod` and is compiled with Go 1.27.4. Confirm with the `go version -m` line. |
| Agent 3.100.0 and older | `classical` `[inferred]`. The `go.mod` is below Go 1.24, which turns the hybrid off even on a newer toolchain. See [go.md](go.md). |
| Job commands on self-hosted agents | Decided by the agent host's OS or the step's container image. See [openssl.md](openssl.md) and [openssh.md](openssh.md). |
| Hosted agents, default Linux image | Ubuntu 22.04 per the docs, so OpenSSL 3.0.2 and OpenSSH 8.9. `classical` for job commands `[inferred]`. |
| Hosted agents, macOS | `unknown`. Run the first-command check in a step. |
| Checkout on hosted agents | GitHub uses short-lived tokens over HTTPS, which is classical on GitHub's side. See [github.md](github.md). Other providers use an SSH key held in a Buildkite secret (`checkout.ssh_secret`). |
| Checkout on self-hosted agents | The repository URL and the agent host's Git and OpenSSH decide. |
| OIDC tokens | `RS256` only. The JWKS holds one RSA key. Bucket `auth-cert`. Owner Buildkite. See [jwt-jose.md](jwt-jose.md). |
| Signed pipelines | `classical`. Keys are `ES512` (default from 4.18.0), `PS512` or `EdDSA` (default before 4.18.0). KMS keys are ECDSA, or RSA on GCP. No post-quantum algorithm exists. Bucket `auth-cert`. |

## Fix

1. `remote` Agents at 3.100.0 or older: upgrade the agent package on each host, or raise the `buildkite/agent` image tag or the Elastic CI Stack version. Rollback: reinstall the previous version.
2. `os` Agent hosts with OpenSSL below 3.5 or OpenSSH below 9.9. The engineer runs this: [openssl.md](openssl.md) fix 2 and [openssh.md](openssh.md) fix 1. For steps that run in containers, raise the base image as in [openssl.md](openssl.md) fix 3.
3. `remote` Hosted agents: build a custom agent image on a base with OpenSSL 3.5+ and OpenSSH 9.9+ and assign it to the queue. Rollback: switch the queue back to the default image.
4. `local` Checkout from GitHub over HTTPS stays classical on any client. On self-hosted agents, set the pipeline's repository URL to the SSH form once [openssh.md](openssh.md) passes on the agent host.
5. `key` Signed pipelines on an `EdDSA` key: Buildkite's docs say to avoid `EdDSA` for new keys and to use `ES512`, or `PS512` at 3072 bits or more. This is still classical. Generate with `buildkite-agent tool keygen --alg ES512 --key-id <new-id>`, add the new keys to the existing key sets, switch `signing-jwks-key-id`, re-sign, then remove the old public key from verifying agents and restart them. Rollback: keep the old public key in the verification set until pipelines signed with the new key verify.
6. `remote` OIDC tokens: no fix. Record them as `classical` with Buildkite as owner.

## Verify

Rerun `buildkite-agent --version` on every host and the first-command check in a step on every queue. Rerun the endpoint check per host. For SSH checkout, a job passes when `ssh -v` prints `mlkem768x25519-sha256` or `sntrup761x25519-sha512`.

## Quiet failures

- The agent being hybrid says nothing about the job. `git`, `curl` and `ssh` in a step use the host's libraries, not Go.
- An `endpoint` override, `BUILDKITE_AGENT_ENDPOINT` or an HTTPS proxy re-originates TLS. The proxy's stack decides that hop.
- Customer-managed artifact storage leaves Buildkite's hosts. See [aws.md](aws.md), [gcp.md](gcp.md) and [azure.md](azure.md). Azure Blob Storage is classical.
- Plugins are cloned with Git when the job starts, from GitHub by default. That clone is classical over HTTPS. Owner GitHub.
- The `buildkite/agent` image and `agent-stack-k8s` pods carry their own OS. Check inside the container, not on the node.
- `verification-failure-behavior=warn` lets a step with a bad signature run. The default is `block`.

## Sources

- https://buildkite.com/docs/agent/self-hosted/security/network-requirements
- https://buildkite.com/docs/agent/self-hosted/security/signed-pipelines
- https://buildkite.com/docs/pipelines/security/oidc
- https://agent.buildkite.com/.well-known/openid-configuration
- https://buildkite.com/docs/agent/buildkite-hosted/linux
- https://buildkite.com/docs/agent/buildkite-hosted/code-access
- https://github.com/buildkite/agent/releases/tag/v4.19.0
- https://github.com/buildkite/agent/blob/v4.19.0/go.mod
- https://github.com/buildkite/agent/blob/v4.19.0/.buildkite/Dockerfile-compile
- https://github.com/buildkite/agent/blob/v3.100.1/go.mod
- https://github.com/buildkite/agent/blob/v3.100.0/go.mod
- https://launchpad.net/ubuntu/+source/openssl
