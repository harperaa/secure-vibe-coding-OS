# PyPI and conda: pip, uv, Poetry, pipx, conda, index mirrors, Trusted Publishing

As of: 2026-12-13
Bucket: key-exchange

PyPI's index, file, upload and test hosts and Anaconda's channel hosts negotiated `X25519MLKEM768` on 13 December 2026, so the client decides the hop. pip, pipx, Poetry, twine and conda use the OpenSSL of the Python that runs them. uv is a Rust binary with its own TLS and prefers the hybrid from 0.12.4. An index mirror re-originates TLS with its own stack. What a recorded session exposes is the upload token and private packages. No PyPI statement on post-quantum was found.

## Detect

- `pip`, `pip3`, `pipx`, `poetry`, `twine`, `uv`, `conda`, `mamba`, `micromamba` on `PATH`.
- `requirements*.txt` lines `--index-url`, `--extra-index-url`, `--trusted-host`. `pyproject.toml` tables `[[tool.uv.index]]` and `[[tool.poetry.source]]`. `uv.toml`, `uv.lock`, `poetry.lock`, `pip.conf`, `.pypirc`, `.condarc`, `environment.yml`.
- Env var names: `PIP_INDEX_URL`, `PIP_EXTRA_INDEX_URL`, `PIP_TRUSTED_HOST`, `UV_DEFAULT_INDEX`, `UV_INDEX_URL`, `UV_INSECURE_HOST`, `UV_PUBLISH_TOKEN`, `TWINE_REPOSITORY_URL`, `TWINE_PASSWORD`. Report names only.
- CI: `pypa/gh-action-pypi-publish` with `id-token: write` is Trusted Publishing.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later, for every index host found.

```bash
for t in pip pip3 pipx poetry twine; do p=$(command -v $t) && echo "$t: $(head -1 "$p")"; done   # the first line names the Python that runs each tool
<that-python> -c "import ssl; print(ssl.OPENSSL_VERSION)"                                        # 3.5+ = sends the hybrid, see python.md
uv --version                                                                                    # 0.12.4+ = sends the hybrid first
conda run -n base python -c "import ssl; print(ssl.OPENSSL_VERSION)"                             # conda uses its own Python and OpenSSL
micromamba info 2>/dev/null | grep -i 'curl version'                                            # mamba and micromamba: libcurl and the OpenSSL in it
pip config list 2>/dev/null | grep -iE 'index-url|trusted-host' | sed -E 's#//[^/@]*@#//#'      # mirror in use, credentials stripped
grep -rnE 'index-url|trusted-host|^\[\[tool\.(uv\.index|poetry\.source)\]\]|channel_alias|ssl_verify' requirements*.txt pyproject.toml uv.toml .condarc 2>/dev/null | cut -d: -f1,2
```

