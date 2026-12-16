# Netlify

As of: 2026-12-08
Bucket: key-exchange

Netlify's edge offers hybrid ML-KEM key exchange to every site by default, and `api.netlify.com` follows the same standard. Custom domains, `*.netlify.app`, `app.netlify.com` and `api.netlify.com` all negotiated `X25519MLKEM768` on 8 December 2026. Netlify says the two other hops are yours: proxies to your own origins, and outbound calls from Functions.

## Detect

- `netlify` on `PATH`. `netlify.toml`, `_redirects`, `@netlify/functions` in `package.json`, a `netlify/edge-functions/` directory.
- Terraform: `netlify_environment_variable`, `netlify_site_domain_settings`. Hosts: `*.netlify.app`, `api.netlify.com`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
netlify env:get AWS_LAMBDA_JS_RUNTIME             # empty = functions follow the build's Node.js version
cat .nvmrc .node-version 2>/dev/null              # the build's Node.js version
grep -nE 'to *= *"https?://|^/[^ ]* +https?://[^ ]+ +200' netlify.toml _redirects 2>/dev/null   # proxy rules to outside origins
```

| Host or hop, measured 8 December 2026 | Status |
| --- | --- |
| Custom domains, `*.netlify.app`, `app.netlify.com`, `api.netlify.com` | `pq` |
| Functions outbound | Decided by the AWS Lambda Node.js runtime the function runs on. Default is the build's Node.js version, with a fallback of Node.js 24. |
| Edge Functions outbound | Run on Deno, not Node's OpenSSL. `unknown` until Verify passes. |
| Proxy rules (status 200 to an outside URL) | Decided by your origin. Netlify says to support `X25519MLKEM768` there, with P-384 as fallback. |

## Fix

1. `local` Pin the build to Node.js 24 in `.nvmrc` (`24`) so functions follow it. Show the diff, then redeploy. Node.js 22 below 22.20 and Node.js 20 are classical. See [nodejs.md](nodejs.md).
2. `remote` Or set the functions runtime directly. It cannot go in `netlify.toml`:
   ```bash
   netlify env:set AWS_LAMBDA_JS_RUNTIME nodejs24.x
   ```
   Then redeploy. Rollback: `netlify env:unset AWS_LAMBDA_JS_RUNTIME` and redeploy.
3. `remote` Proxied origins: make each origin post-quantum with its own cookbook ([nginx.md](nginx.md), [aws.md](aws.md), [cloudflare.md](cloudflare.md)).

## Verify

Rerun the endpoint check against each custom domain. For a function, deploy a preview with a temporary function that returns `process.versions.openssl` and the `kex=` line from `fetch('https://www.cloudflare.com/cdn-cgi/trace')`. `kex=X25519MLKEM768` is `pq`. Do the same from an Edge Function. Remove both after.

## Quiet failures

- AWS publishes no OpenSSL version for its Lambda Node.js runtimes. Community tests report `nodejs24.x` offers the hybrid `[reported]`. Trust the Verify step, not the runtime name.
- Netlify certificates, including uploaded ones, still sign classically. That is the `auth-cert` bucket.
- Lambda compatibility mode functions stop deploying on 1 July 2027. Moving them changes the runtime, so verify again.

## Sources

- https://www.netlify.com/blog/netlify-post-quantum-posture/
- https://docs.netlify.com/build/functions/configuration/
- https://cli.netlify.com/commands/env/
- https://github.com/aws/aws-lambda-roadmap/issues/161
- https://registry.terraform.io/providers/netlify/netlify
