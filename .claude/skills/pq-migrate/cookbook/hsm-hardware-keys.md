# HSMs and hardware keys

As of: 2026-12-08
Bucket: signing-root

Every key that already lives in a hardware token, TPM or HSM is RSA or elliptic curve, and the hardware decides what can replace it. Network HSMs from Thales, Entrust and AWS gained ML-DSA through firmware or client updates. Security keys cannot be upgraded in place: YubiKey firmware is fixed at manufacture, and no shipping YubiKey, Nitrokey or SoloKeys model does ML-DSA or ML-KEM.

## Detect

- `ykman`, `yubico-piv-tool`, `libykcs11`, `sk-ssh-ed25519@openssh.com` or `sk-ecdsa-sha2-nistp256@openssh.com` keys, `gpg --card-status`
- `pkcs11-tool`, PKCS#11 modules: `libCryptoki2.so` (Luna), `libcknfast.so` (nShield), `libcs_pkcs11_R3.so` (Utimaco), `libcloudhsm_pkcs11.so` (CloudHSM)
- `tpm2_getcap`, `/dev/tpmrm0`, `tpm2-pkcs11`
- Swift: `SecureEnclave.P256`, `kSecAttrTokenIDSecureEnclave`
- Infrastructure code: `aws_cloudhsm_v2_cluster`, `azurerm_key_vault_managed_hardware_security_module`, Cloud KMS `protection_level = "HSM"`

## Check

```bash
ykman info | grep -iE 'Device type|Firmware'                 # fixed at manufacture
ykman piv info | grep -iE '^Slot|key type'                    # algorithm per PIV slot
gpg --card-status 2>/dev/null | grep -iE 'Version|Key attributes'   # OpenPGP card applet
ssh-add -L 2>/dev/null | cut -d' ' -f1 | sort | uniq -c        # sk- types are FIDO2 keys, always classical
pkcs11-tool --module <module.so> --list-mechanisms | grep -iE 'ML[-_]?DSA|ML[-_]?KEM|SLH'   # OpenSC 0.27+ names them
pkcs11-tool --module <module.so> --list-objects --type pubkey | grep -iE 'Public Key Object|label'
tpm2_getcap properties-fixed | grep -A2 -E 'TPM2_PT_REVISION|TPM2_PT_MANUFACTURER'   # library spec revision
tpm2_getcap algorithms | grep -iE 'mlkem|mldsa'                # tpm2-tools 5.8 has no names for them yet
grep -rnE 'SecureEnclave\.(P256|MLKEM|MLDSA)' --include='*.swift' . | cut -d: -f1,2
```

| Hardware | Post-quantum status |
| --- | --- |
| YubiKey 5, all firmware | None. 5.7+ adds RSA-3072/4096, Ed25519, X25519 to PIV. A PQC YubiKey (ML-DSA, ML-KEM) is in public beta from 3 Nov 2026, "not production use". |
| Nitrokey 3, SoloKeys | None. Nitrokey says FIDO and OpenPGP card have no PQC standard yet. Nothing found for SoloKeys. |
| TPM 2.0 | Library spec version 185 (published March 2026) defines ML-KEM and ML-DSA. tpm2-tss and tpm2-tools have no ML-KEM or ML-DSA types yet. No shipping PC TPM confirmed. |
| Apple Secure Enclave | `SecureEnclave.MLKEM768`, `MLKEM1024`, `MLDSA65`, `MLDSA87` from iOS 26 and macOS 26. Code that names only `P256` is `classical`. |
| Thales Luna 7 | ML-KEM and ML-DSA from firmware 7.9.0 with Client 10.9.0. Wrapping those keys from 7.9.1. |
| Entrust nShield 5 | ML-DSA from firmware 13.7. ML-KEM and SLH-DSA from 13.8. PKCS#11 ML-DSA in Security World 13.9. The `PostQuantum` feature must be on. |
| Utimaco u.trust GP Se-Series | ML-KEM and ML-DSA through the Quantum Protect firmware package. |
| AWS CloudHSM | ML-DSA from Client SDK 5.18.0. FIPS mode on `hsm2m.medium` from 1 Sep 2026. No ML-KEM found. |
| Azure Managed HSM | RSA, EC and AES only. Owner `vendor`. |
| Google Cloud HSM | Cloud KMS lists its ML-DSA and SLH-DSA algorithms for the software protection level only. See [gcp-kms.md](gcp-kms.md). |

