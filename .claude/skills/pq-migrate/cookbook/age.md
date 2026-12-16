# age, rage

As of: 2026-12-07
Bucket: key-exchange

Files encrypted to an `age1...` or `ssh-ed25519` recipient sit in repos and backups for years. That makes them the clearest target for recorded-now, decrypted-later attacks in most codebases. age 1.3.0 adds hybrid ML-KEM-768 + X25519 recipients. `[reported]` age 1.4.0 (1 December 2026) makes `age-keygen` post-quantum by default, warns on legacy keys, and needs updated hardware plugins.

## Detect

- `age --version`, `*.age` files, or `age1...` recipients in a repo.

## Check

```bash
age --version                                                       # 1.3.0+ required
grep -rnoE 'age1pq1[a-z0-9]{20}|age1[a-z0-9]{58}\b|ssh-(ed25519|rsa) AAAA' . --include='*' -I | cut -d: -f1-3 | cut -c1-120
```

- `pq`: every recipient of a file starts with `age1pq1`.
- `classical`: any `age1` (X25519) or `ssh-ed25519` / `ssh-rsa` recipient.
- Report recipients by file and line. Never print an identity (`AGE-SECRET-KEY-...`).

## Fix

All steps are `key`. Print the commands. The user runs them.

```bash
age-keygen -pq -o key-pq.txt                                        # new hybrid identity
age-keygen -y key-pq.txt > recipient-pq.txt                         # age1pq1... recipient, about 2,000 characters
age -d -i key-old.txt secrets.age | age -R recipient-pq.txt -o secrets.pq.age
```

1. Move every recipient of a file at once. age refuses to mix post-quantum and classical recipients in one file, because the classical one would undo the protection.
2. `local` After the user confirms the new files decrypt, update recipient lists and references in the repo. Show the diff.
3. **Rotate, do not just re-wrap.** If the old ciphertext could have been copied (a public repo, a leaked backup, a shared drive), treat the secret itself as exposed and issue a new one.

## Verify

```bash
age -d -i key-pq.txt secrets.pq.age >/dev/null && echo ok
```

Then rerun the Check. No classical recipients should remain.

## Quiet failures

- Old ciphertext left in git history. Re-encrypting the current file does not remove the copies in history.
- A plugin recipient (YubiKey, TPM) that is still classical.
- The identity file stored next to the secrets it protects.

## Sources

- https://pkg.go.dev/filippo.io/age@v1.3.2
- https://github.com/FiloSottile/age/releases
