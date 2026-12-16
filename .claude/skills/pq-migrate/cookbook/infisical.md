# Infisical: cloud, self-hosted, CLI, SDKs

As of: 2026-12-08
Bucket: key-exchange

Infisical Cloud in the US and EU negotiated `X25519MLKEM768` on 8 December 2026, so the wire is `pq` where the client offers the hybrid. Secrets are stored with AES-256-GCM under per-project keys, which is symmetric and not exposed. On self-hosted Infisical the proxy or load balancer in front of it decides the key exchange, so the owner is `you`.

## Detect

- CLI: `infisical` on `PATH`. A `.infisical.json` project file. `infisical run --` in scripts and Dockerfiles.
- SDKs: npm `@infisical/sdk`, PyPI `infisicalsdk` (legacy `infisical-python`), Go `github.com/infisical/go-sdk`, Java `com.infisical:sdk`, .NET `Infisical.Sdk`. CRD `InfisicalSecret` (`secrets.infisical.com`). Action `Infisical/secrets-action`.
- Self-hosted: image `infisical/infisical`, Helm chart `infisical-standalone`, env names `ENCRYPTION_KEY`, `AUTH_SECRET`, `SITE_URL`, `DB_CONNECTION_URI`.
- Env var names: `INFISICAL_TOKEN`, `INFISICAL_API_URL`, `INFISICAL_UNIVERSAL_AUTH_CLIENT_ID`, `INFISICAL_UNIVERSAL_AUTH_CLIENT_SECRET`. Report names only.

## Check

Uses the endpoint and client checks from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
for h in app.infisical.com us.infisical.com eu.infisical.com <self-host>; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key' | head -1; done
infisical --version; go version -m "$(command -v infisical)" | grep -E 'go1|tlsmlkem'
grep -rnoE 'infisical\.com|INFISICAL_[A-Z_]+|@infisical/sdk|infisicalsdk|infisical/go-sdk|kind: *InfisicalSecret' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
```

| Host or part | Status, 8 December 2026 |
| --- | --- |
| `app.infisical.com`, `us.infisical.com`, `eu.infisical.com`, `infisical.com` | `pq`. Both probes. |
| `infisical` CLI v0.45.19 | `pq` client `[inferred]`. `go 1.26.11` in `go.mod`, no `CurvePreferences` set in source. |
| SDKs | Your runtime decides: Node.js, Python's OpenSSL, Go toolchain, Java, .NET. See the runtime cookbooks. |
| Self-hosted image | Node 26 in the image. The TLS terminator in front of it decides what clients get. Owner `you`. |
| Secrets at rest | AES-256-GCM. Root key from `ENCRYPTION_KEY` or an HSM, optional AWS or GCP KMS for project keys. Symmetric, not exposed. |
| KMS sign keys | `RSA_4096` and `ECC_NIST_*` are `classical`. `ML_DSA_44/65/87` exist on Enterprise. |
| Legacy end-to-end projects | Older projects wrapped keys per member with NaCl box (X25519) `[reported]`. Infisical has since removed end-to-end mode. |

## Fix

1. `remote` Self-hosted: offer `X25519MLKEM768` on the ingress or load balancer. nginx on OpenSSL 3.5: `ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1:secp384r1;`. AWS ALB: policy `ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09`. Rollback: restore the old curve line or policy. See [nginx.md](nginx.md), [aws.md](aws.md).
2. `local` Pin SDK runtimes to hybrid-capable versions: Node.js 24.5 or 22.20, Go 1.24, Python on OpenSSL 3.5. Show the diff. See [nodejs.md](nodejs.md), [go.md](go.md), [python.md](python.md).
3. `key` KMS signing: create `ML_DSA_65` keys next to `RSA_4096` and `ECC_NIST_*` keys and move verifiers across. Infisical PKI also offers ML-DSA CAs, see [private-pki-mtls.md](private-pki-mtls.md).
4. `remote` Self-hosted links to Postgres and Redis carry secrets. Use `sslmode=verify-full` and `rediss://`, and check both with [postgresql.md](postgresql.md) and [redis.md](redis.md).

## Verify

Rerun the host loop. Self-hosted passes when both probes print `Negotiated TLS1.3 group: X25519MLKEM768`. Run the client check for each SDK runtime.

## Quiet failures

- Secrets synced on to HashiCorp Vault or AWS Secrets Manager: see [vault.md](vault.md) and [aws.md](aws.md).
- `SITE_URL` on `http://` behind a proxy that also speaks plain HTTP to clients.
- The Infisical Gateway and Relay carry their own tunnels to private resources. Check them on their own `[inferred]`.
- Service tokens in the old four-part format (`st.<id>.<secret>.<key>`) belong to legacy projects `[reported]`. Rotate them.

## Sources

- https://infisical.com/docs/internals/security
- https://infisical.com/docs/self-hosting/guides/production-hardening
- https://infisical.com/docs/documentation/platform/kms/keys
- https://infisical.com/blog/post-quantum-cryptography-migration
- https://github.com/Infisical/cli/blob/main/go.mod
- https://github.com/Infisical/infisical/blob/main/Dockerfile.standalone-infisical
