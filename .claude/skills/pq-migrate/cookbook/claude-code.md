# Claude Code

As of: 2026-12-08
Bucket: key-exchange

The native Claude Code binary is a Bun executable. Version 2.1.181 moved it to Bun 1.4, and Bun 1.4.1 or later offers `X25519MLKEM768` first, so the embedded Bun version decides the client side `[inferred]`. The npm package downloads the same native binary and does not use your Node at runtime. Every Anthropic host Claude Code needs passed both probes on 8 December 2026. The GitHub hosts it uses for plugins and PR status did not. The owner is `you` for the binary and any base URL, proxy or MCP server you configure.

## Detect

- `command -v claude`, `claude --version`. The native binary lives under `~/.local/share/claude/versions/`.
- Settings with remote URLs: `~/.claude/settings.json`, `.claude/settings.json`, `.claude/settings.local.json` (`env` block: `ANTHROPIC_BASE_URL`, `HTTPS_PROXY`, `apiKeyHelper`). MCP servers: `~/.claude.json` and `.mcp.json`, `mcpServers.<name>.url`.
- Env var names: `ANTHROPIC_BASE_URL`, `ANTHROPIC_API_KEY`, `HTTPS_PROXY`, `NODE_EXTRA_CA_CERTS`, `CLAUDE_CODE_CERT_STORE`, `CLAUDE_CODE_CLIENT_CERT`, `CLAUDE_CODE_CLIENT_KEY`, `CLAUDE_CODE_USE_BEDROCK`. Report names and file paths only, never values.

## Check

```bash
strings "$(readlink -f "$(command -v claude)")" | grep -m1 -oE 'Bun v1\.[0-9]+\.[0-9]+'   # native binary: 1.4.1+ = hybrid
for f in ~/.claude.json .mcp.json ~/.claude/settings.json .claude/settings.json; do [ -r "$f" ] && printf '%s %s\n' "$f" "$(grep -oE 'http://[^/"]+' "$f" | grep -vcE 'localhost|127\.0\.0\.1|\[::1\]')"; done   # count of plain-http URLs to other hosts
for h in api.anthropic.com platform.claude.com claude.ai downloads.claude.ai mcp-proxy.anthropic.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host, from the network requirements list | 8 December 2026 |
| --- | --- |
| `api.anthropic.com`, `claude.ai`, `claude.com`, `platform.claude.com`, `sso.claude.com`, `mcp-proxy.anthropic.com`, `downloads.claude.ai`, `code.claude.com`, `bridge.claudeusercontent.com` | `pq` on both probes |
| `storage.googleapis.com`, `registry.npmjs.org`, `raw.githubusercontent.com`, both Datadog intake hosts, `formulae.brew.sh` | `pq` on both probes |
| `github.com`, `api.github.com` (plugin marketplaces, PR status) | `classical`, owner GitHub. See [github.md](github.md). |

- `pq`: the embedded Bun is 1.4.1 or later, every configured base URL and MCP host passes the endpoint check, and the plain-http count is 0.
- `classical`: a Bun below 1.4.1, a base URL or proxy that fails, or a plain `http://` URL to another machine.

## Fix

1. `local` Update Claude Code with `claude update`. See [bun.md](bun.md) for the Bun versions.
2. `local` For each `ANTHROPIC_BASE_URL`, `HTTPS_PROXY` and MCP `url`, open that host's cookbook or run the endpoint check. Replace plain `http://` URLs to other machines with a tunnel. See [mcp.md](mcp.md) and [ollama.md](ollama.md). Show the diff.
3. `local` Prefer `/login` (OAuth) or an `apiKeyHelper` that reads from a secret store over `ANTHROPIC_API_KEY` in dotenv files.
4. `key` mTLS client keys in `CLAUDE_CODE_CLIENT_KEY` are key material. Rotate them by replacing the files at the same paths. Claude Code reloads them on the next connection error. Rotate API keys that crossed a classical hop, see [anthropic-api.md](anthropic-api.md).

## Verify

Rerun the `strings` line after the update and the host loop for every configured host. Rerun the plain-http count and expect 0 for every file.

## Quiet failures

- A Claude Code that passes says nothing about the endpoint behind a custom base URL or gateway.
- A TLS-inspecting proxy decides the outer hop with its own stack.
- Background agents read network variables from settings, not from the shell that started them.
- Recent releases compile the binaries ahead of time. If the `strings` line finds no Bun version, record `unknown` until a release note names the Bun version.
- The 1.4 ClientHello is about 1.5 KB. Middleboxes that reset it cause connection errors, see [bun.md](bun.md).

## Sources

- https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md
- https://www.anthropic.com/news/anthropic-acquires-bun-as-claude-code-reaches-usd1b-milestone
- https://code.claude.com/docs/en/network-config
- https://code.claude.com/docs/en/setup
- https://code.claude.com/docs/en/settings
- https://code.claude.com/docs/en/mcp
- https://code.claude.com/docs/en/authentication
- https://github.com/oven-sh/bun/releases/tag/bun-v1.4.1
