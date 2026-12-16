# GitHub Copilot, Copilot CLI and GitHub Models

As of: 2026-12-08
Bucket: key-exchange

Every Copilot host tested on 8 December 2026 refused a hybrid-only offer and settled on X25519: the `*.githubcopilot.com` API hosts, the Copilot proxy and telemetry hosts, and `models.github.ai`. Copilot traffic from the editor plugins, the CLI and the hosted GitHub MCP server is `classical` with GitHub as owner. No setting changes it.

## Detect

- Copilot CLI: `command -v copilot`, `copilot --version`, npm `@github/copilot`. Editor plugins: the GitHub Copilot extension in VS Code, JetBrains or Neovim.
- MCP config with remote URLs: `~/.copilot/mcp-config.json`, `.mcp.json`, `.github/mcp.json`, and `.vscode/mcp.json` in editors.
- GitHub Models: `models.github.ai` in code, often with the `openai` SDK and a `GITHUB_TOKEN`. Report names only.

## Check

```bash
grep -rnoE 'models\.github\.ai|api\.githubcopilot\.com|models\.inference\.ai\.azure\.com' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for f in ~/.copilot/mcp-config.json .mcp.json .github/mcp.json .vscode/mcp.json; do [ -r "$f" ] && printf '%s %s\n' "$f" "$(grep -oE 'http://[^/"]+' "$f" | grep -vcE 'localhost|127\.0\.0\.1|\[::1\]')"; done   # plain-http URLs to other hosts, a count
for h in api.githubcopilot.com api.individual.githubcopilot.com api.business.githubcopilot.com api.enterprise.githubcopilot.com copilot-proxy.githubusercontent.com models.github.ai; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.githubcopilot.com` (also the hosted GitHub MCP server at `/mcp/`) | `classical`. Alert 40 on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| `api.individual.`, `api.business.`, `api.enterprise.githubcopilot.com`, `telemetry.individual.githubcopilot.com` | `classical`, same. Owner `vendor`. |
| `copilot-proxy.githubusercontent.com`, `copilot-telemetry.githubusercontent.com`, `origin-tracker.githubusercontent.com` | `classical`, same. Owner `vendor`. |
| `models.github.ai` | `classical`, same. Owner `vendor`. |

- Copilot CLI client: a single executable with embedded Node. The Node version is not published, so `unknown`. It does not change the status while the hosts are classical.

## Fix

1. Record each Copilot host as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
2. `local` For code or prompts that must not cross a classical hop, decide whether to use a model host that passes, for example [openai-api.md](openai-api.md) instead of GitHub Models for OpenAI models `[inferred]`. Show the diff if you take it.
3. `local` For each MCP `url` in the files above, open that host's cookbook or run the endpoint check. See [mcp.md](mcp.md). Show the diff.
4. `key` After GitHub switches, rotate fine-grained tokens used for GitHub Models and the GitHub MCP server.

## Verify

Rerun the host loop. Expect `X25519MLKEM768` on both probes before you change the status.

## Quiet failures

- `models.inference.ai.azure.com`, the older GitHub Models endpoint, did not answer a TLS handshake on 8 December 2026. Code that still uses it fails rather than downgrades.
- Copilot honors `HTTPS_PROXY`. A proxy decides the outer hop, but GitHub's host still decides the inner one.
- GitHub's other HTTPS hosts are classical too. See [github.md](github.md).

## Sources

- https://github.com/github/docs/blob/main/content/copilot/reference/copilot-allowlist-reference.md
- https://github.com/github/copilot-cli/blob/main/changelog.md
- https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli
- https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers
- https://github.com/github/github-mcp-server
