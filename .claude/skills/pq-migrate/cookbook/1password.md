# 1Password: apps, op CLI, Connect, SDKs, service accounts

As of: 2026-12-08
Bucket: key-exchange

Every 1Password sign-in, sync and Events API host tested negotiated `X25519MLKEM768` on 8 December 2026, so the wire is `pq` where the client offers the hybrid. The open item is inside the vault design. Each vault key is wrapped with the member's RSA-2048 public key, and the server stores those copies. That layer is `classical`, owner `vendor`, and 1Password has published no date for it.

## Detect

- CLI: `op` on `PATH`, config in `~/.config/op/` (never read it). Secret references `op://<vault>/<item>/<field>`, `op run` and `op inject` in scripts.
- Connect: `1password/connect-api` and `1password/connect-sync` images, a `1password-credentials.json` file, Helm chart `1password/connect`, CRD `OnePasswordItem`.
- SDKs: npm `@1password/sdk`, `@1password/connect`, PyPI `onepassword-sdk`, Go `github.com/1password/onepassword-sdk-go`, `github.com/1Password/connect-sdk-go`. Actions `1password/load-secrets-action`, `1password/install-cli-action`. Env var names `OP_SERVICE_ACCOUNT_TOKEN`, `OP_CONNECT_HOST`, `OP_CONNECT_TOKEN`. Report names only.

## Check

Uses the endpoint and client checks from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
for h in my.1password.com my.1password.eu my.1password.ca events.1password.com cache.agilebits.com app-updates.agilebits.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key' | head -1; done
op --version; go version -m "$(command -v op)" | grep -E 'go1|tlsmlkem'          # op is Go. tlsmlkem=0 means classical
grep -rnoE 'op://|OP_SERVICE_ACCOUNT_TOKEN|OP_CONNECT_HOST|1password-credentials\.json|connect-(api|sync)' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
openssl s_client -connect <connect-host>:<https-port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # only if Connect serves HTTPS
```

| Host or part | Status, 8 December 2026 |
| --- | --- |
| `my.1password.com`, `.eu`, `.ca`, `my.ent.1password.com`, `start.1password.com`, `events.1password.com` and its `.eu`, `.ca`, `.ent` variants | `pq`. Both probes. |
| `cache.agilebits.com`, `downloads.1password.com`, `app-updates.1password.com` | `pq`. CLI and app downloads. |
| `app-updates.agilebits.com` (CLI release history, update checks `[inferred]`) | `classical`. Hybrid-only refused with alert 40. Owner `vendor`. No secrets cross it. |
| `op` 2.43.0 | `pq` client `[inferred]`. Built with go1.26.10, no `tlsmlkem=0`. |
| Connect server | `pq` from 1.8.3. Earlier releases are `classical` on its HTTPS listener. Owner `you`. |
| SDKs | Go: your Go toolchain. JS: the Node.js that runs it. Python: bundled Rust core with rustls and aws-lc-rs, `pq` `[inferred]`. |
| Vault key sharing | RSA-OAEP 2048. Items are AES-256-GCM. `classical`, owner `vendor`. Connect bearer tokens are ES256 JWTs (`auth-cert`). |

## Fix

1. `remote` Upgrade Connect to 1.8.3 or later. Pull the new `connect-api` and `connect-sync` tags and restart. Rollback: redeploy the previous tags.
2. `local` Pin runtimes for the SDKs: Go 1.24 or later, Node.js 24.5 or 22.20 or later. See [go.md](go.md), [nodejs.md](nodejs.md). Show the diff.
3. `local` Keep `op` current. Remove any `GODEBUG=tlsmlkem=0` from CI and shell config.
4. Record vault key sharing as `classical`, owner `vendor`. A stolen copy of 1Password's stored data plus a future quantum computer could unwrap vault keys `[inferred]`. Rotate the longest-lived secrets on a schedule so old copies go stale.
5. `key` Rotate `OP_SERVICE_ACCOUNT_TOKEN` and Connect tokens that were ever sent over a classical hop. Rollback: the old token stays valid until you revoke it.

## Verify

Rerun the host loop and the Connect probe. For the desktop app, capture its first ClientHello with `tshark -Y 'tls.handshake.type==1' -T fields -e tls.handshake.extensions_key_share_group` while it syncs. Expect `4588` (`X25519MLKEM768`) first.

## Quiet failures

- A load balancer or ingress in front of Connect decides its key exchange, not Connect.
- The SRP session layer on top of TLS is classical Diffie-Hellman. It adds nothing against a quantum attacker, so the TLS hybrid carries the protection.
- SSH keys stored in 1Password stay classical, see [openssh.md](openssh.md). For passkeys see [webauthn-passkeys.md](webauthn-passkeys.md).

## Sources

- https://1password.com/blog/post-quantum-cryptography
- https://1password.com/blog/post-quantum-tls-without-code-changes
- https://agilebits.github.io/security-design/deepKeys.html
- https://agilebits.github.io/security-design/sharedVaults.html
- https://releases.1password.com/developers/connect/
- https://app-updates.agilebits.com/product_history/CLI2
