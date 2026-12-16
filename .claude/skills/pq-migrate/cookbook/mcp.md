# MCP: Model Context Protocol servers

As of: 2026-12-08
Bucket: key-exchange

MCP has two transports. stdio runs the server as a local child process and sends nothing over a network. Streamable HTTP runs over HTTPS, and the server's TLS stack decides the hop. The spec (revision 2026-07-28) names no TLS version and says nothing about post-quantum. On 8 December 2026 most hosted servers passed both probes. GitHub's and Stripe's did not, so those are `classical` with the vendor as owner. A remote server you run yourself is owner `you`.

## Detect

- Config files: `.mcp.json`, `~/.claude.json`, `~/.codex/config.toml`, `~/.cursor/mcp.json`, `~/.gemini/settings.json`, `~/.copilot/mcp-config.json`, `.vscode/mcp.json`, `~/.pi/agent/mcp.json`. Look for `"mcpServers"`, `url`, `httpUrl`, `"type": "http"` or `"sse"`.
- Server code: npm `@modelcontextprotocol/sdk`, PyPI `mcp`, `fastmcp`, `StreamableHTTPServerTransport`, `streamable_http_app`.
- Report URLs by host only. Headers and tokens stay unprinted.

## Check

```bash
grep -rhoE 'https?://[^/"'"'"' ]+' .mcp.json ~/.claude.json ~/.codex/config.toml ~/.cursor/mcp.json ~/.gemini/settings.json 2>/dev/null | sed -E 's#//[^/@]*@#//; s#[?#].*##' | sort | uniq -c   # remote MCP hosts and plain-http URLs
for h in <mcp-host>; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
lsof -nP -iTCP -sTCP:LISTEN | grep -iE 'node|python|uvx|mcp'   # self-hosted servers: 127.0.0.1 or ::1 only = loopback
```

| Hosted server | 8 December 2026 |
| --- | --- |
| `mcp.notion.com`, `mcp.linear.app`, `mcp.sentry.dev`, `mcp.figma.com`, `mcp.atlassian.com`, `mcp.asana.com` | `pq` on both probes |
| `mcp.supabase.com`, `mcp.vercel.com`, `mcp.paypal.com`, `mcp.squareup.com`, `mcp.zapier.com`, `mcp.context7.com` | `pq` on both probes |
| `bindings.mcp.cloudflare.com`, `docs.mcp.cloudflare.com`, `registry.modelcontextprotocol.io`, `mcp-proxy.anthropic.com` | `pq` on both probes |
| `api.githubcopilot.com` (GitHub MCP server), `mcp.stripe.com` | `classical`. Alert 40 on the hybrid-only offer, X25519 by default. Owner `vendor`. |

- stdio server, or HTTP server bound to loopback only: not on the wire. List it under `Not in use` as `loopback only`.
- `classical`: a `http://` URL to another machine, a remote host that fails either probe, or a client harness below the hybrid default.

## Fix

1. `local` Prefer the stdio form of a server when the vendor ships one. Show the config diff.
2. `remote` Self-hosted remote server: put it behind [nginx.md](nginx.md), [caddy.md](caddy.md) or [traefik.md](traefik.md) with the hybrid on, and bind the server to `127.0.0.1`. Rollback: restore the previous proxy config and reload.
3. Record `api.githubcopilot.com` and `mcp.stripe.com` as `classical`, owner `vendor`. See [github-copilot.md](github-copilot.md) and [stripe.md](stripe.md).
4. `local` Move remaining `"type": "sse"` servers to Streamable HTTP. The HTTP+SSE transport is deprecated. Show the diff.
5. `key` Rotate OAuth tokens and static bearer headers that crossed a classical hop. Sign out of the server in the harness, revoke the grant at the vendor, then sign in again.

## Verify

Rerun the host loop for each remote host and the `lsof` line for each self-hosted server.

## Quiet failures

- The spec requires HTTPS for authorization server endpoints, and redirect URIs on `localhost` or HTTPS. A server that passes can still use an authorization server that fails. Probe the issuer host too.
- The spec forbids token passthrough. A server that forwards your token to another API extends the classical risk to that API.
- A local server bound to `0.0.0.0` is not loopback. The spec says local servers should bind to `127.0.0.1` and validate `Origin`.
- MCP connectors from claude.ai reach Claude Code through `mcp-proxy.anthropic.com`. The proxy's hop to the connector is not observable `[inferred]`.

## Sources

- https://modelcontextprotocol.io/specification/2026-07-28
- https://modelcontextprotocol.io/specification/2026-07-28/basic/transports
- https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
- https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations
- https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- https://code.claude.com/docs/en/network-config
