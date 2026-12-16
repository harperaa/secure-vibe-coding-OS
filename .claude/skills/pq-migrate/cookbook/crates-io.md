# crates.io: cargo, rustup, alternative registries, source replacement, Git dependencies

As of: 2026-12-13
Bucket: key-exchange

crates.io, its index and download hosts and `static.rust-lang.org` negotiated `X25519MLKEM768` on 13 December 2026, and the Rust Foundation says they prefer it. The client decides the hop, and cargo differs by platform. On Linux, cargo from rustup carries its own OpenSSL and has sent the hybrid since 1.89. On macOS it links Apple's libcurl and on Windows it uses Schannel, and both are classical by default. rustup through 1.29.3 does not send it first. What a recorded session exposes is the registry token on `cargo publish` and private registry traffic.

## Detect

- `cargo` and `rustup` on `PATH`. `Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml`.
- `.cargo/config.toml` in the repo and the home directory: `[registries.<name>]` with `index`, `[source.<name>]` with `replace-with` or `registry`, `[http]` with `ssl-version` or `proxy`, `[net] git-fetch-with-cli`.
- `Cargo.toml` dependencies with `git = "ssh://..."` or `registry = "<name>"`.
- Env var names: `CARGO_REGISTRIES_<NAME>_INDEX`, `CARGO_REGISTRY_TOKEN`, `CARGO_HTTP_SSL_VERSION`, `CARGO_HTTP_PROXY`, `RUSTUP_DIST_SERVER`, `RUSTUP_USE_CURL`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later, for every registry host found.

```bash
cargo --version --verbose | grep -E '^cargo|^libcurl'            # the libcurl line names the TLS library cargo really uses
rustup --version 2>/dev/null | head -1                           # 1.29.3 and older do not send the hybrid first
otool -L "$(rustup which cargo 2>/dev/null || command -v cargo)" | grep -i curl    # macOS: /usr/lib/libcurl.4.dylib = Apple's libcurl
ldd "$(rustup which cargo 2>/dev/null || command -v cargo)" | grep -iE 'curl|ssl|gnutls'   # Linux: no output = static, from rustup. Output = a distro build
CARGO_HTTP_DEBUG=true CARGO_LOG=network=debug cargo search --limit 1 serde 2>&1 | grep 'SSL connection using'   # the group negotiated with crates.io
grep -rnE '^\[(registries|source)\.|replace-with|git-fetch-with-cli|ssl-version' .cargo/config.toml ~/.cargo/config.toml 2>/dev/null | cut -d: -f1,2
```

Keep the `grep` on the debug line. The full debug log can hold auth headers.

| Host, both probes, 13 December 2026 | Status |
| --- | --- |
| `crates.io`, `index.crates.io`, `static.crates.io` | `pq`. |
| `static.rust-lang.org`, `sh.rustup.rs`, `win.rustup.rs`, `rustup.rs`, `doc.rust-lang.org`, `docs.rs`, `www.rust-lang.org` | `pq`. |
| `github.com` (the Git index `rust-lang/crates.io-index`, Git dependencies over HTTPS) | `classical`. Owner GitHub, see [github.md](github.md). |
| `cargo.cloudsmith.io`, `dl.cloudsmith.io` | `pq`. |
| Your Artifactory, Nexus or Kellnr host | `unknown` until the wire check runs on your host. |

| Client | TLS it uses | Sends the hybrid first |
| --- | --- | --- |
| cargo from rustup, Linux | Static libcurl on a vendored OpenSSL | 1.89 (August 2025) and later. The 1.89.0 binary carries OpenSSL 3.5.0, and 1.88.0 carries 3.4.1. |
| cargo from rustup or Homebrew, macOS | Apple's `/usr/lib/libcurl.4.dylib` on LibreSSL 3.3.6 | No version. Observed: 1.99.0 and 1.100.1 sent only an X25519 key share. The fix, cargo PR 17892, was open on 13 December 2026. |
| cargo from rustup, Windows | Static libcurl on Schannel | Off by default. It needs the Windows curve turned on and TLS 1.3 allowed in cargo, which capped Windows at TLS 1.2. The cap is gone in 1.102. |
| cargo from a Linux distro package | The system libcurl | Follows that library, see [curl-git-https.md](curl-git-https.md). |
| rustup | rustls with `aws-lc-rs` | No release through 1.29.3 sends the hybrid first. Observed: 1.29.1 listed it last and sent only an X25519 key share. 1.29.4 is planned and was a pre-release on 12 December 2026. |
| `rustup-init.sh` from `sh.rustup.rs` | The machine's `curl` or `wget` | See [curl-git-https.md](curl-git-https.md). |
| Git dependencies and the Git index | Built-in libgit2 for HTTPS, libssh2 for SSH | Classical. libssh2 has no released ML-KEM. |

