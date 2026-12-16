# Railway

As of: 2026-12-08
Bucket: key-exchange

Railway has published no post-quantum statement, but its edge proxy negotiated `X25519MLKEM768` for `*.up.railway.app`, for `railway.com` and for the API on 8 December 2026. Railway owns that visitor hop. You own three others: the TCP proxy, where your database's own TLS decides, the WireGuard private network, and outbound calls from your services.

## Detect

- `railway` on `PATH`. `railway.json`, `railway.toml`.
- Hosts: `*.up.railway.app`, `*.proxy.rlwy.net`, `*.railway.internal`, `backboard.railway.com`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls postgres -connect <name>.proxy.rlwy.net:<port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
grep -rnE 'proxy\.rlwy\.net|railway\.internal' --exclude-dir=node_modules .   # which hops the code uses
```

| Host or hop, measured 8 December 2026 | Status |
| --- | --- |
| `*.up.railway.app`, `railway.com` (edge proxy `railway-hikari`) | `pq` |
| `backboard.railway.com` (API) | `pq` |
| Custom domains | Same edge proxy `[inferred]`. Run the check on yours. |
| TCP proxy `*.proxy.rlwy.net` | Raw TCP. Your database container terminates TLS and decides. |
| Private network `*.railway.internal` | WireGuard, which is classical. Railway tells you to use plain `http://` inside it. |
| Service outbound | Decided by your runtime. `unknown` until Verify passes. |

## Fix

1. `local` Node.js services: set `"engines": { "node": "24.x" }` in `package.json`. Docker services: raise the base image to one with OpenSSL 3.5. Show the diff. See [nodejs.md](nodejs.md) and [openssl.md](openssl.md).
2. `remote` Database behind the TCP proxy classical: deploy a database image whose OpenSSL is 3.5 or later, or turn public access off and reach it only over the private network. Rollback: redeploy the previous image, or turn public access back on.
3. Private network traffic with secrets in it: send it over TLS from a post-quantum client and server anyway, inside the WireGuard tunnel `[inferred]`.

## Verify

Rerun the checks. For outbound, run `railway ssh` into the service, print `node -p process.versions.openssl` or the Python equivalent, then fetch `https://www.cloudflare.com/cdn-cgi/trace`. `kex=X25519MLKEM768` is `pq`.

## Quiet failures

- Databases now deploy private by default. Turning on public access creates a TCP proxy and a `*_PUBLIC_URL` variable that clients outside Railway may use `[reported]`.
- Railway makes no promise about its edge groups. Check again before you report `pq`.

## Sources

- https://railway.com/changelog/2024-09-06-edge-improvements
- https://docs.railway.com/networking/private-networking/how-it-works
- https://station.railway.com/questions/data-protection-specifics-for-postgres-v-438d6699
- https://bex.co/blog/2026/09/11/railway-private-databases-connection-string-migration
