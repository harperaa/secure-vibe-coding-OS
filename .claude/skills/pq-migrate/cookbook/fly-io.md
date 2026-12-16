# Fly.io

As of: 2026-12-08
Bucket: key-exchange

Fly Proxy negotiated `X25519MLKEM768` for a custom domain and for `*.fly.dev` on 8 December 2026. On 6 December the same proxy still picked X25519 for a custom domain. Fly has announced no rollout, so check your own domain. Fly owns the proxy hop when it terminates TLS. You own TLS when you pass TCP through, outbound calls from Machines, and the WireGuard private network.

## Detect

- `flyctl` on `PATH`. `fly.toml`.
- Hosts: `*.fly.dev`, `*.flycast`, `*.internal`, `api.machines.dev`, `registry.fly.io`, `fly.storage.tigris.dev`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect <app>.fly.dev:443 -servername <app>.fly.dev -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
fly certs list -a <app>                            # custom domains served by Fly Proxy
grep -nE 'handlers|versions|\[http_service\]|\[\[services\]\]' fly.toml   # "tls" in handlers = Fly terminates TLS
```

| Host, measured 8 December 2026 from one US region | Status |
| --- | --- |
| Custom domain on Fly Proxy, `debug.fly.dev`, `fly.io` | `pq`. Proxy build dated 2026-12-07. |
| `api.fly.io`, `api.machines.dev`, `registry.fly.io` | `pq` |
| `fly.storage.tigris.dev` | `pq` |
| TCP passthrough (no `tls` handler) | Decided by your app's TLS library. |
| Machines outbound | Decided by the runtime in your image. See [openssl.md](openssl.md#check). |

- A custom domain or region that still fails is mid-rollout. That is `classical` with Fly as owner until the check passes.

## Fix

1. `remote` Custom domain still classical: ask Fly support with the check output, and rerun the check later. Rollback: none needed.
2. `local` Or terminate TLS in your app. Remove `tls` from `handlers` in `fly.toml`, keep `proxy_proto` for client IPs, and serve TLS with Go 1.24+, Node.js 24, or OpenSSL 3.5. Show the diff. Rollback: restore the old `fly.toml` and `fly deploy`. You then own certificate renewal.
3. `local` Base images on OpenSSL 3.0 make Machines outbound classical. Raise the base image. See [openssl.md](openssl.md) and [nodejs.md](nodejs.md).

## Verify

Rerun both endpoint checks. Run them again from another network or region, since edges roll out at different times. For outbound, run `fly ssh console -a <app> -C "node -p process.versions.openssl"` or the Python equivalent.

## Quiet failures

- `*.fly.dev` passing says nothing about your custom domain on another edge.
- `tls_options` with `versions = ["TLSv1.2"]` blocks TLS 1.3, so no hybrid. Fly has no setting for key exchange groups.
- The 6PN private network and `fly wireguard` peers are WireGuard tunnels, which are classical. See [wireguard.md](wireguard.md).

## Sources

- https://docs.fly.io/networking/services
- https://docs.fly.io/networking/private-networking

- https://community.fly.io/t/post-quantum-tls-x25519mlkem768-on-fly-proxy/29240
- https://community.fly.io/t/post-quantum-tls-x25519mlkem768-on-the-fly-edge-machines-api-and-tigris/29254
