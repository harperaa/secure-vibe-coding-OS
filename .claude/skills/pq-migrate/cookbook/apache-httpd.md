# Apache httpd

As of: 2026-12-07
Bucket: key-exchange

mod_ssl uses the groups of the OpenSSL it links, so Apache httpd negotiates `X25519MLKEM768` once it runs on OpenSSL 3.5 or later and no classical group list is pinned. macOS's built-in httpd links LibreSSL and is classical.

## Detect

- `httpd -v` or `apachectl -v`
- `SSLEngine`, `SSLOpenSSLConfCmd`, `SSLProtocol` in config files
- `FROM httpd` or `FROM php:*-apache` in Dockerfiles

## Check

```bash
httpd -V 2>/dev/null | grep -iE 'server version|openssl'      # the linked library
ldd "$(command -v httpd)" | grep -i ssl                        # Linux
grep -rnE 'SSLOpenSSLConfCmd[[:space:]]+(Curves|Groups)|SSLProtocol' /etc/httpd /etc/apache2 2>/dev/null
openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"
```

- `pq`: the endpoint check names `X25519MLKEM768`.
- `classical`: linked OpenSSL below 3.5, LibreSSL, `SSLProtocol` without TLS 1.3, or a `Curves` or `Groups` pin without an ML-KEM group.

## Fix

1. `remote` Run httpd on OpenSSL 3.5 or later: a distro package on Debian 13, Ubuntu 26.04 or RHEL 10.1, or an `httpd` image built on one. Restart.
2. `local` Remove a classical `SSLOpenSSLConfCmd Curves` or `Groups` line, or set the order explicitly `[inferred]`:
   ```apache
   SSLProtocol -all +TLSv1.2 +TLSv1.3
   SSLOpenSSLConfCmd Groups X25519MLKEM768:X25519:prime256v1
   ```
3. `remote` Test with `apachectl configtest`, then `apachectl graceful`.

## Verify

Rerun the endpoint check.

## Quiet failures

- RHEL 9 family and Amazon Linux 2023 stay classical until the crypto-policy changes. See [os-defaults.md](os-defaults.md).
- `ProxyPass https://...` to a backend is a second TLS hop with its own settings.
- A worker that was not restarted after the OpenSSL upgrade.

## Sources

- https://httpd.apache.org/docs/2.4/mod/mod_ssl.html