| Host, both probes, 13 December 2026 | Status |
| --- | --- |
| `pypi.org`, `files.pythonhosted.org`, `upload.pypi.org`, `test.pypi.org`, `test-files.pythonhosted.org`, `docs.pypi.org`, `pypi.python.org` | `pq`. |
| `repo.anaconda.com`, `conda.anaconda.org`, `anaconda.org`, `api.anaconda.org`, `conda-static.anaconda.org`, `pypi.anaconda.org` | `pq`. |
| `astral.sh`, `releases.astral.sh`, `www.python.org`, `install.python-poetry.org`, `download.pytorch.org`, `pypi.nvidia.com`, `us-python.pkg.dev`, `dl.cloudsmith.io` | `pq`. |
| `bootstrap.pypa.io` (`get-pip.py`) | `classical`. TLS 1.2 only, X25519. Owner `vendor`. |
| `github.com` (uv's fallback for managed Python builds, `git+https` requirements) | `classical`. Owner GitHub, see [github.md](github.md). |
| `pypi.tuna.tsinghua.edu.cn`, `mirrors.aliyun.com`, `pkgs.dev.azure.com` | `classical`. Hybrid-only offer refused. Owner the operator. |
| Your Artifactory, Nexus, devpi or CodeArtifact host | `unknown` until the wire check runs on your host. |

| Client | TLS it uses | Sends the hybrid first |
| --- | --- | --- |
| pip, pipx, Poetry, twine | The `ssl` module of the Python that runs the tool | That Python links OpenSSL 3.5+, see [python.md](python.md). Observed: pip 26.3 on a Python with OpenSSL 4.1.1 sent `X25519MLKEM768` then `X25519`. |
| uv | rustls with `aws-lc-rs`, inside the binary. Python's OpenSSL does not count | 0.12.4 (13 August 2026) and later. Earlier releases turn rustls default features off. Observed: uv 0.11.6 sent only an X25519 key share and listed the hybrid last, with and without `--native-tls`. See [rust.md](rust.md). |
| conda | Python `requests` in the base environment, on that environment's `openssl` package `[inferred]` | OpenSSL 3.5+ in the base environment. Run the `conda run` line. |
| mamba, micromamba | libcurl | The `curl version` line names OpenSSL 3.5+. |

- `pq`: the client row passes and every index host in use passes the endpoint check. Confirm Python clients with the [client check](openssl.md#client-check), run with the interpreter from the first line.
- `classical`: OpenSSL below 3.5 or LibreSSL in that Python, uv below 0.12.4, or an index host that refuses the hybrid.
- uv cannot print an echo page. Use the version rule.
- Trusted Publishing: the CI provider signs an OIDC token, and PyPI trades it for an API token that lives at most 15 minutes. GitHub's tokens are `RS256`. The signature is classical with the CI provider as owner. See [jwt-jose.md](jwt-jose.md) and [github.md](github.md). Attestations are Sigstore, see [watchlist.md](watchlist.md).

## Fix

1. `local` pip, pipx, Poetry, twine: move the interpreter to a Python linked to OpenSSL 3.5 or later, as in [python.md](python.md) fix 1 and 2. Then reinstall pipx and Poetry under it, because each keeps its own virtualenv. Show the base image diff.
2. `local` uv: raise it to 0.12.4 or later in every place it is pinned: `required-version` in `uv.toml` or `[tool.uv]`, the `astral-sh/setup-uv` `version`, and the `ghcr.io/astral-sh/uv:<tag>` image. Show the diff.
3. `local` conda: update the base environment so its `openssl` is 3.5 or later, or reinstall from a current installer `[inferred]`.
4. `remote` A mirror you run that refuses the hybrid: fix the TLS front it sits behind, see [nginx.md](nginx.md) or [haproxy.md](haproxy.md). Rollback: the previous proxy config. A hosted mirror is the vendor's to fix. Record it as `classical`, owner `vendor`, with the refused probe as evidence.
5. `local` Remove `--trusted-host`, `PIP_TRUSTED_HOST`, `allow-insecure-host`, `ssl_verify: false` and `http://` index URLs. Show the diff.
6. `bootstrap.pypa.io`: record as `classical`, owner `vendor`. `python -m ensurepip` installs pip with no download.

## Verify

Rerun the Check block inside the deployed environment: the virtualenv, the image, the CI job. Rerun the endpoint check for each index host.

## Quiet failures

- A virtualenv keeps the OpenSSL of the interpreter it was made from. `pip` inside it follows that, not the system Python.
- uv and the Python it installs are two findings. `uv python install` builds carry their own OpenSSL. Check them with [python.md](python.md).
- uv fetches managed Python builds from `releases.astral.sh` and falls back to GitHub, which refuses the hybrid.
- Each `--extra-index-url` and each `[[tool.uv.index]]` entry is its own host. Check all of them.
- `HTTPS_PROXY` and TLS-inspecting proxies re-originate TLS. The proxy's stack decides the outer hop.
- macOS `/usr/bin/python3 -m pip` runs on LibreSSL and is classical.

## Sources

- https://github.com/astral-sh/uv/pull/21054
- https://raw.githubusercontent.com/astral-sh/uv/main/changelogs/0.12.x.md
- https://raw.githubusercontent.com/astral-sh/uv/0.12.4/Cargo.toml
- https://raw.githubusercontent.com/astral-sh/uv/0.12.3/Cargo.toml
- https://raw.githubusercontent.com/rustls/rustls/v/0.23.36/rustls/Cargo.toml
- https://raw.githubusercontent.com/astral-sh/uv/main/docs/concepts/authentication/certificates.md
- https://raw.githubusercontent.com/astral-sh/uv/main/crates/uv-static/src/env_vars.rs
- https://raw.githubusercontent.com/mamba-org/mamba/main/libmamba/src/api/info.cpp
- https://docs.pypi.org/trusted-publishers/security-model/