`pq`: an ML-DSA or ML-KEM key in use on the device. `classical`: only RSA or EC keys, owner `you` when the hardware above supports post-quantum, `vendor` when it does not.

## Fix

1. `key` Decryption keys on hardware (PIV slot 9D, OpenPGP encryption subkey, `age-plugin-yubikey`) are exposed to recorded-traffic attacks. Move those uses to software post-quantum recipients with [age.md](age.md) until post-quantum tokens ship `[inferred]`.
2. `remote` HSM firmware and client: Luna 7.9.1 and Client 10.9.1, nShield 13.8.3 with `PostQuantum` enabled, CloudHSM Client SDK 5.18.0. Firmware downgrades are often impossible. Take and test a backup first and stage on one partition or cluster member.
3. `key` Signing roots (CAs, release signing): create a new ML-DSA key in the upgraded HSM, then cross-sign or dual-sign. Follow [private-pki-mtls.md](private-pki-mtls.md) and [release-signing.md](release-signing.md).
4. `local` Apple code: add an ML-DSA or ML-KEM Secure Enclave path behind `if #available(iOS 26, macOS 26, *)` and keep P256 for older systems. Show the diff.
5. Security keys and TPMs: budget a hardware refresh. Nothing on the device can be changed. FIDO2 relying-party steps are in [webauthn-passkeys.md](webauthn-passkeys.md).

## Verify

Rerun `--list-mechanisms` and `--list-objects` for each HSM and confirm the new key's type. Sign and verify one test message with it.

## Quiet failures

- New firmware behind an old client library or PKCS#11 module, FIPS mode, partition policy or an off feature flag. The mechanisms stay hidden.
- ML-DSA keys and signatures are kilobytes. Old object size limits and database columns break `[inferred]`.

## Sources

- https://www.yubico.com/pqc-beta-program/
- https://docs.yubico.com/hardware/yubikey/yk-tech-manual/yk5-firmware-5.7.html
- https://support.yubico.com/s/article/YubiKey-firmware-is-not-upgradable
- https://github.com/Nitrokey/nitrokey-3-firmware/issues/556
- https://trustedcomputinggroup.org/wp-content/uploads/Trusted-Platform-Module-2.0-Library-Part-0-Introduction_Version-185_pub.pdf
- https://github.com/tpm2-software/tpm2-tss/blob/master/include/tss2/tss2_tpm2_types.h
- https://developer.apple.com/documentation/cryptokit/secureenclave
- https://thalesdocs.com/gphsm/luna/7/docs/network/Content/CRN/Luna/firmware/7-9-0.htm
- https://www.thalesdocs.com/gphsm/luna/7/docs/pci/Content/CRN/Luna/firmware/7-9-1.htm
- https://nshielddocs.entrust.com/release-notes/nshield-security-world-v13-9-0-release-notes.html
- https://nshielddocs.entrust.com/release-notes/nshield-security-world-v13-9-3-release-notes.html
- https://utimaco.com/data-protection/gp-hsm/application-package/quantum-protect
- https://docs.aws.amazon.com/cloudhsm/latest/userguide/client-version-previous.html
- https://docs.aws.amazon.com/cloudhsm/latest/userguide/cloudhsm_cli-key-generate-asymmetric-pair-mldsa.html
- https://learn.microsoft.com/en-us/azure/key-vault/managed-hsm/about-keys
- https://docs.cloud.google.com/kms/docs/algorithms
- https://github.com/OpenSC/OpenSC/blob/master/NEWS
