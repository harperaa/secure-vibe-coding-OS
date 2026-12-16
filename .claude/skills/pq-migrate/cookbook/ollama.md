# Ollama

As of: 2026-12-08
Bucket: key-exchange

Ollama serves plain HTTP on `127.0.0.1:11434` by default and has no TLS of its own. Bound to loopback it sends nothing over a network, so it gets no finding. Bound to `0.0.0.0` or reached over a LAN address, every prompt and reply crosses the network in the clear, which is `classical` with owner `you`. Model pulls go over HTTPS to `registry.ollama.ai`, which passed both probes on 8 December 2026, and Ollama is built with Go 1.26, whose `crypto/tls` offers the hybrid by default.

## Detect

- `command -v ollama`, `ollama --version`, `/Applications/Ollama.app`.
- Env var names: `OLLAMA_HOST`, `OLLAMA_ORIGINS`, `OLLAMA_API_KEY`. Report names only.
- Clients: base URLs with `:11434`, PyPI `ollama`, npm `ollama`, `ollama pull` in scripts and Dockerfiles.

## Check

```bash
lsof -nP -iTCP:11434 -sTCP:LISTEN                   # 127.0.0.1:11434 or [::1]:11434 only = loopback, no finding
launchctl getenv OLLAMA_HOST 2>/dev/null; printf '%s\n' "${OLLAMA_HOST:-unset}" | grep -oE '^[^:]+'   # host part only
grep -rnoE 'http://[^/"'"'"' ]+:11434' --exclude-dir=node_modules . | grep -vE 'localhost|127\.0\.0\.1|\[::1\]' | cut -d: -f1,2 | sort -u   # clients calling another machine
for h in registry.ollama.ai ollama.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| Server on `127.0.0.1` or `::1` only | Not on the wire. `Not in use`, `loopback only`. |
| Server on `0.0.0.0` or a LAN address, or a client URL `http://<other-host>:11434` | `classical`, no TLS at all. Owner `you`. |
| `registry.ollama.ai` (pulls), `ollama.com` (cloud API, `OLLAMA_HOST=ollama.com`) | `pq` on both probes |
| Ollama's own outbound TLS | Go 1.26 (`go.mod` at v0.40.21). Hybrid by default, see [go.md](go.md). |

## Fix

1. `local` Bind to loopback: unset `OLLAMA_HOST` or set it to `127.0.0.1:11434`. On macOS the app reads it from `launchctl setenv`. Show the change, then restart Ollama.
2. `local` To reach Ollama from another machine, use a tunnel that passes its own cookbook: Tailscale 1.106 or later ([tailscale.md](tailscale.md)), or `ssh -L 11434:127.0.0.1:11434 <host>` after [openssh.md](openssh.md) passes. Or put [caddy.md](caddy.md) or [nginx.md](nginx.md) with the hybrid in front, as the FAQ's proxy section describes.
3. `local` Change client base URLs from `http://<lan-ip>:11434` to the tunnel or proxy address. Show the diff.
4. Ollama signs requests to ollama.com with an Ed25519 key (`id_ed25519` in the Ollama data directory). Record it as `classical` in the `signing-root` bucket, owner `vendor`: Ollama offers no other key type yet. Never print the file.

## Verify

Rerun the `lsof` line and expect only loopback addresses. Rerun the client grep and expect no hits. Run the endpoint check on the proxy or confirm the tunnel in its cookbook.

## Quiet failures

- The official image sets `OLLAMA_HOST=0.0.0.0:11434`, so `-p 11434:11434` publishes the server on every host interface. Use `-p 127.0.0.1:11434:11434`.
- ngrok and Cloudflare Tunnel, which the FAQ suggests, move the hop to their edge. Check that edge in [cloudflare.md](cloudflare.md) and probe the ngrok host.
- `OLLAMA_ORIGINS` controls browser cross-origin access, not encryption.

## Sources

- https://docs.ollama.com/faq
- https://docs.ollama.com/cloud/api
- https://github.com/ollama/ollama/blob/v0.40.21/envconfig/config.go
- https://github.com/ollama/ollama/blob/v0.40.21/go.mod
- https://github.com/ollama/ollama/blob/v0.40.21/auth/auth.go
- https://github.com/ollama/ollama/blob/v0.40.21/types/model/name.go
- https://github.com/ollama/ollama/blob/v0.40.21/Dockerfile
