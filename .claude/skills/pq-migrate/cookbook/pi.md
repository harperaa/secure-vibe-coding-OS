# pi coding agent

As of: 2026-12-08
Bucket: key-exchange

pi is an open-source coding agent. The npm package runs on Node, and its release binaries are built with `bun build --compile`. The runtime decides the key exchange: Node 22.20 or 24.5 and later, or an embedded Bun 1.4.1 or later, offers the hybrid. pi accepts Node 22.19, which is one release short of the hybrid default. pi calls whichever providers you configure, so each provider host is its own hop. Owner `you`.

## Detect

- `command -v pi`, `pi --version`. npm `@earendil-works/pi-coding-agent`. The older `@mariozechner/pi-coding-agent` stopped at 0.73.1.
- Config with remote URLs in `~/.pi/agent/` (or `PI_CODING_AGENT_DIR`): `models.json` (`providers.<id>.baseUrl`), `settings.json` (`httpProxy`), `mcp.json` (`url`). Project files: `.pi/settings.json`, `.pi/mcp.json`.
- Credentials: `~/.pi/agent/auth.json` and `mcp-auth.json`. Report the file names only. Never open them.

## Check

```bash
pi --version; head -1 "$(readlink -f "$(command -v pi)")"   # a node shebang = npm install. No shebang = compiled binary
node -v                                                      # npm install: 22.20+ or 24.5+ = hybrid
strings "$(readlink -f "$(command -v pi)")" | grep -m1 -oE 'Bun v1\.[0-9]+\.[0-9]+'   # compiled binary: 1.4.1+ = hybrid
for f in ~/.pi/agent/models.json ~/.pi/agent/mcp.json .pi/mcp.json; do [ -r "$f" ] && printf '%s %s\n' "$f" "$(grep -oE 'http://[^/"]+' "$f" | grep -vcE 'localhost|127\.0\.0\.1|\[::1\]')"; done   # plain-http URLs to other hosts, a count
```

Then run the Node [client check](openssl.md#client-check) with the same `node` that runs pi.

| Install | Status |
| --- | --- |
| npm on Node 22.20+, 24.5+ | `pq` client when the client check starts with `X25519MLKEM768` |
| npm on Node 22.19 or older | `classical`. Owner `you`. |
| Compiled binary | Follows its embedded Bun. See [bun.md](bun.md). |
| `pi.dev` (version check and model catalog at startup) | `pq` on both probes, 8 December 2026 |

## Fix

1. `local` Raise Node to 24.5 or later, or 22.20 or later, in the version manager file pi runs under. See [nodejs.md](nodejs.md). Show the diff.
2. `local` For each `baseUrl` and MCP `url`, open that provider's cookbook, for example [anthropic-api.md](anthropic-api.md), [openrouter.md](openrouter.md) or [ollama.md](ollama.md). Replace plain `http://` URLs to other machines with a tunnel. Show the diff.
3. `local` If `httpProxy` is set, run the endpoint check on the proxy. It decides the outer hop.
4. `key` Rotate provider keys that crossed a classical hop. Keys live in `auth.json` or env vars. Rotate at each provider, then sign in again or update the env var.

## Verify

Rerun the version lines, the client check with pi's Node, and the plain-http count. Expect 0 for every file.

## Quiet failures

- pi on Node 22.19 passes its own `engines` check and still sends a classical ClientHello.
- A `baseUrl` on a LAN address over `http://` sends prompts in the clear. It is not loopback, so it is a finding.
- `PI_OFFLINE` stops the startup calls to `pi.dev`. It does not change provider traffic.

## Sources

- https://github.com/earendil-works/pi/releases/tag/v1.8.0
- https://github.com/earendil-works/pi/blob/main/packages/coding-agent/README.md
- https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/configuration.md
- https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/mcp.md
- https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/environment-variables.md
- https://www.npmjs.com/package/@earendil-works/pi-coding-agent
