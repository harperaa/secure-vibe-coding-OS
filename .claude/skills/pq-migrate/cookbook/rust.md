# Rust

As of: 2026-12-07
Bucket: key-exchange

rustls offers hybrid post-quantum key exchange from 0.23.27 with the `aws-lc-rs` provider, through the default feature `prefer-post-quantum`. A dependency declared with `default-features = false` loses it. From 0.23.48 (3 December 2026) it no longer depends on that feature. The `ring` provider stays classical. `native-tls` follows the system library.

## Detect

- `cargo --version` or a `Cargo.toml`.

## Check

```bash
cargo tree -i rustls 2>/dev/null | head -3                 # version must be 0.23.27+
cargo tree -i ring 2>/dev/null | head -3                   # present = something uses the classical provider
cargo tree -i aws-lc-rs 2>/dev/null | head -3
cargo tree -i native-tls 2>/dev/null | head -3
grep -nE 'rustls|reqwest|native-tls|aws-lc-rs|prefer-post-quantum' Cargo.toml
```

- `pq`: rustls 0.23.27 or later with `aws-lc-rs`.
- `classical`: older rustls, the `ring` provider, or `native-tls` on a system library below OpenSSL 3.5.

## Fix

1. `local` `cargo update -p rustls`, and raise crates that pin it (`reqwest`, `hyper-rustls`, `tokio-rustls`, `tonic`).
2. `local` Switch the crypto provider from `ring` to `aws-lc-rs` in feature flags. Show the `Cargo.toml` diff.
3. `local` AWS SDK for Rust: enable the `prefer-post-quantum` feature.
4. Primitives: `ml-kem` and `ml-dsa` (RustCrypto) or `aws-lc-rs`.

## Verify

Server: the endpoint check in [openssl.md](openssl.md#check). Client: fetch `https://www.cloudflare.com/cdn-cgi/trace` with the app's HTTP client and confirm `kex=X25519MLKEM768`. Then run the [client check](openssl.md#client-check) with the same client. The first key share must be `X25519MLKEM768`.

## Quiet failures

- Vendor CLIs built on rustls with only the `ring` provider ship classical clients you cannot change, for example Bitwarden `bws` 2.1.0. See [bitwarden.md](bitwarden.md).
- `sqlx` with the `tls-rustls` feature selects `ring`, which is classical. Use `tls-rustls-aws-lc-rs`. See [postgresql.md](postgresql.md).
- A Cloudflare `kex=` pass can come from a retry the server asked for. From rustls 0.23.28 to 0.23.47 the `aws-lc-rs` provider lists `X25519MLKEM768` last and sends no key share for it unless `prefer-post-quantum` is on. Confirm the feature with `cargo tree -i rustls -e features`, or run the [client check](openssl.md#client-check).
- `reqwest` 0.12 with `rustls-tls` uses the classical `ring` provider unless the process installs a default `CryptoProvider` first. `reqwest` 0.13 defaults to rustls with `aws-lc-rs`.
- Two rustls versions in one build. `cargo tree -d` lists duplicates.
- A dependency that enables `ring` through default features.
- `rustls` pulled in with `default-features = false` on a version below 0.23.48.
- `reqwest` built with `default-tls`, which means `native-tls`.
- Cargo itself. It fetches crates and Git dependencies through system libcurl and a built-in SSH library, not through rustls. Set `[net] git-fetch-with-cli = true` in `.cargo/config.toml` so Git dependencies use your OpenSSH `[reported]`. That libcurl is classical on macOS and off by default on Windows, see [crates-io.md](crates-io.md).

## Sources

- https://github.com/launchbadge/sqlx/blob/main/Cargo.toml
- https://github.com/rustls/rustls/blob/v/0.23.40/rustls/src/crypto/aws_lc_rs/mod.rs
- https://github.com/seanmonstar/reqwest/blob/v0.12.24/src/async_impl/client.rs
- https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/
- https://github.com/rustls/rustls/releases/tag/v/0.23.48
