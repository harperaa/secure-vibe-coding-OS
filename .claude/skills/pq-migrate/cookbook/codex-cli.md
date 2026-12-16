# Codex CLI

As of: 2026-12-08
Bucket: key-exchange

Codex CLI is a Rust binary. Its HTTP client defaults to `native-tls`, so the operating system's TLS library decides the key exchange. On macOS that is Secure Transport, which cannot use TLS 1.3, so Codex model traffic from a Mac is `classical` with OpenAI as owner `[inferred]`. On Linux it is the system OpenSSL, which offers the hybrid from 3.5. The OpenAI hosts Codex calls passed both probes on 8 December 2026, so the client is the gap.

## Detect

- `command -v codex`, `codex --version`. npm `@openai/codex` is a wrapper around the per-platform binary.
- Config with remote URLs: `~/.codex/config.toml`: `model_providers.<id>.base_url`, `mcp_servers.<id>.url`, `openai_base_url`, `chatgpt_base_url`.
- Env var names: `OPENAI_API_KEY`, `CODEX_CA_CERTIFICATE`, `SSL_CERT_FILE`, `HTTPS_PROXY`. Report names and file paths only, never values.

## Check

```bash
codex --version; uname -s                                  # Darwin = Secure Transport, Linux = system OpenSSL
openssl version                                            # Linux only: 3.5+ = hybrid offered by the system library
f=~/.codex/config.toml; [ -r "$f" ] && printf '%s %s\n' "$f" "$(grep -oE 'http://[^/"]+' "$f" | grep -vcE 'localhost|127\.0\.0\.1|\[::1\]')"   # plain-http URLs to other hosts, a count
for h in api.openai.com chatgpt.com auth.openai.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Path | Status, 8 December 2026 |
| --- | --- |
| Hosts `api.openai.com`, `chatgpt.com` (`/backend-api/codex`), `auth.openai.com` | `pq` on both probes |
| Codex on macOS (native-tls, Secure Transport) | `classical`, TLS 1.2 at most. Owner `vendor` `[inferred]`. |
| Codex on Linux with system OpenSSL 3.5+ | `pq` client `[inferred]`. Below 3.5: `classical`, owner `you`. |
| Codex on Windows (SChannel) | `unknown`. Depends on the Windows build, see [os-defaults.md](os-defaults.md). |
| rustls path (gRPC, mTLS, protocol fallback) | rustls 0.23.46 with `aws-lc-rs`. `unknown` until `prefer-post-quantum` is confirmed, see [rust.md](rust.md). |

## Fix

1. `local` Linux: run Codex on a distro with OpenSSL 3.5 or later, such as Debian 13 or Ubuntu 26.04. See [openssl.md](openssl.md).
2. Record Codex on macOS as `classical`, owner `vendor`, with the Secure Transport source as evidence. Ask OpenAI to make rustls with `aws-lc-rs` the default, or to use Network.framework `[inferred]`.
3. `local` For each `base_url` and MCP `url` in `config.toml`, open that host's cookbook or run the endpoint check. Replace plain `http://` URLs to other machines with a tunnel, see [ollama.md](ollama.md). Show the diff.
4. `key` After the client passes, rotate API keys that crossed a classical hop, see [openai-api.md](openai-api.md). ChatGPT sign-in tokens: run `codex logout`, then sign in again.

## Verify

Rerun the version, the `openssl version` line on Linux and the host loop. Rerun the plain-http count and expect 0.

## Quiet failures

- The npm `engines` field says Node 16, but Node is only the launcher. Node's version says nothing about Codex's TLS.
- A per-origin fallback to rustls happens silently after a protocol-version error and is cached for up to 16 origins.
- A custom provider in `config.toml` sends prompts to that host, not to OpenAI.

## Sources

- https://github.com/openai/codex/releases/tag/rust-v0.174.0
- https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/http-client/src/tls_backend_fallback.rs
- https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/http-client/src/openai_endpoints.rs
- https://learn.chatgpt.com/docs/config-file/config-reference
- https://learn.chatgpt.com/docs/config-file/environment-variables
- https://support.apple.com/guide/security/tls-security-sec100a75d12/web
