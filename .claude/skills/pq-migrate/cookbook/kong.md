# Kong Gateway, Kong AI Gateway, Konnect: client hop, upstream hop, FIPS builds

As of: 2026-12-13
Bucket: key-exchange

Kong Gateway and Kong AI Gateway use a bundled OpenSSL on two hops: client to Kong, and Kong to your upstreams and AI providers. Kong says standard builds that ship OpenSSL 3.5 most likely negotiate `X25519MLKEM768` with no setting, and its config templates set no curve list, so the OpenSSL default applies. FIPS builds and the open source 3.9 line cannot and are `classical`. Konnect's own hosts were `pq` on 13 December 2026.

## Detect

- `kong` on `PATH`, `kong.conf`, declarative `kong.yml`, images `kong/kong-gateway` and `kong`, packages `kong-enterprise-edition` and `kong-ai-gateway`, each with a `-fips` or `-fips-140-3` variant.
- Settings: `ssl_cipher_suite`, `ssl_protocols`, `fips`, `nginx_http_ssl_ecdh_curve`, `nginx_stream_ssl_ecdh_curve`, `nginx_*_ssl_conf_command`, and the same names in `KONG_` form.
- Konnect hosts: `cloud.konghq.com`, `<geo>.api.konghq.com`, `<prefix>.<geo>.cp.konghq.com`, `<prefix>.<geo>.tp.konghq.com`, `<id>.gateways.konggateway.com`.

## Check

```bash
kong version                                                                          # four parts, 3.x.y.z = Enterprise. See the table
/usr/local/openresty/nginx/sbin/nginx -V 2>&1 | grep -iE '(built|running) with OpenSSL' # the bundled library. 3.5+ needed. Path of a package install [inferred]
curl -s http://localhost:8001/ | grep -oE '"(version|ssl_cipher_suite|fips)":"?[^,"]*' | sort -u   # Admin API root, on the node
curl -s http://localhost:8001/fips-status                                             # FIPS packages: provider state
grep -rnE 'ssl_ecdh_curve|ssl_conf_command|ssl_cipher_suite|ssl_protocols|^fips|KONG_FIPS|-fips' /etc/kong/kong.conf . 2>/dev/null | cut -d: -f1,2
env | grep -oE '^KONG_(NGINX_[A-Z_]*SSL[A-Z_]*|SSL_[A-Z_]+|FIPS)'                      # names only
```

