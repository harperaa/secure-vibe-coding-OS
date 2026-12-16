# SOPS, Sealed Secrets, git-crypt

As of: 2026-12-07
Bucket: key-exchange

These tools encrypt the data with a symmetric key, then wrap that key to something asymmetric: an age recipient, a PGP key, an RSA key, or a cloud KMS key. The wrapping is the exposed part, and the ciphertext lives in git.

## Detect

- `.sops.yaml`, `kind: SealedSecret`, or `git-crypt` in a repo.

## Check

```bash
sops --version
grep -nE 'age:|pgp:|kms:|gcp_kms:|azure_keyvault:|hc_vault' .sops.yaml
grep -rlE 'kind: SealedSecret' . | head
git-crypt status 2>/dev/null | head -3
```

- `pq`: the data key is wrapped only to `age1pq1` recipients, or only to a cloud KMS symmetric key reached over post-quantum TLS.
- `classical`: `age1` recipients, any `pgp:` fingerprint, Sealed Secrets (RSA), or git-crypt with GPG users.

## Fix

1. `key` SOPS with age: SOPS 3.12.0 and later accept hybrid post-quantum age recipients. Upgrade SOPS, create recipients with [age.md](age.md#fix), replace the `age:` entries in `.sops.yaml`, then run `sops updatekeys <file>` for each file. With Flux, the cluster needs kustomize-controller 1.9.0 or later to decrypt them `[reported]`.
2. `key` SOPS with PGP: move to age post-quantum recipients or a cloud KMS key. See [gpg.md](gpg.md).
3. `key` Sealed Secrets: its RSA wrapping has no post-quantum option `[inferred]`. Move those secrets to SOPS with post-quantum recipients or to an external secrets operator backed by a cloud KMS.
4. `key` git-crypt: it wraps to GPG keys. Same answer as PGP.
5. **Rotate, do not just re-wrap.** Old ciphertext stays in git history. If the repo was ever public or copied, issue new secrets.

## Verify

```bash
sops -d <file> >/dev/null && echo ok
grep -nE 'age1[a-z0-9]{58}\b|pgp:' .sops.yaml     # must print nothing
```

## Quiet failures

- `.sops.yaml` updated and the files never re-keyed. Each file carries its own recipient list.
- A KMS key that is fine while the SDK's TLS to the KMS endpoint is classical. See [aws.md](aws.md) and [gcp-kms.md](gcp-kms.md).

## Sources

- https://pkg.go.dev/filippo.io/age@v1.3.2
- https://github.com/getsops/sops/blob/main/CHANGELOG.md
