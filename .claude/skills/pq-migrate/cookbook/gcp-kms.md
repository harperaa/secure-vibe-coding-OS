# Google Cloud KMS

As of: 2026-12-07
Bucket: signing-root

Cloud KMS has ML-DSA and SLH-DSA signing keys (generally available). KEM keys (ML-KEM-768, ML-KEM-1024 and X-Wing) use the purpose `KEY_ENCAPSULATION` and are still in preview, as is post-quantum key import. Symmetric KMS keys are not exposed.

## Detect

- `gcloud --version`, or `google_kms_*` resources in Terraform.

## Check

```bash
gcloud kms keyrings list --location <location> --format='value(name)'
gcloud kms keys list --location <location> --keyring <keyring> --format='table(name,purpose,versionTemplate.algorithm)'
grep -rnE 'google_kms_crypto_key|algorithm *=' --include='*.tf' .
```

- `classical`: purpose `ASYMMETRIC_SIGN` or `ASYMMETRIC_DECRYPT` with an `RSA_*` or `EC_*` algorithm.
- `pq`: an algorithm name containing `ML_DSA`, `SLH_DSA`, `ML_KEM` or `KEM_XWING`.
- Not a finding: `ENCRYPT_DECRYPT` symmetric keys.
- `unknown`: no credentials. Fall back to the Terraform.

## Fix

1. `key` Create a new key version or a new key with a post-quantum algorithm. Confirm the exact algorithm names with `gcloud kms keys create --help` before running anything.
2. `local` Update the Terraform to match and show the diff. The user applies it.
3. `key` Move signers to the new key and publish the new public key to verifiers before retiring the old one. For release signing, follow the dual-signing steps in [release-signing.md](release-signing.md).
4. `key` Data wrapped with RSA or EC decrypt keys: re-wrap with an ML-KEM key or a symmetric KMS key, and rotate secrets whose old ciphertext could have been copied.

## Verify

```bash
gcloud kms keys versions list --location <location> --keyring <keyring> --key <key> --format='table(name,algorithm,state)'
```

## Quiet failures

- Post-quantum algorithms are offered at the `SOFTWARE` protection level only. Cloud HSM keys cannot be ML-DSA or SLH-DSA today. See [hsm-hardware-keys.md](hsm-hardware-keys.md).
- The TLS connection from your client library to the KMS endpoint. That follows the runtime's TLS, see the runtime cookbooks.
- Keys created by other Google services on your behalf (CMEK) that you never listed.

## Sources

- https://docs.cloud.google.com/kms/docs/algorithms
- https://docs.cloud.google.com/kms/docs/release-notes
- https://cloud.google.com/blog/products/identity-security/future-proofing-data-integrity-quantum-safe-digital-signatures-in-cloud-kms
