# LM Studio

As of: 2026-12-08
Bucket: key-exchange

LM Studio's local server speaks plain HTTP, usually on port 1234, and binds to `127.0.0.1` by default. On loopback it sends nothing over a network, so it gets no finding. With "Serve on Local Network" or `lms server start --bind 0.0.0.0`, prompts and replies cross the LAN in the clear, which is `classical` with owner `you`. No LM Studio page documents TLS for the server. `lmstudio.ai` passed both probes on 8 December 2026.

## Detect

- `/Applications/LM Studio.app`, `command -v lms`, `~/.lmstudio/`.
- Env var names: `LMS_SERVER_HOST`. Report names only.
- Clients: base URLs with `:1234/v1`, npm `@lmstudio/sdk`, PyPI `lmstudio`.

## Check

```bash
lsof -nP -iTCP:1234 -sTCP:LISTEN                    # 127.0.0.1:1234 only = loopback, no finding. Use the port lms server status reports
lms server status 2>/dev/null
grep -rnoE 'http://[^/"'"'"' ]+:1234' --exclude-dir=node_modules . | grep -vE 'localhost|127\.0\.0\.1|\[::1\]' | cut -d: -f1,2 | sort -u   # clients calling another machine
```

| Item | Status, 8 December 2026 |
| --- | --- |
| Server on `127.0.0.1` only | Not on the wire. `Not in use`, `loopback only`. |
| "Serve on Local Network" on, or `--bind` to a non-loopback address | `classical`, no TLS. Owner `you`. |
| Client URL `http://<other-host>:1234` | `classical`, no TLS. Owner `you`. |
| LM Link (remote devices) | Runs over Tailscale per the docs. The docs name no algorithm. See [tailscale.md](tailscale.md). |
| `lmstudio.ai` | `pq` on both probes |

## Fix

1. `local` Turn off "Serve on Local Network", or start the server with `lms server start --bind 127.0.0.1`. Show the change.
2. `local` To reach the server from another machine, use LM Link, a Tailscale 1.106 or later tailnet ([tailscale.md](tailscale.md)), or `ssh -L 1234:127.0.0.1:1234 <host>` after [openssh.md](openssh.md) passes. Or put [caddy.md](caddy.md) with the hybrid in front.
3. `local` Change client base URLs from `http://<lan-ip>:1234` to the tunnel or proxy address. Show the diff.
4. `key` If you served on the network with "Require Authentication", rotate that token. It crossed the LAN in clear text.

## Verify

Rerun the `lsof` line and expect only loopback. Rerun the client grep and expect no hits.

## Quiet failures

- `--port` with no value reuses the last port. Check the port the status command reports, not only 1234.
- Authentication on the server stops strangers from calling it. It does not encrypt anything.
- Model downloads come from Hugging Face hosts. See [huggingface.md](huggingface.md).

## Sources

- https://lmstudio.ai/docs/cli/server-start
- https://lmstudio.ai/docs/developer/openai-compat
- https://lmstudio.ai/docs/developer/core/server/serve-on-network
- https://lmstudio.ai/docs/developer/core/server/settings
- https://lmstudio.ai/docs/lmlink
- https://lmstudio.ai/changelog/lmstudio-v0.4.6
