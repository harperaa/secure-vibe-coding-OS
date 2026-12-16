# Vercel

As of: 2026-12-08
Bucket: key-exchange

Vercel offers `X25519MLKEM768` to every visitor by default since 7 November 2025. Custom domains, `*.vercel.app`, `vercel.com` and `api.vercel.com` all negotiated it on 8 December 2026. Vercel owns the visitor hop. You own the outbound calls your functions make, and the external origins you rewrite to.

## Detect

- `vercel` on `PATH`. `vercel.json`, a `.vercel/` directory, `@vercel/functions` in `package.json`.
- Terraform: `vercel_project`, `vercel_project_domain`. Hosts: `*.vercel.app`, `api.vercel.com`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
grep -n '"node"' package.json                     # engines.node overrides the project setting
grep -rn 'node_version' --include='*.tf' .         # Terraform project setting
grep -nE '"destination": *"https?://' vercel.json  # rewrites to origins outside Vercel
```

| Host, measured 8 December 2026 | Status |
| --- | --- |
| Custom domains (`nextjs.org`, a customer site), `*.vercel.app`, `vercel.com`, `api.vercel.com`, `v0.app` | `pq` |
| Function outbound, Node.js 22.x, 24.x, 26.x | `pq` by default. Vercel patched earlier 22 and 24 releases. |
| Function outbound, Python | Rolling out. Vercel says no customer action is needed. Treat it as `unknown` until Verify passes. |
| External rewrite origins | `unknown`. Vercel publishes nothing about this hop. Check the origin itself. |

- The project's Node.js version comes from `engines.node`, then Project Settings > Build and Deployment > Node.js Version. Vercel offers 22.x, 24.x and 26.x. Minor updates roll out automatically.

## Fix

1. `local` A project still pinned to Node.js 20 or older: set `"engines": { "node": "24.x" }` in `package.json`, or `node_version = "24.x"` on `vercel_project`. The Terraform provider rejected `26.x` as of v5.24.1 `[reported]`. Show the diff, then redeploy.
2. `remote` External rewrite origins: make the origin itself post-quantum with its own cookbook ([nginx.md](nginx.md), [aws.md](aws.md), [cloudflare.md](cloudflare.md)). Rollback: that cookbook's rollback.
3. Outbound calls to services outside Vercel are only `pq` if that service accepts the hybrid. Check each one with the endpoint check in [openssl.md](openssl.md#check).

## Verify

Rerun the endpoint check against each custom domain. For functions (`remote`, ask first: this creates a deployment), deploy a preview with a temporary route that returns `process.versions.openssl` and the `kex=` line from `fetch('https://www.cloudflare.com/cdn-cgi/trace')`. `kex=X25519MLKEM768` is `pq`. Remove the route after.

## Quiet failures

- An existing deployment keeps the runtime it was built with `[inferred]`. Raising the version only helps after a redeploy.
- `ecdhCurve` or `groups` set in your own `https.Agent` or database driver overrides the Node.js default. See [nodejs.md](nodejs.md).
- Vercel's certificates still sign with RSA-2048. That is the `auth-cert` bucket, not key exchange.

## Sources

- https://vercel.com/changelog/post-quantum-crypto
- https://vercel.com/docs/cdn-security/encryption
- https://vercel.com/blog/vercels-response-to-the-nsa-guidance-on-post-quantum-cryptography
- https://vercel.com/docs/functions/runtimes/node-js/node-js-versions
- https://registry.terraform.io/providers/vercel/vercel/latest/docs/resources/project
- https://github.com/vercel/terraform-provider-vercel/issues/658
