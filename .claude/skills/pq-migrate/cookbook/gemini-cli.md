# Gemini CLI

As of: 2026-12-08
Bucket: key-exchange

Gemini CLI is a Node.js program, so the Node version that runs it decides the key exchange. Node 22.20 or 24.5 and later offers the hybrid. The CLI accepts Node 20, which is classical. Its default host `cloudcode-pa.googleapis.com` and the Gemini API hosts passed both probes on 8 December 2026. Owner `you`.

## Detect

- `command -v gemini`, `gemini --version`. npm `@google/gemini-cli`.
- Config with remote URLs: `~/.gemini/settings.json`, `.gemini/settings.json`, and on macOS `/Library/Application Support/GeminiCli/settings.json`. MCP servers use `mcpServers.<name>.httpUrl` or `url`.
- Env var names: `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_GEMINI_BASE_URL`, `GOOGLE_VERTEX_BASE_URL`, `CODE_ASSIST_ENDPOINT`. Report names only.

## Check

```bash
gemini --version; head -1 "$(readlink -f "$(command -v gemini)")"; node -v   # 22.20+ or 24.5+ = hybrid
for f in ~/.gemini/settings.json .gemini/settings.json; do [ -r "$f" ] && printf '%s %s\n' "$f" "$(grep -oE 'http://[^/"]+' "$f" | grep -vcE 'localhost|127\.0\.0\.1|\[::1\]')"; done   # plain-http URLs to other hosts, a count
for h in cloudcode-pa.googleapis.com generativelanguage.googleapis.com oauth2.googleapis.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

Then run the Node [client check](openssl.md#client-check) with the `node` that runs the CLI.

| Item | Status, 8 December 2026 |
| --- | --- |
| `cloudcode-pa.googleapis.com` (sign-in with Google, Code Assist) | `pq` on both probes |
| `generativelanguage.googleapis.com`, `aiplatform.googleapis.com`, `oauth2.googleapis.com` | `pq` on both probes. See [gemini-api.md](gemini-api.md). |
| CLI on Node 22.20+ or 24.5+ | `pq` when the client check starts with `X25519MLKEM768` |
| CLI on Node 20, or 22 below 22.20 | `classical`. Owner `you`. |

## Fix

1. `local` Raise the Node that runs the CLI to 24.5 or later. See [nodejs.md](nodejs.md). Show the diff in `.nvmrc` or your version manager file.
2. `local` For each MCP `httpUrl` or `url` and each base URL override, open that host's cookbook or run the endpoint check. See [mcp.md](mcp.md). Show the diff.
3. `key` After the client passes, rotate Gemini API keys that crossed a classical hop. See [gemini-api.md](gemini-api.md).

## Verify

Rerun the version lines, the client check with the CLI's Node, and the plain-http count. Expect 0 for every file.

## Quiet failures

- A global `gemini` installed under one Node version keeps that Node, even after you switch the shell to a newer one.
- The macOS system-wide settings file can add MCP servers you do not see in your own file.

## Sources

- https://geminicli.com/docs/get-started/installation/
- https://geminicli.com/docs/reference/configuration/
- https://github.com/google-gemini/gemini-cli/blob/v0.72.1/packages/core/src/code_assist/server.ts
- https://www.npmjs.com/package/@google/gemini-cli
