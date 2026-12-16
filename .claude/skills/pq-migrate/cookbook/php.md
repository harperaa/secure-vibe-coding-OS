# PHP

As of: 2026-12-08
Bucket: key-exchange

PHP has no TLS of its own. The `openssl` extension (streams, `file_get_contents`, sockets) links an OpenSSL, and the `curl` extension (Guzzle, Laravel `Http`, Symfony HttpClient) links a libcurl with its own TLS backend. OpenSSL 3.5 or later under each one means post-quantum TLS by default, because PHP sets no curve list on modern OpenSSL.

## Detect

- `php -v`, `composer.json`, `composer.lock`, `artisan`, `symfony.lock`.
- `FROM php:` lines. The tag suffix names the distro: `-trixie`, `-bookworm`, `-alpine3.24`.
- Pins: `CURLOPT_SSL_EC_CURVES`, `CURL_SSLVERSION_MAX_TLSv1_2`, `STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT` in stream contexts.
- PHP-FPM behind nginx or Apache, FrankenPHP, Laravel Octane.

## Check

```bash
php -v
php -i | grep -E 'OpenSSL (Library|Header) Version'                       # Library 3.5+ = capable
php -r 'echo curl_version()["ssl_version"], PHP_EOL;'                     # OpenSSL/3.5+ = capable. LibreSSL, GnuTLS = classical
php -r 'echo preg_replace("/.*(kex=\S+).*/s", "$1", file_get_contents("https://www.cloudflare.com/cdn-cgi/trace")), PHP_EOL;'   # openssl extension
php -r '$c = curl_init("https://www.cloudflare.com/cdn-cgi/trace"); curl_setopt($c, CURLOPT_RETURNTRANSFER, true); echo preg_replace("/.*(kex=\S+).*/s", "$1", curl_exec($c)), PHP_EOL;'   # curl extension
grep -rnE 'CURLOPT_SSL_EC_CURVES|CURL_SSLVERSION_MAX_TLSv1_2|STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT' --include='*.php' . | grep -v /vendor/
grep -rnE '^FROM .*php:' --include='Dockerfile*' .
```

- `pq`: both one-liners print `kex=X25519MLKEM768`. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`, either library below OpenSSL 3.5, or a pin from the grep that lists no ML-KEM group or caps TLS at 1.2.
- Run the checks with the PHP that serves traffic: the container, the FPM pool, the CI image. CLI and FPM can be different builds.
- Official `php:` images build against Debian's `libssl-dev` and `libcurl4-openssl-dev`. Untagged and `-trixie` tags use Debian 13 (OpenSSL 3.5). `-bookworm` tags use OpenSSL 3.0 and are classical. `-alpine3.24` and `-alpine3.25` ship OpenSSL 3.5. Ubuntu 24.04's `php8.3` links OpenSSL 3.0 and is classical `[inferred]`.

## Fix

1. `local` Move `FROM php:*-bookworm` (and older Debian tags) to the same tag on `-trixie` or a current `-alpine`. Show the diff. Rebuild, since PHP links the library at build time.
2. `local` Remove `CURLOPT_SSL_EC_CURVES` from Guzzle `curl` options, Symfony `extra.curl` and raw `curl_setopt` calls, or start its value with `X25519MLKEM768`. The constant exists from PHP 8.2.
3. `local` Replace `STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT` in stream contexts with `STREAM_CRYPTO_METHOD_TLS_CLIENT` so TLS 1.3 can negotiate. Symfony's `crypto_method` option is a floor and needs no change.
4. `local` Hosts and VMs: move PHP to a distro on OpenSSL 3.5, such as Debian 13 or Ubuntu 26.04. On macOS, Homebrew `php` links Homebrew's OpenSSL and curl.
5. `remote` The server hop. PHP-FPM speaks FastCGI to nginx or Apache, so the public TLS handshake belongs to them. See [nginx.md](nginx.md) and [apache-httpd.md](apache-httpd.md). FrankenPHP is built on Caddy. See [caddy.md](caddy.md).

## Verify

Rerun both `kex=` one-liners inside the deployed image or FPM host. For the site itself, run `openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'`.

## Quiet failures

- The stream `ecdh_curve` context option only works on OpenSSL older than 1.1.0. It is silently ignored today, so it is neither a pin nor a fix.
- Guzzle and Symfony HttpClient fall back to PHP streams when the `curl` extension is missing. The `openssl` extension then decides.
- A `curl` extension linked to a GnuTLS libcurl stays classical while `php -i` shows a good OpenSSL.
- Database and Redis drivers (`pdo_pgsql`, `pdo_mysql`, `phpredis`) are separate TLS hops. See [postgresql.md](postgresql.md), [mysql.md](mysql.md) and [redis.md](redis.md).
- The `openssl` extension has no ML-KEM or ML-DSA key types in `openssl_pkey_new` as of php-src master (8.7-dev).

## Sources

- https://github.com/php/php-src/blob/master/ext/openssl/openssl.c
- https://github.com/php/php-src/blob/PHP-8.4/ext/openssl/xp_ssl.c
- https://github.com/php/php-src/blob/master/ext/openssl/openssl.stub.php
- https://github.com/php/php-src/blob/PHP-8.2/ext/curl/curl.stub.php
- https://github.com/docker-library/official-images/blob/master/library/php
- https://github.com/docker-library/php
- https://sources.debian.org/src/openssl/
- https://pkgs.alpinelinux.org/packages?name=openssl&branch=v3.24
- https://github.com/guzzle/guzzle/blob/master/src/Handler/CurlFactory.php
- https://github.com/symfony/symfony/blob/7.4/src/Symfony/Component/HttpClient/CurlHttpClient.php
- https://github.com/laravel/framework/blob/12.x/src/Illuminate/Http/Client/PendingRequest.php
- https://github.com/php/frankenphp
