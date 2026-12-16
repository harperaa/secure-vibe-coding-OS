# Fastly

As of: 2026-12-08
Bucket: key-exchange

Fastly offers `X25519MLKEM768` to visitors on every TLS 1.3 configuration, and has since a rollout that began in April 2025. Two hops stay yours. The shared `*.global.ssl.fastly.net` and `*.freetls.fastly.net` names stop at TLS 1.2, so they are classical. The origin hop on VCL services is opt-in through `ssl_enable_pq_kex`. Compute services already use it.

## Detect

- `fastly` on `PATH`. `fastly.toml`, `@fastly/js-compute` in `package.json`.
- Terraform: `fastly_service_vcl`, `fastly_service_compute`, `fastly_tls_subscription`. Hosts: `*.global.ssl.fastly.net`, `*.freetls.fastly.net`, `*.sni.global.fastly.net`, `*.map.fastly.net`, `*.edgecompute.app`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
dig +short CNAME <your-domain>                       # global.ssl or freetls = TLS 1.2 shared name
fastly service backend describe --service-id <id> --version active --name <backend> --json | grep -iE 'pq|tls_?version'
grep -rnE 'ssl_enable_pq_kex|max_tls_version' --include='*.tf' --include='*.vcl' .
openssl s_client -connect <origin-host>:443 -servername <origin-host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Host or hop, measured 8 December 2026 | Status |
| --- | --- |
| Custom domains on TLS 1.3 configurations (`pypi.org`, `www.python.org`), `t.sni` and `j.sni` names | `pq` |
| `www.fastly.com`, `api.fastly.com`, `manage.fastly.com`, `*.edgecompute.app` | `pq` |
| `*.global.ssl.fastly.net`, `*.freetls.fastly.net` | `classical`. TLS 1.3 refused. |
| Origin hop, VCL service | `pq` only with `ssl_enable_pq_kex` on, max TLS 1.3, and a `pq` origin. |
| Origin hop, Compute service | On by default. Still needs a `pq` origin. |

## Fix

1. `remote` Origin hop on a VCL service. CLI v17.3.0 or later:
   ```bash
   fastly service backend update --service-id <id> --version active --name <backend> --ssl-enable-pq-kex=true --autoclone
   fastly service version activate --service-id <id> --version latest
   ```
   Terraform provider 10.5.0 or later: `ssl_enable_pq_kex = true` and `max_tls_version = "1.3"` in each `backend` block. Rollback: `fastly service version activate --service-id <id> --version <previous>`. Older CLIs name it `service-version`.
2. `remote` A domain on a shared `global.ssl` or `freetls` name: add your own domain with a Fastly TLS subscription on a TLS 1.3 configuration, then move traffic to it. Rollback: point DNS back.
3. `remote` The origin itself must offer the hybrid on TLS 1.3. Use its own cookbook, such as [nginx.md](nginx.md) or [aws.md](aws.md).

## Verify

Rerun the endpoint check on each domain and on each origin. Confirm the active version shows the PQ setting with the `describe` command.

## Quiet failures

- Fastly said the origin setting becomes the default for all customers the week of 7 December 2026. A third party reports 11 December, and only when max TLS is 1.3 `[reported]`. Check the active version, do not assume.
- Origins on TLS 1.2 stay classical with the setting on. Fastly falls back to classical key exchange without an error.

## Sources

- https://www.fastly.com/blog/post-quantum-key-exchange-origins
- https://www.fastly.com/blog/future-proofing-tls-encryption-against-quantum-threats
- https://www.fastly.com/documentation/guides/concepts/routing-traffic-to-fastly/
- https://www.fastly.com/documentation/guides/getting-started/hosts/working-with-hosts/
- https://www.fastly.com/documentation/reference/changes/2026/12/cli-v17.3.0/
- https://www.fastly.com/documentation/reference/cli/service/version/activate/
- https://www.fastly.com/documentation/reference/changes/2026/12/terraform-provider-fastly-10.5.0/
- https://github.com/open-contracting/deploy/issues/702
