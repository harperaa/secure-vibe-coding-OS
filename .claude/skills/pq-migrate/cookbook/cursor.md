# Cursor (now Grok Build)

As of: 2026-12-08
Bucket: key-exchange

Cursor's changelog now carries the banner "Cursor is now Grok Build", and its docs moved to `docs.grok.com`. The editor sends most API, Tab, agent and codebase search traffic to `*.cursor.sh` hosts. On 8 December 2026 `api2`, `api4`, `repo42` and `agent.api5.cursor.sh` refused a hybrid-only offer and settled on X25519, so that traffic is `classical` with the vendor as owner. Sign-in, downloads, the marketplace and the Grok Build CLI hosts passed both probes.

## Detect

- Editor: `/Applications/Cursor.app`, `cursor` on `PATH`. CLI: `grok`, with `agent` and `cursor-agent` kept as aliases `[reported]`.
- MCP config with remote URLs: `~/.cursor/mcp.json`, `.cursor/mcp.json`. The Grok Build CLI also reads the global file.
- Report file paths and counts only, never values.

## Check

```bash
for f in ~/.cursor/mcp.json .cursor/mcp.json; do [ -r "$f" ] && printf '%s %s\n' "$f" "$(grep -oE 'http://[^/"]+' "$f" | grep -vcE 'localhost|127\.0\.0\.1|\[::1\]')"; done   # plain-http URLs to other hosts, a count
for h in api2.cursor.sh api3.cursor.sh api4.cursor.sh repo42.cursor.sh agent.api5.cursor.sh cli-chat-proxy.grok.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api2.cursor.sh` (most API requests), `api4.cursor.sh` (Tab), `repo42.cursor.sh` (codebase search), `agent.api5.cursor.sh` (agent) | `classical`. Hybrid-only offer refused. Default lands on X25519. Owner `vendor`. |
| `api3.cursor.sh` (Tab), `authenticator.cursor.sh`, `cursor.com`, `downloads.cursor.com`, `marketplace.cursorapi.com` | `pq` on both probes |
| CLI: `cli-chat-proxy.grok.com`, `code.grok.com`, `assets.grok.com`, `auth.x.ai`, `api.x.ai` | `pq` on both probes |

- Editor client: Electron, version not published. `unknown` until a client check runs from the app.
- CLI client: Rust with rustls and OS roots. The rustls version and provider are not published, so `unknown`. See [rust.md](rust.md).

## Fix

1. Record the classical `*.cursor.sh` hosts as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
2. `local` For sensitive repositories, decide whether to use a harness whose hosts pass, for example the Grok Build CLI, [claude-code.md](claude-code.md) or [codex-cli.md](codex-cli.md) on Linux `[inferred]`. This is a team decision.
3. `local` For each MCP `url`, open that host's cookbook or run the endpoint check. Replace plain `http://` URLs to other machines with a tunnel. See [mcp.md](mcp.md). Show the diff.
4. `key` After the hosts switch, rotate Cursor API keys and MCP tokens that crossed the classical hop.

## Verify

Rerun the host loop. Expect `X25519MLKEM768` on both probes for `api2`, `api4`, `repo42` and `agent.api5` before you change the status.

## Quiet failures

- Codebase search runs on `repo42.cursor.sh`, a classical host, so code excerpts can cross it even when you never open the agent `[inferred]`.
- `api5.cursor.sh` has several agent subdomains (`agentn.`, `agent.us.`, `agent.global.`). Probe each one your network logs show.
- `*.gcpp.cursor.sh` hosts are HTTP/2-only and region-specific. Probe the ones your network logs show.
- A setting that forces HTTP/1.1 for the agent changes the transport, not the key exchange `[reported]`.

## Sources

- https://cursor.com/changelog
- https://docs.grok.com/build/agents-window/enterprise/network-configuration
- https://docs.grok.com/build/enterprise
- https://docs.grok.com/build/agents-window/mcp
