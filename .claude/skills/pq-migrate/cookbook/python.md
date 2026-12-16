# Python

As of: 2026-12-07
Bucket: key-exchange

Python has no TLS of its own. The `ssl` module uses whatever OpenSSL the interpreter was built against, and `requests`, `httpx`, `urllib3`, `aiohttp` and `boto3` all inherit it. OpenSSL 3.5 or later means post-quantum TLS.

## Detect

- `python3 --version`, a `pyproject.toml`, `requirements*.txt`, `Pipfile`, or a `FROM python:` line.

## Check

```bash
python3 -c "import ssl; print(ssl.OPENSSL_VERSION)"       # 3.5+ = capable
python3 -c "import urllib.request as u; print([l for l in u.urlopen('https://www.cloudflare.com/cdn-cgi/trace').read().decode().split() if l.startswith('kex')])"
pip show cryptography 2>/dev/null | grep -i '^version'     # 48+ for ML-KEM and ML-DSA primitives
```

- `pq`: the second command prints `kex=X25519MLKEM768` and the [client check](openssl.md#client-check) shows `X25519MLKEM768` as the first key share.
- `classical`: `kex=X25519` or OpenSSL below 3.5.
- Run the check with the interpreter the app really uses: the virtualenv, the container, the Lambda runtime.

## Fix

1. `local` Rebuild or reinstall Python against OpenSSL 3.5 or later. python.org and pyenv builds link their own OpenSSL, so upgrading the system library is not enough. With pyenv, install `openssl@3` first and rebuild the interpreter.
2. `local` Move base images to a Python image on Debian 13 or a current Alpine. Show the diff.
3. `local` Raise `cryptography` to 48 or later where the code uses post-quantum primitives directly.

## Verify

Rerun the `kex=` check inside the deployed environment.

## Quiet failures

- A virtualenv created from an old interpreter keeps the old OpenSSL.
- `uv` and `conda` environments ship their own Python builds. Check each one.
- Wheels that bundle their own TLS ignore `ssl.OPENSSL_VERSION`: `grpcio` (BoringSSL, post-quantum by default from 1.83.0), `psycopg[binary]`, `psycopg2-binary`, `confluent-kafka` and `pycurl`. Check each one's own version. `psycopg-binary` 3.2.8 or later, `psycopg2-binary` 2.9.11 or later and `confluent-kafka` 2.14.2 or later bundle OpenSSL 3.5. See [postgresql.md](postgresql.md) and [kafka.md](kafka.md).
- macOS `/usr/bin/python3` links LibreSSL and is classical. Use a Homebrew or pyenv build.

## Sources

- https://github.com/psycopg/psycopg/blob/master/.github/workflows/packages-bin.yml
- https://github.com/psycopg/psycopg2/blob/master/.github/workflows/packages.yml
- https://github.com/confluentinc/librdkafka/blob/master/CHANGELOG.md
- https://aws.amazon.com/blogs/security/post-quantum-tls-in-python
- https://blog.trailofbits.com/2026/06/30/shipping-post-quantum-cryptography-to-python/
