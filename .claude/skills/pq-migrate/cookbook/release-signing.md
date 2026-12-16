# Release and update signing

As of: 2026-12-07
Bucket: signing-root

The most urgent signing work is any public key baked into software you have already shipped. An updater that trusts one hard-coded Ed25519 or ECDSA key can only be fixed by shipping a new key while the old one is still trusted. That step has a deadline. The rest does not.

## Detect

- Updater frameworks: `electron-updater`, Sparkle (`SUPublicEDKey`), the Tauri updater, `minisign`, `go-selfupdate`.
- A public key embedded in source: `ssh-ed25519 AAAA`, a PEM public key, a base64 key constant near the word `verify`.

## Check

```bash
grep -rnE 'electron-updater|autoUpdater|SUPublicEDKey|tauri-plugin-updater|minisign|selfupdate' . --include='*' -I | grep -v node_modules | cut -d: -f1,2
grep -rnE 'BEGIN PUBLIC KEY|ssh-ed25519 AAAA|ed25519\.Verify|verify\(.*signature' . -I | grep -v node_modules | cut -d: -f1,2
```

- `classical`: the client verifies one signature with an RSA, ECDSA or Ed25519 key.
- `pq`: the shipped client holds an ML-DSA public key and the release pipeline produces an ML-DSA signature.
- Record how long old clients stay in the field. That number sets the schedule.

## Fix

1. `key` Generate an ML-DSA-65 release key in an HSM or a cloud KMS. AWS KMS has `ML_DSA_65`, see [aws.md](aws.md). Google Cloud KMS has ML-DSA, see [gcp-kms.md](gcp-kms.md).
2. `local` Ship a client that holds both public keys and accepts either signature. Do this in the next release, even before you sign with the new key. Show the diff.
3. `local` Publish both signatures with every release. Update the release pipeline.
4. `local` Once telemetry shows old clients are gone, require both signatures. Later, require ML-DSA alone.

ML-DSA is available in Go 1.27, in `node:crypto` from Node 24.6.0, and in Python `cryptography` 48 or later.

Framework-specific updaters (Sparkle, Tauri, Electron) sign with their own key formats. Check whether your version supports a second key or a post-quantum algorithm before designing around it `[inferred]`.

## Verify

Run the updater's verification against a release signed only with the new key. It must pass on the new client and fail on a tampered artifact.

## Quiet failures

- A client that accepts either signature forever. That is no stronger than the classical key alone. The "require both" step is what adds protection.
- The update manifest or version feed, which is often signed or fetched separately from the binary.
- The install script users pipe from `curl`. It has no signature at all.
- Android apps. Android 17 adds a hybrid APK signature scheme that pairs a classical key with ML-DSA. It needs a new classical key, because the old one cannot be reused. Apps on Play App Signing wait for Google Play to offer it. See [android.md](android.md).

## Sources

- https://developer.android.com/about/versions/17/features
- https://aws.amazon.com/de/blogs/security/how-to-create-post-quantum-signatures-using-aws-kms-and-ml-dsa/
- https://blog.trailofbits.com/2026/06/30/shipping-post-quantum-cryptography-to-python/
