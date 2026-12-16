# Render

As of: 2026-12-08
Bucket: key-exchange

Render has published no post-quantum statement, but every Render host checked on 8 December 2026 negotiated `X25519MLKEM768`. That includes `*.onrender.com`, the dashboard and API, and the external Postgres and Key Value endpoints. Render's public edge sits behind Cloudflare, its DDoS protection provider, which explains the result `[inferred]`. You own outbound calls from your services.

## Detect

- `render` on `PATH`. `render.yaml` (Blueprints may use another file name).
- Terraform: `render_web_service`, `render_static_site`, `render_postgres`. Hosts: `*.onrender.com`, `<region>-postgres.render.com`, `<region>-keyvalue.render.com`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls postgres -connect <region>-postgres.render.com:5432 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect <region>-keyvalue.render.com:6379 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Host, measured 8 December 2026 | Status |
| --- | --- |
| `*.onrender.com`, `render.com`, `dashboard.render.com`, `api.render.com` | `pq` |
| Custom domains | Same edge as `*.onrender.com` `[inferred]`. Run the check on yours. |
| External Postgres (`oregon`, `ohio`, `frankfurt`) on 5432 | `pq` |
| External Key Value (`oregon`) on 6379 | `pq` |
| Service outbound | Decided by your runtime. `unknown` until Verify passes. |

- Render makes no promise here. A host that passed today can change without notice, so check again before you report `pq`.

## Fix

1. `local` Node.js services: write `24` to `.node-version`. Services created before 21 October 2026 default to an older Node.js, and a `NODE_VERSION` variable in the dashboard overrides the file. Show the diff. See [nodejs.md](nodejs.md).
2. `local` Docker services: raise the base image so its OpenSSL is 3.5 or later. See [openssl.md](openssl.md).
3. `remote` A Render host that fails the check: no customer setting exists. Record it as `classical` with Render as owner and ask Render support.

## Verify

Rerun the checks above. For outbound, open a Shell on the service in the dashboard and run `node -p process.versions.openssl` or `python3 -c "print(__import__('ssl').OPENSSL_VERSION)"`. Then fetch `https://www.cloudflare.com/cdn-cgi/trace`. `kex=X25519MLKEM768` is `pq`.

## Quiet failures

- Cloudflare in front of Render covers the visitor hop only. The hop from that edge to Render's servers is not visible to you.
- A database client that links OpenSSL 3.0 or pins its groups stays classical against a `pq` Postgres host. See [postgresql.md](postgresql.md).

## Sources

- https://render.com/docs/node-version
- https://render.com/docs/custom-domains
- https://render.com/docs/tls
- https://render.com/docs/terraform-provider
- https://registry.terraform.io/providers/render-oss/render/latest/docs/data-sources/web_service
- https://render.com/changelog
