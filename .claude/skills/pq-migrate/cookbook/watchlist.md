# Watchlist

As of: 2026-12-07

Technologies where the engineer cannot migrate yet, or where the only action is to stay ready. Report each one found with its status and the one thing to do now. Recheck this file's sources often. This list changes faster than any cookbook.

## Public WebPKI certificates

- **Status:** Not yours to migrate. Chrome has no plan to add X.509 certificates with post-quantum signatures to its root store. It backs Merkle Tree Certificates, with bootstrapping planned for Q1 2027. Let's Encrypt is on the same path.
- **Check:** `openssl s_client -connect <host>:443 -showcerts </dev/null 2>/dev/null | grep -E 'Public Key Algorithm|Signature Algorithm'` after piping each certificate through `openssl x509 -noout -text`.
- **Do now:** Keep issuance fully automated with ACME, short lifetimes and no pinning. The switch is then a client upgrade.
- **`[reported]`** Chrome is reported to stop trusting certificate authority keys that use ECDSA P-256 from 15 March 2027. If a certificate in your chain uses a P-256 CA key, ask your CA for its plan now.
- **Sources:** https://security.googleblog.com/2026/02/cultivating-robust-and-efficient.html?m=1 and https://letsencrypt.org/2026/06/03/pq-certs.html

## Git commit and tag signing

- **Status:** OpenSSH 10.6 (6 October 2026) enables the composite `ssh-mldsa44-ed25519` key type. macOS still ships 10.3 without it. `[reported]` GitHub does not accept the type yet.
- **Check:** `git config --get gpg.format; git config --get user.signingkey; ssh -Q key | grep -i mldsa`
- **Do now:** Keep Ed25519 until `ssh -Q key` lists the new type and your Git host accepts it. Rely on hosted audit logs for history.
- **Sources:** https://www.openssh.org/releasenotes.html and https://datatracker.ietf.org/doc/draft-ietf-sshm-composite-sigs/00/

## Windows Authenticode

- **Status:** Microsoft says Windows signing moves to post-quantum in 2027. ML-DSA is available in CNG.
- **Do now:** Remove certificate-authority pinning and hard-coded signing assumptions from installers and updaters.
- **Source:** https://support.microsoft.com/help/5125813

## Firmware and secure boot

- **Status:** CNSA 2.0 requires LMS or XMSS, or ML-DSA-87. Keys burned into hardware cannot be changed later.
- **Do now:** Choose the algorithm before the next hardware purchase. LMS and XMSS are stateful, so the signing counter must live in an HSM.
- **Source:** https://media.defense.gov/2022/Sep/07/2003071836/-1/-1/0/CSI_CNSA_2.0_FAQ_.PDF

## Apple code signing, npm provenance, PyPI attestations

- **Status:** No public post-quantum timeline found.
- **Do now:** Nothing. Track vendor announcements.

## Disk and database encryption

- **Status:** LUKS, FileVault, BitLocker, RDS and EBS encryption at rest are symmetric and not exposed. That covers stored data only. The connection to a database is a separate TLS handshake.
- **Do now:** Confirm the key-wrapping path uses a KMS, not an RSA key you manage yourself. `[reported]` LUKS volumes bound to Clevis and Tang unlock through ECDH, which is exposed.
- **Also not exposed:** backup tools that derive keys from a passphrase: restic, BorgBackup, rclone crypt, Kopia, Arq, Cryptomator password vaults.
- **Exposed:** backup services that wrap keys with RSA, such as Backblaze Computer Backup and Tarsnap. Pre-encrypt with age, see [age.md](age.md).
