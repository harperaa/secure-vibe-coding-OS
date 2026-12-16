# Cloudflare

As of: 2026-12-07
Bucket: key-exchange

Cloudflare negotiates hybrid post-quantum key exchange with visitors by default, and with origins that support it. The edge is rarely the gap. The origin connection is.

## Detect

- A zone on Cloudflare, `wrangler.toml`, `cloudflared`, or `cloudflare_*` resources in Terraform.

## Check

```bash
curl -s https://<your-domain>/cdn-cgi/trace | grep -E '^(kex|tls)='    # describes your client to the edge
openssl s_client -connect <origin-host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"   # the origin itself
cloudflared --version
```

- The first command shows `kex=X25519MLKEM768` when your client supports it. `kex=X25519` means your client is classical, not Cloudflare. macOS system `curl` is classical.
- `pq` for the zone needs the origin check to pass too.

## Fix

1. `remote` Make the origin post-quantum with its own cookbook: [nginx.md](nginx.md), [haproxy.md](haproxy.md), [caddy.md](caddy.md), [traefik.md](traefik.md), [aws.md](aws.md). Cloudflare then prefers post-quantum to that origin automatically.
2. `remote` Set SSL mode to Full (strict). A Flexible zone sends plain HTTP to the origin, which no key exchange protects.
3. `key` Origin authentication: ML-DSA is available through Authenticated Origin Pulls. Use it when you rebuild origin mTLS.
4. `local` Cloudflare Tunnel: current `cloudflared` prefers post-quantum key exchange over QUIC and falls back to classical. The `--post-quantum` flag removes the fallback, so the tunnel fails closed instead of going classical.

## Verify

Rerun the origin check. From a post-quantum client (current Chrome or Firefox), DevTools > Security shows `X25519MLKEM768` for the connection.

## Quiet failures

- AI Gateway (`gateway.ai.cloudflare.com`) passed both probes on 8 December 2026. Its own hop to the model provider is not documented, so record it `unknown`, owner Cloudflare, and check the provider host in its own cookbook.
- An origin that accepts direct traffic bypassing Cloudflare.
- Workers `fetch()` calls to third-party APIs. Those are outbound connections with the third party's key exchange.

## Sources

- https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-to-origin/
- https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/
- https://blog.cloudflare.com/post-quantum-authentication-to-origins/
- https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/cloudflared-parameters/run-parameters/
