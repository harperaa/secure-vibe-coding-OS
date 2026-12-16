# Daytona sandboxes

As of: 2026-12-08
Bucket: key-exchange

The Daytona API host `app.daytona.io` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The preview proxy that serves sandbox ports, `proxy.app.daytona.io` and `*.proxy.daytona.work`, refused a hybrid-only offer and settled on X25519, so preview traffic is `classical` with Daytona as owner. The SSH gateway `ssh.app.daytona.io` accepts `mlkem768x25519-sha256`, so SSH access is `pq` when your OpenSSH client offers it.

## Detect

- SDKs: PyPI `daytona`, npm `@daytona/sdk`, and the older `daytona-sdk`, `@daytonaio/sdk`.
- Env var names: `DAYTONA_API_KEY`, `DAYTONA_API_URL`, `DAYTONA_TARGET`. Report names only.
- Hosts: `app.daytona.io`, preview URLs `<port>-<sandbox-id>.<proxy-domain>`, SSH to `ssh.app.daytona.io`.

## Check

```bash
grep -rnoE '[a-z0-9.-]*daytona\.(io|work)|@daytona(io)?/sdk|DAYTONA_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in app.daytona.io proxy.app.daytona.io; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
ssh -G ssh.app.daytona.io | grep -i '^kexalgorithms'   # your client must list mlkem768x25519-sha256 first
```

| Host | 8 December 2026 |
| --- | --- |
| `app.daytona.io` (API) | `pq` on both probes |
| `proxy.app.daytona.io`, `*.proxy.daytona.work` (previews) | `classical`. `<NULL>` on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| `ssh.app.daytona.io` (SSH) | Server accepts `mlkem768x25519-sha256`, not sntrup. Your client order decides. See [openssh.md](openssh.md). |

## Fix

1. Record the preview proxy as `classical`, owner `vendor`. Keep secrets and sensitive output off preview URLs until it passes.
2. `local` SSH access: make sure your OpenSSH offers `mlkem768x25519-sha256` first. macOS's system OpenSSH reads `apple.conf`, which changes the order. See [openssh.md](openssh.md) fix 3. Show the diff.
3. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md).
4. `key` Rotate `DAYTONA_API_KEY` values and preview tokens that crossed a classical hop.

## Verify

Rerun the host loop and `ssh -v` with your normal config: the `kex: algorithm` line should name `mlkem768x25519-sha256`.

## Quiet failures

- Agent sandboxes reached over SSH inherit the client's key exchange order. A Mac's `apple.conf` order can pick a classical method even when the server offers ML-KEM.
- A self-hosted Daytona is your own proxy and API. Run the endpoint check on your hosts. The cloud probes do not cover it.

## Sources

- https://www.daytona.io/docs/en/authentication
- https://www.daytona.io/docs/en/preview
- https://www.daytona.io/docs/en/ssh-access
- https://github.com/daytonaio/daytona
