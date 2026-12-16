# Doppler: CLI, API, integrations

As of: 2026-12-08
Bucket: key-exchange

Every Doppler host tested negotiated `X25519MLKEM768` on 8 December 2026. Doppler says the CLI offers it from 3.72.1. Secrets are stored with AES-256-GCM under per-workplace keys wrapped by an HSM-backed key in GCP KMS. That is symmetric and not exposed. What you own is the CLI version, the runtime behind any SDK, and anything that receives secrets from Doppler.

## Detect

- CLI: `doppler` on `PATH`. A `doppler.yaml` setup file in the repo. `doppler run --` in scripts, Procfiles and Dockerfiles. Image `dopplerhq/cli`.
- Config in `~/.doppler/.doppler.yaml` and fallback files in `~/.doppler/fallback/`. Both hold secrets or tokens. Never read them.
- SDKs and integrations: npm `@dopplerhq/node-sdk`, PyPI `doppler-sdk`, CRD `DopplerSecret` (`secrets.doppler.com`), Terraform provider `DopplerHQ/doppler`, actions `dopplerhq/cli-action` and `dopplerhq/secrets-fetch-action`.
- Env var names: `DOPPLER_TOKEN`, `DOPPLER_PROJECT`, `DOPPLER_CONFIG`. Tokens start `dp.st.`, `dp.sa.`, `dp.ct.`, `dp.pt.`. Report names only.

## Check

Uses the endpoint and client checks from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
for h in api.doppler.com dashboard.doppler.com cli.doppler.com share.doppler.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key' | head -1; done
doppler --version; go version -m "$(command -v doppler)" | grep -E 'go1|tlsmlkem'     # 3.72.1+ is built with Go 1.24 or later
grep -rnoE 'doppler run|DOPPLER_[A-Z_]+|dopplerhq/|kind: *DopplerSecret' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
```

| Host or part | Status, 8 December 2026 |
| --- | --- |
| `api.doppler.com`, `dashboard.doppler.com`, `cli.doppler.com`, `share.doppler.com`, `packages.doppler.com` | `pq`. Both probes. Served through Cloudflare. |
| `doppler` CLI 3.72.1 to 3.77.1 | `pq` client. Go 1.24 from 3.72.1. Older releases are `classical`. Owner `you`. |
| SDKs and the Kubernetes operator | Their runtime decides. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md). |
| Secrets at rest | AES-GCM with a 256-bit workplace key, wrapped by GCP KMS, optional customer KMS (EKM). The CLI fallback file is AES-256-GCM. Symmetric, not exposed. |
| Webhooks (`X-Doppler-Signature`) | HMAC-SHA256. Symmetric. Set a webhook secret or nothing is signed. |
| Integrations (sync to AWS, GCP, Vercel, GitHub and others) | Doppler is the TLS client. Its outbound stack is not published. `unknown`, owner `vendor`. |

## Fix

1. `local` Upgrade the CLI to 3.72.1 or later on laptops, CI images and the `dopplerhq/cli` tag. Show the diff. Remove any `GODEBUG=tlsmlkem=0`.
2. `local` Pin SDK and operator runtimes to hybrid-capable versions. See the runtime cookbooks.
3. `local` Where Doppler syncs secrets into another service, check that service's cookbook, for example [aws.md](aws.md), [vercel.md](vercel.md), [github.md](github.md). The secret's exposure is the weakest hop. HashiCorp Vault: see [vault.md](vault.md).
4. Record integration sync hops as `unknown`, owner `vendor`, until Doppler documents its outbound TLS. Ask Doppler support.
5. `key` Rotate service tokens used by CLI builds older than 3.72.1. Rollback: the old token stays valid until you revoke it.

## Verify

Rerun the host loop and `go version -m` on every `doppler` binary in use. Expect go1.24 or later and no `tlsmlkem=0`.

## Quiet failures

- `doppler run` hands secrets to the child as env vars. Whatever that process calls decides the next hop.
- Old `dopplerhq/cli:3` images pulled long ago and cached on runners.
- OIDC login (`doppler oidc login`) trusts your CI provider's signed token. Those tokens are classical. See [jwt-jose.md](jwt-jose.md).

## Sources

- https://docs.doppler.com/docs/security-fact-sheet
- https://www.doppler.com/platform/compliance
- https://docs.doppler.com/docs/webhooks
- https://github.com/DopplerHQ/cli/releases/tag/3.72.1
- https://github.com/DopplerHQ/cli/blob/master/go.mod
- https://github.com/DopplerHQ/cli/blob/master/pkg/crypto/aes.go
- https://docs.doppler.com/reference/auth-token-formats
