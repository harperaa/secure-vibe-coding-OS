# Bitwarden: clients, bw and bws CLIs, Secrets Manager, self-hosted, Vaultwarden

As of: 2026-12-08
Bucket: key-exchange

Every Bitwarden cloud host tested, US and EU, negotiated `X25519MLKEM768` on 8 December 2026. Two of Bitwarden's own clients still send classical key shares: the standalone `bw` binaries and `bws` with its SDKs. Organization, emergency access and account recovery keys are wrapped with RSA-2048 OAEP. Bitwarden plans hybrid ML-KEM for that in 2027, so that layer is `classical`, owner `vendor`.

## Detect

- CLIs: `bw` (Password Manager), `bws` (Secrets Manager), npm `@bitwarden/cli`. Env var names `BWS_ACCESS_TOKEN`, `BW_SESSION`, `BW_CLIENTID`, `BW_CLIENTSECRET`. Report names only.
- SDKs: PyPI `bitwarden-sdk`, Go `github.com/bitwarden/sdk-go`, npm `@bitwarden/sdk-napi`, crate `bitwarden`. Action `bitwarden/sm-action`. CRD `BitwardenSecret` (`operators.bitwarden.com`).
- Self-hosted: `bitwarden.sh`, `bwdata/config.yml`, images `bitwarden/self-host` or `ghcr.io/bitwarden/*`. Vaultwarden: image `vaultwarden/server`, `ROCKET_TLS`.

## Check

Uses the endpoint and client checks from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
for h in vault.bitwarden.com api.bitwarden.com identity.bitwarden.com vault.bitwarden.eu api.bitwarden.eu identity.bitwarden.eu; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key' | head -1; done
bw --version; bws --version; strings "$(command -v bw)" | grep -m1 -oE 'nodejs.org/download/release/v[0-9.]+'   # Node bundled in the standalone bw
grep -nE '^ *ssl_curves:' bwdata/config.yml 2>/dev/null                                                              # self-hosted override
openssl s_client -connect <self-host>:443 -servername <self-host> -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
```

| Host or part | Status, 8 December 2026 |
| --- | --- |
| `vault`, `api`, `identity`, `notifications`, `events`, `push`, `sso`, `scim` `.bitwarden.com`, the same on `.bitwarden.eu`, `icons.bitwarden.net`, `send.bitwarden.com` | `pq`. Both probes. |
| Web vault, browser extension, desktop (Electron) | Follow the browser or Chromium. See [browsers.md](browsers.md), [electron.md](electron.md). |
| `bw` standalone binaries 2026.11.1 | `classical`. Bundle Node 22.15.1 with OpenSSL 3.0.16. Owner `vendor`. |
| `bw` from npm `@bitwarden/cli` | Your Node.js decides. `pq` on Node 24.5 or 22.20 and later. Owner `you`. |
| `bws` 2.1.0, `bitwarden-sdk`, `sdk-go` | `classical`. rustls with the `ring` provider only. Owner `vendor` `[inferred]`. |
| Self-hosted, default config | Default `ssl_curves` is `X25519:X25519MLKEM768:prime256v1:secp384r1`. X25519 sits first, so expect `Peer Temp Key: X25519` `[inferred]`. Owner `you`. |
| Vaultwarden built-in TLS (`ROCKET_TLS`) | `classical` `[inferred]`. rustls with `ring` in `Cargo.toml`. Owner `you`. |
| Org keys, emergency access, account recovery, trusted devices | Items are AES-256-CBC-HMAC or XAES-256-GCM, not exposed. These keys are wrapped with RSA-2048 OAEP. `classical`, owner `vendor`. Hybrid ML-KEM planned for 2027. |

## Fix

1. `local` Replace the standalone `bw` with `npm i -g @bitwarden/cli` on Node 24.5 or later, in CI images too. Show the diff. See [nodejs.md](nodejs.md).
2. `remote` Self-hosted: set `ssl_curves: X25519MLKEM768:X25519:prime256v1:secp384r1` in `bwdata/config.yml`, then `./bitwarden.sh rebuild` and `./bitwarden.sh restart`. Rollback: restore the old line, rebuild, restart.
3. `remote` Vaultwarden: turn off `ROCKET_TLS` and terminate TLS in a proxy with OpenSSL 3.5, as in [nginx.md](nginx.md) or [caddy.md](caddy.md). Rollback: set `ROCKET_TLS` again.
4. Record `bws` and the SDKs as `classical`, owner `vendor`, until a release links `aws-lc-rs`. Keep them on a network path you trust.
5. Record RSA key sharing as `classical`, owner `vendor`. Recheck after Bitwarden ships hybrid ML-KEM.
6. `key` Rotate `BWS_ACCESS_TOKEN` values used from `bws` over the internet once a hybrid release ships. Rollback: keep the old token until the new one works.

## Verify

Rerun the host loop and the self-hosted probe. Expect `X25519MLKEM768` on both. The npm `bw` passes the Node client check in [openssl.md](openssl.md#client-check).

## Quiet failures

- A reverse proxy in front of Bitwarden or Vaultwarden decides the key exchange, not the containers. Vaultwarden uses the same client-side design, so the RSA sharing layer applies there too.

## Sources

- https://bitwarden.com/blog/delivering-post-quantum-cryptography/
- https://bitwarden.com/help/bitwarden-security-white-paper/
- https://github.com/bitwarden/sdk-internal/issues/1252
- https://github.com/bitwarden/server/blob/main/util/Setup/NginxConfigBuilder.cs
- https://github.com/bitwarden/sdk-sm/blob/main/Cargo.lock
- https://github.com/dani-garcia/vaultwarden/blob/main/Cargo.toml
