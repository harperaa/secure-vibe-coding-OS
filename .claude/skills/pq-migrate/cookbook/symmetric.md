# AES and hash sizes

As of: 2026-12-07
Bucket: symmetric

Symmetric encryption and hashes are not broken. On paper, Grover's algorithm halves their effective strength: AES-128 to about 64 bits, AES-256 to 128. In practice the attack parallelizes poorly, and NIST expects AES-128 to remain secure for decades. AES-256 is still the right default, and CNSA 2.0 requires it. This is the cheapest bucket and the lowest priority. Do it when you touch the code.

## Detect

- `aes-128`, `AES128`, `A128GCM`, `A128KW` in code or config.

## Check

```bash
grep -rniE 'aes[-_]?128|A128(GCM|KW|CBC)' . -I | grep -vE 'node_modules|\.md:|\.lock:' | cut -d: -f1,2
grep -rniE '\b(md5|sha-?1)\b' . -I | grep -vE 'node_modules|\.md:|\.lock:' | cut -d: -f1,2 | head -20
```

- AES-128 is a compliance finding, not a break. Report it as `classical` only when the user must meet CNSA 2.0. Otherwise report it as low priority and say why.
- `pq`: AES-256, ChaCha20-Poly1305, SHA-256 or larger.
- MD5 and SHA-1 are a separate, older problem. Report them, and do not count them as post-quantum findings.

## Fix

1. `local` Change AES-128 to AES-256 where both ends are yours. Show the diff.
2. `key` Data already encrypted with AES-128 must be re-encrypted with a new key. Changing the config only affects new data.
3. Keep HMAC secrets at 256 bits or more.
4. SHA-256 is fine. Use SHA-384 or SHA-512 only where a mandate (CNSA 2.0) requires it.

## Verify

Rerun the Check. For TLS, the negotiated cipher shows in `openssl s_client` output as `TLS_AES_256_GCM_SHA384` or `TLS_CHACHA20_POLY1305_SHA256`.

## Quiet failures

- `TLS_AES_128_GCM_SHA256` negotiated in TLS 1.3 because the server prefers it.
- Disk and database encryption at rest (LUKS, FileVault, BitLocker, RDS, EBS) is symmetric. Confirm the key-wrapping path uses a KMS and not an RSA key you manage. `[reported]` BitLocker and `hdiutil` default to AES-128, which matters only for CNSA 2.0.
- "Encrypted at rest" says nothing about the connection. A database with symmetric storage encryption still has a classical TLS handshake until that is fixed.

## Sources

- https://media.defense.gov/2022/Sep/07/2003071836/-1/-1/0/CSI_CNSA_2.0_FAQ_.PDF
- https://csrc.nist.gov/projects/post-quantum-cryptography/faqs
