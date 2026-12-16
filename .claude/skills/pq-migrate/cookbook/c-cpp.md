# C and C++

As of: 2026-12-08
Bucket: key-exchange

A C or C++ program gets its key exchange from the TLS library it links and from any group list its own code sets. Most current libraries offer `X25519MLKEM768` by default. GnuTLS and Mbed TLS do not, and a pinned group list or a static copy of an old library keeps any of them classical.

## Detect

- Build files: `CMakeLists.txt` (`find_package(OpenSSL)`, `FetchContent_Declare`), `vcpkg.json`, `conanfile.txt`, `conanfile.py`, `meson.build`, `-lssl`, `-lgnutls`, `-lwolfssl`, `-lmbedtls`.
- Code that sets groups: `SSL_CTX_set1_groups_list`, `SSL_CTX_set1_curves_list`, `SSL_CTX_set_tmp_ecdh`, `SSL_CTX_set1_group_ids`, `wolfSSL_CTX_set_groups`, `mbedtls_ssl_conf_groups`, `gnutls_priority_set_direct`, `SSL_NamedGroupConfig`, `s2n_config_set_cipher_preferences`.
- Built binaries, `.so` and `.dylib` files. Embedded: ESP-IDF `sdkconfig`, Zephyr `prj.conf`, wolfSSL `user_settings.h`.

## Check

```bash
grep -rnE 'find_package\((OpenSSL|GnuTLS|wolfssl|MbedTLS)|FetchContent_Declare\((boringssl|aws-lc|wolfssl|mbedtls)' --include=CMakeLists.txt --include='*.cmake' .
grep -nE 'openssl|boringssl|wolfssl|mbedtls|libressl|gnutls|nss|s2n|liboqs|baseline' vcpkg.json conanfile.* 2>/dev/null   # pinned versions
pkg-config --modversion openssl gnutls nss wolfssl 2>&1                     # what the build links by default
ldd <binary> | grep -iE 'ssl|crypto|gnutls|nss3|wolfssl|mbed'                # Linux. otool -L <binary> on macOS
strings <binary> | grep -m3 -E '^(OpenSSL|LibreSSL) [0-9]|wolfSSL|mbed TLS'  # static builds [inferred]
grep -rnE 'set1_(groups|curves)|set_tmp_ecdh|set1_group_ids|_set_groups|conf_groups|priority_set_direct|NamedGroupConfig|set_cipher_preferences' --include='*.c' --include='*.cc' --include='*.cpp' --include='*.h' --include='*.hpp' .
```

- `pq`: a library version from the table below, no group pin without the hybrid, and Verify passes.
- `classical`: an older version, GnuTLS or Mbed TLS, a build without TLS 1.3 or ML-KEM (`--disable-mlkem`), or a group list that leaves out `X25519MLKEM768`. Schannel: see [os-defaults.md](os-defaults.md).

| Library | Post-quantum by default from |
| --- | --- |
| OpenSSL | 3.5.0 (8 April 2025). See [openssl.md](openssl.md). |
| BoringSSL | Release `0.20260713.0` (13 July 2026). Earlier revisions support it only when set. |
| AWS-LC | v1.68.0 (20 February 2026). |
| LibreSSL | 4.3.0. First stable is 4.4.0 (23 October 2026). macOS ships 3.3.6, see [os-defaults.md](os-defaults.md). |
| wolfSSL | 5.9.1 (8 April 2026) builds ML-KEM by default. The current manual says a client sends an `X25519MLKEM768` key share when no groups are set. The first version with that key share is not confirmed. |
| NSS | 3.118 (18 November 2025). |
| s2n-tls | 1.6.0 (30 October 2025), `default` policy, only when built on AWS-LC. `default_tls13` has no ML-KEM. |
| GnuTLS | No version. Builds with leancrypto (3.8.9 and later) accept `+GROUP-X25519-MLKEM768` in a priority string. `NORMAL` has no ML-KEM group. |
| Mbed TLS, TF-PSA-Crypto | No ML-KEM in TLS through Mbed TLS 4.3.0 and TF-PSA-Crypto 1.3.0 (16 November 2026). ESP-IDF uses Mbed TLS by default. |
| oqs-provider | 0.12.0 adds the hybrid to OpenSSL 3.0 to 3.4, after you set the group list. Inactive on 3.5 and later. |

