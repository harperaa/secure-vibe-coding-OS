# Sigstore, cosign, container signing

As of: 2026-12-07
Bucket: signing-root

Sigstore's clients are becoming algorithm-agile, and ML-DSA and LMS have been prototyped in Go. The public-good instance (Fulcio, Rekor) still signs with ECDSA. No released cosign signs with ML-DSA yet, and ML-DSA keys in a KMS are listed as future work. This is a readiness cookbook, not a migration.

## Detect

- `cosign version`, `cosign sign` or `cosign verify` in CI files, or admission policies that verify image signatures.

## Check

```bash
cosign version 2>&1 | grep -i gitversion
grep -rnE 'cosign (sign|verify)|--key|--signing-algorithm|sigstore' .github .gitlab-ci.yml Makefile 2>/dev/null | cut -d: -f1,2
```

- `classical`: every cosign signature today. Keyless signing uses ECDSA, and `--key` accepts ECDSA, RSA or Ed25519.
- `pq`: not reachable with released cosign. Report the finding and the tracking issue.

## Fix

1. `local` Pin images by `@sha256:` digest wherever they are pulled. A digest pin does not depend on a signature algorithm.
2. `local` Make verifier policy algorithm-aware. Where your cosign version supports `--signing-algorithm`, set it explicitly instead of relying on the default, so the later switch is a config change.
3. `key` If an internal artifact needs an ML-DSA signature today, sign it with the KMS directly and verify it in your own tooling. See [release-signing.md](release-signing.md).
4. Remove Docker Content Trust. `[reported]` Docker's Notary service is being retired.
5. Watch Fulcio, Rekor and the cosign tracking issue for ML-DSA support.

## Verify

```bash
cosign verify --key <key> <image>              # must pass, and must fail for a tampered image
grep -rnE 'image: *[^@ ]+$' . -I | cut -d: -f1,2   # images not pinned by digest
```

## Quiet failures

- The admission controller verifies signatures, and nothing checks which algorithm made them.
- Signatures are not exposed to recorded-traffic attacks. This is second priority, after key exchange.

## Sources

- https://blog.trailofbits.com/2026/01/29/building-cryptographic-agility-into-sigstore/
- https://github.com/sigstore/cosign/issues/5269
- https://aws.amazon.com/de/blogs/security/how-to-create-post-quantum-signatures-using-aws-kms-and-ml-dsa/
