# OpenSSH, SSH servers, Git over SSH

As of: 2026-12-09
Bucket: key-exchange

Current OpenSSH already negotiates hybrid post-quantum key exchange. The work is finding old clients, pinned configs, and servers that are not OpenSSH.

| Version | What changed |
| --- | --- |
| 9.0 | Hybrid `sntrup761x25519-sha512@openssh.com` becomes the default key exchange |
| 9.9 | Adds `mlkem768x25519-sha256` and the `sntrup761x25519-sha512` alias |
| 10.0 | `mlkem768x25519-sha256` becomes the default |
| 10.1 | Client warns when a connection is not post-quantum (`WarnWeakCrypto`) |
| 10.6 | Enables the composite post-quantum key type `ssh-mldsa44-ed25519` for host and user keys (CA support added in 10.6p2) |

## Detect

- `ssh -V` for the client version.
- `KexAlgorithms` lines in `~/.ssh/config`, `/etc/ssh/ssh_config*`, `/etc/ssh/crypto.conf` (macOS) and `/etc/ssh/sshd_config*`. `ssh -G <host>` shows the result after every `Include`.
- Hosts to test: the ones the user names, plus in-scope SSH remote hosts. Extract hostnames locally and omit userinfo, paths and query strings.

## Check

```bash
ssh -Q kex | grep -E 'mlkem|sntrup'            # empty = client cannot do PQ key exchange
ssh -G <host> | grep -i '^kexalgorithms'        # effective order for that host, pins included
ssh -v -o BatchMode=yes -o PreferredAuthentications=none -o ConnectTimeout=5 <host> exit 2>&1 | grep 'kex: algorithm'
sudo sshd -T | grep -i '^kexalgorithms'         # ENGINEER-RUN (needs root, on a server you own)
ssh -Q key | grep -i mldsa                      # does this build have PQ signature keys yet?
```

- `pq`: `mlkem768x25519-sha256`, `sntrup761x25519-sha512`, `sntrup761x25519-sha512@openssh.com`.
- `classical`: `curve25519-sha256`, `ecdh-sha2-*`, `diffie-hellman-*`.
- `unknown`: no connection. Key exchange finishes before login, so the line prints even when authentication fails.

## Fix

1. `os` Client below 9.9. The engineer runs this: upgrade OpenSSH with the system package manager, or on macOS update the OS. Rollback: the previous package version. Never replace the system `ssh` binary with a source build. Versions 9.0 to 9.8 only have `sntrup761`, which GitLab and Bitbucket refuse (checked 8 December 2026). Versions 8.5 to 8.9 list sntrup after the classical methods, so they negotiate curve25519 even with GitHub.
2. `local` Pinned `KexAlgorithms` in a client config: delete the line, or put the PQ algorithms first. Show the diff.
3. `local` macOS system default. `/etc/ssh/crypto/apple.conf` puts `ecdh-sha2-nistp256` ahead of the post-quantum algorithms, so the client negotiates classical key exchange even on OpenSSH 10. Observed on Darwin 25.6 with OpenSSH 10.3. Do not edit the system file. Override it in `~/.ssh/config`, which is read first. Show the line, back up the file (`cp ~/.ssh/config ~/.ssh/config.bak-pq`), and add it only after the user confirms. Rollback: restore the backup:
   ```
   Host *
     KexAlgorithms ^mlkem768x25519-sha256,sntrup761x25519-sha512
   ```
   The `^` puts these at the head of the built-in default list and keeps the classical fallbacks after them.
4. `os` Server you own. The engineer runs this: write `/etc/ssh/sshd_config.d/pq.conf`, run `sshd -t`, then reload. Keep a second session open while you do it. Rollback: delete `pq.conf`, run `sshd -t`, reload.
   ```
   KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512,sntrup761x25519-sha512@openssh.com,curve25519-sha256
   ```
   Drop `curve25519-sha256` only once every client is on 9.0 or later.
5. `remote` Server that is not OpenSSH (Dropbear, libssh, Apache MINA SSHD in Gerrit, Go `x/crypto/ssh` below v0.38.0, appliance SSH): upgrade the product or ask the vendor for a date. Record it as `classical` with an owner.
6. `key` Host, user and CA keys: OpenSSH 10.6 enables `ssh-mldsa44-ed25519` (10.6p2 for CA keys). Rotate once `ssh -Q key` lists it on both ends and your Git host accepts it. Keys made with the experimental type in 10.4 or 10.5 must be regenerated. For an SSH certificate authority (10.6p2+ on both ends), add the new CA beside the old one, reissue certificates, then retire the old CA. `[reported]` GitHub does not accept the type yet. macOS still ships 10.3, which has no post-quantum key type.
7. `local` macOS, for post-quantum user keys: `brew install openssh` (10.6p2 on 9 December 2026) installs `ssh`, `ssh-keygen` and `ssh-agent` in `/opt/homebrew/bin` next to Apple's `/usr/bin/ssh`, which stays untouched. With `/opt/homebrew/bin` ahead of `/usr/bin` on `PATH`, `ssh` and Git over SSH use it. Rollback: `brew uninstall openssh`. Homebrew's `ssh` rejects Apple-only options such as `UseKeychain` unless `~/.ssh/config` starts with `IgnoreUnknown UseKeychain`. The launchd `ssh-agent` behind `SSH_AUTH_SOCK` is still Apple's 10.3 and may not load `ssh-mldsa44-ed25519` keys `[inferred]`, so do not rely on `AddKeysToAgent` for them. Apple's `/usr/bin/ssh` 10.3 stops with `Load key ...: unknown or unsupported key type` on an `ssh-mldsa44-ed25519` key, and cron, launchd and other minimal-`PATH` processes run that binary (seen on macOS 26.6, 9 December 2026). Keep the old key as a second `IdentityFile` under the new one, and keep it registered, until every automated caller uses the 10.6+ `ssh`. With `IdentitiesOnly yes` and only the new key, those callers get `Permission denied`.

Before you make a post-quantum key for a host, check that the host accepts the type. A 10.6+ client prints the server's accepted signature types:

```bash
ssh -vv -o BatchMode=yes -o PreferredAuthentications=none <host> exit 2>&1 | grep -m1 server-sig-algs | tr ',<>' '\n\n\n' | grep -i mldsa   # pass: ssh-mldsa44-ed25519
```

Seen 9 December 2026: github.com and bitbucket.org list no `mldsa` type. exe.dev lists `ssh-mldsa44-ed25519` and pure `ssh-mldsa-44/65/87`. Use the hybrid `ssh-mldsa44-ed25519` (hybrid first); the pure types are for National Security Systems work.

## Verify

Rerun the `ssh -v` check for every host. The negotiated algorithm must be in the `pq` list.

## Quiet failures

- A new client version does not mean a post-quantum connection. The effective order after every `Include` decides. Always read `ssh -G <host>`, not only the version.
- Hardening guides that pinned `KexAlgorithms curve25519-sha256`. This silently disables post-quantum key exchange.
- Your Git host: `ssh -v -o BatchMode=yes -o PreferredAuthentications=none git@<host> exit 2>&1 | grep 'kex: algorithm'`.
- Jump hosts and bastions. Check every hop, not only the last one.
- `WarnWeakCrypto no` in a config hides the 10.1 warning.

## Sources

- https://www.openssh.com/pq.html
- https://www.openssh.org/releasenotes.html
- https://www.openssh.com/txt/release-9.9
- https://www.openssh.com/txt/release-10.6p2
- https://words.filippo.io/2025-state/
- https://datatracker.ietf.org/doc/draft-ietf-sshm-composite-sigs/00/