Then run both endpoint probes in [openssl.md](openssl.md#check) against each proxy listener, and from the Kong host against each upstream and AI provider host.

- `pq`: both probes print `X25519MLKEM768` on the listener. For the upstream hop: the build has OpenSSL 3.5, no `Groups` override drops the hybrid, and the upstream passes both probes `[inferred]`.
- `classical`, owner `you`: a release below the table, open source 3.9.x, a curve or `Groups` list without an ML-KEM group, `ssl_cipher_suite = custom` without `TLSv1.3`.
- `classical`, owner `vendor`: any FIPS package or image, with `fips` on or off. The FIPS provider has no ML-KEM.

| Series | First release with OpenSSL 3.5 |
| --- | --- |
| Kong Gateway 3.4, 3.10 LTS | 3.4.3.24, 3.10.0.9 |
| 3.11, 3.12 | 3.11.0.8, 3.12.0.4. From the changelog. Not in Kong's support table |
| 3.13 | 3.13.0.2. Support ends 18 December 2026 |
| 3.14 LTS, 3.15, 3.16 | Every release |
| Kong AI Gateway 2.x | 2.0.0 |
| Open source `kong` 3.9.x, through 3.9.5 | None. OpenSSL 3.2.3 |
| FIPS builds (`-fips`, `-fips-140-3`) | None. OpenSSL FIPS provider 3.0.9 or 3.1.2 |

| Konnect host, 13 December 2026, both probes | Status |
| --- | --- |
| `cloud.konghq.com`, `global.api.konghq.com`, `us`, `eu`, `au`, `in`, `sg` and `uk` `.api.konghq.com`, `us.identity.konghq.com`, `eu.identity.konghq.com`, `us.mesh.sync.konghq.com`, `us.control-plane.konghq.com`, `us.telemetry.konghq.com` | `pq`. |
| `konghq.com`, `developer.konghq.com`, `docs.konghq.com`, `packages.konghq.com`, `charts.konghq.com`, `get.konghq.com` | `pq`. |
| `<prefix>.<geo>.cp.konghq.com`, `<prefix>.<geo>.tp.konghq.com`, `<portal>.<geo>.kongportals.com` | `unknown` until the wire check runs on your host. |
| Dedicated Cloud Gateways, `<id>.gateways.konggateway.com` and custom domains | `unknown` until the wire check runs on your host. Kong runs and upgrades these nodes. No Kong statement on post-quantum for Dedicated Cloud Gateways was found. A refused probe is `classical`, owner `vendor`. |

## Fix

1. `remote` Upgrade each data plane to the latest patch of its series, at or above the table. Rollback: the previous package version or image tag.
2. `local` Remove a pinned curve list from `kong.conf`, or set the order explicitly. Show the diff. The `nginx_http_` line does not cover `stream_listen` listeners, so set both. In containers the same values go in `KONG_NGINX_HTTP_SSL_ECDH_CURVE` and `KONG_NGINX_STREAM_SSL_ECDH_CURVE`.
   ```ini
   nginx_http_ssl_ecdh_curve = X25519MLKEM768:X25519:prime256v1:secp384r1
   nginx_stream_ssl_ecdh_curve = X25519MLKEM768:X25519:prime256v1:secp384r1
   ```
3. `local` Upstream hop, only when a `Groups` override exists or you want it explicit. Set the Gateway Service protocol to `https`. The same line exists for `nginx_http_grpc_ssl_conf_command`, `nginx_stream_proxy_ssl_conf_command` and `nginx_stream_lua_ssl_conf_command`.
   ```ini
   nginx_http_proxy_ssl_conf_command = Groups X25519MLKEM768:X25519:prime256v1:secp384r1
   nginx_http_lua_ssl_conf_command = Groups X25519MLKEM768:X25519:prime256v1:secp384r1
   ```
4. `remote` Validate with `kong check <kong.conf>`, then `kong reload` or roll the containers. Rollback: restore the previous file or env values and reload.
5. FIPS builds: never swap a required FIPS build for a standard one to get the hybrid. Record as `classical`, owner `vendor`, with the refused probe as evidence. Kong says it is working on post-quantum for FIPS builds. Track the Gateway changelog and the FIPS page.
6. `remote` Open source 3.9.x has no release with OpenSSL 3.5. Move to a build in the table, or terminate client TLS in front of Kong with a hybrid proxy such as [nginx.md](nginx.md), [envoy.md](envoy.md) or [haproxy.md](haproxy.md) `[inferred]`. That covers the client hop only.

## Verify

Rerun both endpoint probes against each proxy listener after the reload. Kong's own test is the hybrid-only probe printing `Negotiated TLS1.3 group: X25519MLKEM768`. Rerun the upstream probes from the Kong host.

## Quiet failures

- Two hops. A hybrid client hop says nothing about the upstream. The upstream or AI provider host decides the second hop. See [openai-api.md](openai-api.md), [anthropic-api.md](anthropic-api.md), [aws-bedrock.md](aws-bedrock.md) and [azure-openai.md](azure-openai.md).
- Kong's post has typos in its hybrid-only example (`X25519MLKEM76`, two lines without `=`). Do not copy that block. A list with no classical group also locks out every client without ML-KEM.
- A load balancer or CDN in front of Kong terminates TLS first. Its stack decides the client hop.
- Data plane to control plane traffic (`cluster_control_plane`) is an outbound TLS client connection from the same bundled OpenSSL `[inferred]`.
- Kong Gateway 3.17 is not released on 13 December 2026. Its docs branch describes `ssl_cipher_suite = pqc`, `ssl_curves`, `proxy_ssl_curves`, `ssl_require_pqc` and a `/pqc-status` endpoint. Do not use them on 3.16 or older.
- Certificates stay RSA or ECDSA. See [private-pki-mtls.md](private-pki-mtls.md).

## Sources

- https://konghq.com/blog/engineering/post-quantum-cryptography-pqc-in-kong-api-ai-gateway
- https://developer.konghq.com/gateway/changelog/
- https://developer.konghq.com/ai-gateway/changelog/
- https://developer.konghq.com/gateway/configuration/
- https://developer.konghq.com/gateway/fips-support/
- https://developer.konghq.com/gateway/version-support-policy/
- https://developer.konghq.com/konnect-platform/network/
- https://developer.konghq.com/dedicated-cloud-gateways/reference/
- https://raw.githubusercontent.com/Kong/kong/3.9.5/.requirements
- https://raw.githubusercontent.com/Kong/kong/master/kong/templates/kong_defaults.lua
- https://raw.githubusercontent.com/Kong/developer.konghq.com/release/gateway-3.17/app/gateway/post-quantum-tls.md
