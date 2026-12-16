# llama.cpp server

As of: 2026-12-08
Bucket: key-exchange

`llama-server` binds to `127.0.0.1` by default and serves plain HTTP. On loopback it sends nothing over a network, so it gets no finding. The default port changed from 8080 to 9931 on 9 October 2026, so look for both. With `--host 0.0.0.0` and no SSL flags, prompts cross the network in the clear, which is `classical` with owner `you`. TLS needs a build with `-DLLAMA_OPENSSL=ON` and OpenSSL 3, and OpenSSL 3.5 or later offers the hybrid.

## Detect

- `command -v llama-server`, `llama-server --version`, `ghcr.io/ggml-org/llama.cpp:server` images.
- Flags and env: `--host`, `--port` (`LLAMA_ARG_PORT`), `--ssl-key-file` (`LLAMA_ARG_SSL_KEY_FILE`), `--ssl-cert-file` (`LLAMA_ARG_SSL_CERT_FILE`), `--api-key`, `--api-key-file`.
- Clients: base URLs with `:8080` or `:9931`.

## Check

```bash
llama-server --version 2>&1 | head -1
llama-server --help 2>&1 | grep -E -- '--port|--ssl-key-file'   # the default port this build uses, and whether SSL flags exist
lsof -nP -iTCP -sTCP:LISTEN | grep -i llama          # 127.0.0.1 only = loopback, no finding
grep -rnoE 'http://[^/"'"'"' ]+:(8080|9931)' --exclude-dir=node_modules . | grep -vE 'localhost|127\.0\.0\.1|\[::1\]' | cut -d: -f1,2 | sort -u
```

| Item | Status |
| --- | --- |
| Default `--host 127.0.0.1` | Not on the wire. `Not in use`, `loopback only`. |
| `--host 0.0.0.0` or a LAN address, no SSL flags | `classical`, no TLS. Owner `you`. |
| SSL flags set, built against OpenSSL 3.5+ | `pq` when both probes from [openssl.md](openssl.md#check) pass |
| SSL flags set, OpenSSL below 3.5 | `classical`. Owner `you`. |

## Fix

1. `local` Keep `--host 127.0.0.1`. Show the diff where scripts or compose files set another host.
2. `local` Across machines, use Tailscale 1.106 or later ([tailscale.md](tailscale.md)), `ssh -L <port>:127.0.0.1:<port> <host>` after [openssh.md](openssh.md) passes, or [caddy.md](caddy.md) with the hybrid in front.
3. `remote` If the server must terminate TLS itself, build with `-DLLAMA_OPENSSL=ON` against OpenSSL 3.5 or later and pass both SSL flags. Rollback: restart with the previous binary and flags.
4. `key` Rotate `--api-key` values that crossed the network in clear text.

## Verify

Rerun the `lsof` line and the client grep. With TLS on, run both endpoint probes against the server port.

## Quiet failures

- Docker examples still pass `--port 8080`. A port scan for 9931 alone misses them.
- `--help` lists the SSL flags on builds without OpenSSL too `[inferred]`. Confirm TLS with the endpoint probe, not the help text.
- Model weights come from Hugging Face. See [huggingface.md](huggingface.md).

## Sources

- https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- https://github.com/ggml-org/llama.cpp/pull/30159
- https://github.com/ggml-org/llama.cpp/releases
