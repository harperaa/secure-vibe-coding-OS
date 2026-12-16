# Heroku

As of: 2026-12-08
Bucket: key-exchange

Heroku's routers offer `X25519MLKEM768`, `SecP256r1MLKEM768` and `SecP384r1MLKEM1024` on TLS 1.3 since 4 December 2026. This covers `*.herokuapp.com`, custom domains, and Fir and Cedar Private Spaces, with no setting to change. You own outbound calls from dynos, which the stack and the language runtime decide, and Heroku Postgres has no published status.

## Detect

- `heroku` on `PATH`. `Procfile`, `app.json` with a `stack` key.
- Terraform: `heroku_app`, `heroku_domain`, `heroku_ssl`, `heroku_space`, `heroku_app_feature`. Hosts: `*.herokuapp.com`, `*.herokudns.com`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
heroku stack -a <app>                              # heroku-24 = OpenSSL 3.0, heroku-26 = OpenSSL 3.5
heroku features -a <app> | grep spaces-tls         # Cedar Private Spaces only
heroku config:get DATABASE_URL -a <app> | sed -nE 's|.*@([^:/]+):?([0-9]*)/.*|\1 \2|p'   # host and port only; prints nothing if the pattern misses
openssl s_client -starttls postgres -connect <db-host>:5432 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Host or hop, measured 8 December 2026 | Status |
| --- | --- |
| `*.herokuapp.com` app, `www.heroku.com`, `dashboard.heroku.com`, `api.heroku.com`, `id.heroku.com`, `devcenter.heroku.com` | `pq` |
| Custom domains, Private Spaces | `pq` per Heroku. The cipher suite features do not change TLS 1.3 groups. |
| Node.js in a dyno | Bundles its own OpenSSL. 22.20+ and 24.5+ are `pq`. See [nodejs.md](nodejs.md). |
| Python, Ruby, PHP in a dyno | Use the stack's OpenSSL `[inferred]`. `heroku-24` is `classical`, `heroku-26` can offer the hybrid. |
| Heroku Postgres | `unknown`. Run the STARTTLS check above. |

## Fix

1. `local` Node.js apps: set `"engines": { "node": "24.x" }` in `package.json`. Show the diff, then deploy.
2. `remote` Other languages: move the app to the `heroku-26` stack, which ships OpenSSL 3.5.
   ```bash
   heroku stack:set heroku-26 -a <app>
   git push heroku main
   ```
   Test on a staging app first. Rollback: `heroku stack:set heroku-24 -a <app>`, push again, or `heroku rollback -a <app>`.
3. Heroku Postgres classical: no customer setting exists. Record it with Heroku as owner.

## Verify

Rerun the endpoint check against each custom domain. For dynos, run `heroku run -a <app> -- node -p process.versions.openssl` or `python -c "print(__import__('ssl').OPENSSL_VERSION)"`. Then fetch `https://www.cloudflare.com/cdn-cgi/trace` from the dyno. `kex=X25519MLKEM768` is `pq`.

## Quiet failures

- Code that pins `set_ecdh_curve`, `ecdhCurve` or a group list stays classical on any stack. See [python.md](python.md) and [nodejs.md](nodejs.md).
- Add-ons (Redis, Kafka, search) are their own TLS endpoints. Check each host with [openssl.md](openssl.md#check). Server-side facts are in [redis.md](redis.md), [kafka.md](kafka.md) and [elasticsearch.md](elasticsearch.md).

## Sources

- https://devcenter.heroku.com/changelog-items/3976
- https://devcenter.heroku.com/articles/http-routing
- https://devcenter.heroku.com/articles/routing-in-private-spaces
- https://devcenter.heroku.com/articles/stack-packages
- https://registry.terraform.io/providers/heroku/heroku/latest/docs/resources/app_feature