## Fix

1. `local` Raise the library: the `vcpkg.json` baseline or override (the vcpkg `openssl` port is 3.5.10), the Conan reference (`openssl/3.5.10` or later), the `FetchContent` tag, or the Dockerfile base. Show the diff.
2. `local` Remove group pins, or put the hybrid first. OpenSSL 3.5+: delete the call or pass `"DEFAULT"`. Use `SSL_CTX_set1_groups_list`, because the NID form `SSL_CTX_set1_groups` cannot name `X25519MLKEM768`. BoringSSL and AWS-LC: `SSL_GROUP_X25519_MLKEM768` first. NSS: `ssl_grp_kem_mlkem768x25519` first. s2n-tls: `default` or `default_pq`.
3. `local` GnuTLS with leancrypto: a priority string such as `NORMAL:-GROUP-ALL:+GROUP-X25519-MLKEM768:+GROUP-X25519:+GROUP-SECP256R1` `[inferred]`. Without leancrypto, or on Mbed TLS, no in-library fix exists. Move to OpenSSL 3.5+, AWS-LC, BoringSSL or wolfSSL, or end TLS at a proxy that passes.
4. `remote` Dynamically linked services: upgrade the system library per [openssl.md](openssl.md#fix) and restart. Rollback: reinstall the previous package and restart.
5. `local` Static and vendored copies: rebuild and redeploy every binary and firmware image. A system upgrade does not reach them.

## Verify

Server: the endpoint check `openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'`. HTTP client: fetch `https://www.cloudflare.com/cdn-cgi/trace` with the built binary and read `kex=`. Other clients: point them at `openssl s_server -tls1_3 -groups X25519MLKEM768` with a throwaway test certificate. The handshake works only if the client offers the hybrid.

## Quiet failures

- Two TLS libraries in one process, for example libcurl on GnuTLS beside your own OpenSSL. `ldd` shows both.
- A vcpkg baseline or Conan lockfile that still resolves an old version.
- `Groups` or `Curves` lines in `openssl.cnf` or `OPENSSL_CONF`, and RHEL crypto-policies. See [openssl.md](openssl.md#quiet-failures).
- Embedded targets with small receive buffers or MTU can fail on the larger ClientHello `[inferred]`.

## Sources

- https://openssl-library.org/news/openssl-3.5-notes/
- https://github.com/openssl/openssl/blob/openssl-3.5/doc/man3/SSL_CTX_set1_curves.pod
- https://github.com/openssl/openssl/issues/27834
- https://github.com/google/boringssl/commit/e748facbaa5ef6e53aa51c68328e2b2245325e72
- https://github.com/google/boringssl/releases/tag/0.20260713.0
- https://github.com/aws/aws-lc/releases/tag/v1.68.0
- https://github.com/libressl/portable/blob/master/ChangeLog
- https://www.wolfssl.com/documentation/manuals/wolfssl/appendix09.html
- https://github.com/wolfSSL/wolfssl/blob/master/ChangeLog.md
- https://source.firefox.dev/docs/security/nss/releases/nss_3_118.html
- https://github.com/aws/s2n-tls/releases/tag/v1.6.0
- https://github.com/aws/s2n-tls/blob/main/docs/usage-guide/topics/ch06-security-policies.md
- https://gitlab.com/gnutls/gnutls/-/blob/master/NEWS
- https://gitlab.com/gnutls/gnutls/-/blob/master/lib/priority.c
- https://github.com/Mbed-TLS/mbedtls/blob/development/ChangeLog
- https://github.com/Mbed-TLS/TF-PSA-Crypto/blob/development/ChangeLog
- https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/protocols/esp_tls.html
- https://github.com/open-quantum-safe/oqs-provider
- https://github.com/microsoft/vcpkg/blob/master/ports/openssl/vcpkg.json
