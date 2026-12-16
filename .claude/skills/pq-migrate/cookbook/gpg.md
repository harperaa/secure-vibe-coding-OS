# GPG, OpenPGP

As of: 2026-12-07
Bucket: key-exchange

OpenPGP encryption subkeys are RSA or ECDH today. RFC 9980 defines composite ML-KEM + ECDH for encryption and ML-DSA + EdDSA for signatures. Tool support is uneven, so check the installed version before relying on it.

## Detect

- `gpg --version`, PGP key blocks in a repo, or `pgp:` entries in SOPS config.

## Check

```bash
gpg --version | head -2
gpg --list-keys --with-colons | awk -F: '$1=="pub"||$1=="sub"{print $1, "algo="$4, "bits="$3, "caps="$12}'
gpg --version | grep -iE 'ky|ml-kem|kyber'               # does this build list a post-quantum public-key algorithm?
```

- `classical`: any encryption subkey (`caps` contains `e`) with a classical algorithm. Algo 1 is RSA, 18 is ECDH.
- `pq`: an encryption subkey with a composite ML-KEM algorithm, on a build that lists one.
- A `Kyber` line is not proof of RFC 9980. GnuPG's Kyber support follows its own LibrePGP format, which other OpenPGP tools do not read. `[reported]` RFC 9980 needs GnuPG 2.5.23 or later with `--allow-9980`.

## Fix

1. For file and secret encryption, prefer age with post-quantum recipients. See [age.md](age.md) `[inferred]`.
2. `key` If you must stay on OpenPGP, confirm that your GnuPG or Sequoia version implements RFC 9980, then add a post-quantum encryption subkey and re-encrypt. Every correspondent needs a compatible version.
3. Signing-only use (commits, tags, packages) is not exposed to recorded-traffic attacks. See [watchlist.md](watchlist.md).

## Verify

```bash
gpg --list-packets <file>.gpg | grep -i 'pubkey enc'      # shows the algorithm each recipient key used
```

## Quiet failures

- Encrypted backups and email archives made with old keys. Re-encrypting new files does not protect the old ones.
- A post-quantum key that other people's software cannot read.

## Sources

- https://datatracker.ietf.org/doc/draft-ietf-openpgp-pqc-17
- https://github.com/gpg/gnupg/blob/master/NEWS