- `pq`: the debug line reads `... / X25519MLKEM768 / ...` and every registry host passes the endpoint check.
- `classical`: `libcurl: ... system ssl:(SecureTransport) LibreSSL/...`, a debug line that reads `[blank] / UNDEF`, Schannel without the curve, or a Linux cargo below 1.89.
- cargo and rustup cannot print an echo page. The debug line is the proof for cargo. Use the version rule for rustup.

## Fix

1. `local` Linux and CI: raise the toolchain to 1.89 or later through rustup. Change `channel` in `rust-toolchain.toml`, the CI toolchain version and the Dockerfile `FROM rust:` line. Show the diff.
2. macOS: no fix on 13 December 2026. Record as `classical`, owner `vendor` (the Rust project), with the `libcurl:` line and the `[blank] / UNDEF` line as evidence. Run `cargo publish` and private registry builds on Linux until a cargo release ships the fix `[inferred]`. Never load another libcurl into cargo with `DYLD_*` variables.
3. `os` Windows. The engineer runs this: turn the `X25519_MLKEM768` curve on as in [os-defaults.md](os-defaults.md). Rollback: turn it off again.
4. `local` Windows, cargo 1.101 and older: add `ssl-version.max = "tlsv1.3"` under `[http]` in `.cargo/config.toml`. Show the diff. Without it cargo stays on TLS 1.2 and the curve is never offered.
5. `local` rustup: run `rustup self update` once 1.29.4 is released. Until then record rustup as `classical`. It downloads public toolchains and sends no token `[inferred]`.
6. `local` Git dependencies: set `[net] git-fetch-with-cli = true` in `.cargo/config.toml`, so cargo uses your `git` and `ssh`. Then [openssh.md](openssh.md) and [curl-git-https.md](curl-git-https.md) decide. On macOS use SSH URLs, because the system `git` links Apple's libcurl too. Show the diff.
7. `remote` A registry or mirror you run that refuses the hybrid: fix the TLS front it sits behind, see [nginx.md](nginx.md). Rollback: the previous proxy config. A hosted registry is the vendor's to fix.
8. Trusted Publishing tokens are JWTs signed by GitHub with `RS256`. Classical, owner GitHub. See [jwt-jose.md](jwt-jose.md) and [github.md](github.md).

## Verify

Rerun the `SSL connection using` line on each platform that builds or publishes. A pass names `X25519MLKEM768`. Then rerun the endpoint check for each registry host.

## Quiet failures

- `cargo --version --verbose` also prints an `ssl:` line. On macOS it shows a vendored OpenSSL 3.5 or later that libcurl does not use. Read the `libcurl:` line.
- `[source.crates-io] replace-with` sends every fetch to the mirror, and each `[registries.<name>]` adds a host. The crates.io result does not cover them.
- `registries.crates-io.protocol = "git"` clones the index from `github.com`, which refuses the hybrid.
- `http.ssl-version` or `CARGO_HTTP_SSL_VERSION` with a `tlsv1.2` maximum pins every fetch to classical.
- `http.proxy`, `HTTPS_PROXY` and TLS-inspecting proxies re-originate TLS.
- `RUSTUP_USE_CURL=1` moves rustup to the system libcurl. On macOS that is Apple's, and it sent only X25519.
- Rust tools that download on their own, such as `cargo-binstall`, use their own TLS. See [rust.md](rust.md).

## Sources

- https://rustfoundation.org/media/rust-post-quantum-cryptography-and-you/
- https://github.com/rust-lang/cargo/issues/17864
- https://github.com/rust-lang/cargo/issues/17857
- https://github.com/rust-lang/cargo/pull/17868
- https://github.com/rust-lang/cargo/pull/17892
- https://github.com/rust-lang/rustup/issues/5302
- https://doc.rust-lang.org/cargo/reference/config.html
- https://raw.githubusercontent.com/rust-lang/cargo/rust-1.89.0/Cargo.lock
- https://raw.githubusercontent.com/rust-lang/cargo/master/Cargo.toml
- https://raw.githubusercontent.com/rust-lang/rust/master/src/bootstrap/src/core/build_steps/tool.rs
- https://raw.githubusercontent.com/rust-lang/rustup/1.29.3/Cargo.toml
- https://static.rust-lang.org/rustup/release-stable.toml
