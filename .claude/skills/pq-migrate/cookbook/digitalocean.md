# DigitalOcean: API, Spaces, App Platform, load balancers, managed databases, Droplets

As of: 2026-12-13
Bucket: key-exchange

The API, the control panel, Container Registry, the Spaces CDN and the Functions hosts negotiated `X25519MLKEM768` on 13 December 2026. The Spaces origin endpoints (`<region>.digitaloceanspaces.com`) refused a hybrid-only offer in all six regions tested and negotiate X25519, so they are `classical` with DigitalOcean as owner, and no setting changes that. You control Droplets, passthrough load balancers, the runtime behind `doctl` and SDK calls, and what you encrypt before upload. No DigitalOcean statement on post-quantum was found.

## Detect

- `doctl` on `PATH`. `.do/app.yaml`. Terraform `digitalocean_*` resources.
- Hosts: `api.digitalocean.com`, `*.digitaloceanspaces.com`, `*.ondigitalocean.app`, `*.db.ondigitalocean.com`, `registry.digitalocean.com`, `*.doserverless.co`.
- SDKs: Go `github.com/digitalocean/godo`, PyPI `pydo`. Any S3 client with its endpoint set to a Spaces host: `aws s3 --endpoint-url`, `s3cmd`, `rclone`, a Terraform `s3` backend.
- Env var names: `DIGITALOCEAN_ACCESS_TOKEN`, `DIGITALOCEAN_TOKEN`, `SPACES_ACCESS_KEY_ID`, `SPACES_SECRET_ACCESS_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Run both probes for each host.

```bash
grep -rnoE '[a-z0-9-]+\.digitaloceanspaces\.com|ondigitalocean\.(app|com)|api\.digitalocean\.com|digitalocean_[a-z_]+' --exclude-dir=node_modules --exclude-dir=.terraform . | cut -d: -f1,3 | sort -u
doctl version                                            # 2.17.0 is built with Go 1.26.10
go version -m "$(command -v doctl)" | head -1            # toolchain of the installed binary, see go.md
openssl s_client -connect <region>.digitaloceanspaces.com:443 -servername <region>.digitaloceanspaces.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
openssl s_client -connect <app>.ondigitalocean.app:443 -servername <app>.ondigitalocean.app -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
openssl s_client -starttls postgres -connect <cluster-host>:25060 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'   # PostgreSQL. Use -starttls mysql for MySQL, no -starttls for the others
```

| Host or service, 13 December 2026 | Status |
| --- | --- |
| `api.digitalocean.com`, `cloud.digitalocean.com`, `registry.digitalocean.com` | `pq` |
| Spaces origin: `nyc3`, `sfo3`, `ams3`, `fra1`, `sgp1` and `syd1` `.digitaloceanspaces.com` | `classical`. Hybrid-only offer refused with a handshake failure alert. X25519. Owner DigitalOcean. |
| Spaces CDN, `<bucket>.<region>.cdn.digitaloceanspaces.com` | `pq`. Probed on DigitalOcean's own `api-engineering.nyc3` bucket. |
| Functions (`faas-nyc1-2ef2e6cc.doserverless.co`), inference (`inference.do-ai.run`) | `pq` |
| Package repos: `repos-droplet.digitalocean.com`, `repos.insights.digitalocean.com`, `mirrors.digitalocean.com` | `pq` |
| App Platform default domains, `*.ondigitalocean.app` | `unknown` until the wire check runs on your app. The sample host in the docs does not resolve. One third-party probe of an app got the hybrid on 3 December 2026 `[reported]`. |
| Load balancers, TLS termination | `unknown` until the wire check runs on your load balancer. The docs say TLS 1.2 and 1.3 only and list no key exchange groups and no setting for them. |
| Load balancers, passthrough (443 to 443) | Decided by the TLS on your Droplets. |
| Managed databases, `*.db.ondigitalocean.com:25060` | `unknown` until the wire check runs on your cluster. Managed MySQL 8.4 is `classical` on any client, because the engine hard-codes its curves `[reported]`. See [mysql.md](mysql.md), [postgresql.md](postgresql.md), [redis.md](redis.md), [mongodb.md](mongodb.md), [kafka.md](kafka.md). |
| Kubernetes (DOKS) API server | `unknown` until checked on your cluster. See [kubernetes.md](kubernetes.md). |
| Droplets | Your OS and packages. See [openssl.md](openssl.md) and [openssh.md](openssh.md). |
| `doctl` | Go binary. 2.17.0 (10 December 2026) is built with Go 1.26.10, which offers the hybrid. See [go.md](go.md). |

## Fix

1. `local` Spaces uploads and private reads use the origin endpoint. There is no fix on the endpoint. Record it as `classical`, owner `vendor`, with the refused probe as evidence. Encrypt sensitive objects before upload with [age.md](age.md) or [symmetric.md](symmetric.md).
2. `remote` Public downloads from Spaces: turn on the CDN and hand out the CDN URL. This covers the client hop only.
   ```bash
   doctl compute cdn create https://<bucket>.<region>.digitaloceanspaces.com
   ```
   Rollback: `doctl compute cdn delete <cdn-id>` and return to the origin URLs.
3. `remote` A load balancer that fails the check: change the forwarding rule to passthrough and terminate TLS on the Droplets with OpenSSL 3.5 or later. You lose sticky sessions and the managed Let's Encrypt certificate. Rollback: restore the termination rule.
4. `os` Droplets. The engineer runs this: [openssl.md](openssl.md) fixes 2 and 4, [openssh.md](openssh.md) fixes 1 and 4.
5. `local` API calls from your own code use the runtime's TLS, not `doctl`. See [go.md](go.md), [python.md](python.md), [nodejs.md](nodejs.md), [curl-git-https.md](curl-git-https.md).
6. `remote` A managed database or App Platform domain that fails the check: record it as `classical`, owner `vendor`. For databases, connect over the VPC network with the `private-` host so the traffic stays off the public internet `[inferred]`.

## Verify

Rerun the endpoint check for each host: the Spaces CDN URL, the load balancer domain, the app domain and each database host.

## Quiet failures

- `api.digitalocean.com` passing says nothing about Spaces. Backups, logs and Terraform state often sit in Spaces and cross the classical origin endpoint.
- S3 tools and presigned URLs use the origin endpoint by default, even when the CDN is on.
- The hop from the CDN to the Spaces origin is DigitalOcean's. It cannot be measured from outside.
- HTTP/3 on a load balancer is a separate handshake over UDP. Check it with the QUIC variant in [openssl.md](openssl.md#check).
- A load balancer that terminates TLS decides the client hop. A hybrid Droplet behind it changes nothing for clients.
- Managed Let's Encrypt certificates on load balancers are ECDSA P-256. That is `auth-cert`, and no public CA issues post-quantum certificates yet.

## Sources

- https://docs.digitalocean.com/products/networking/load-balancers/details/limits/
- https://docs.digitalocean.com/products/networking/load-balancers/details/features/
- https://docs.digitalocean.com/products/spaces/how-to/enable-cdn/
- https://docs.digitalocean.com/reference/doctl/reference/compute/cdn/create/
- https://docs.digitalocean.com/reference/api/reference/databases/
- https://docs.digitalocean.com/reference/pydo/reference/apps/create/
- https://docs.digitalocean.com/products/functions/how-to/create-functions/
- https://github.com/digitalocean/doctl/releases/latest
- https://github.com/digitalocean/doctl/blob/v2.17.0/go.mod
- https://github.com/AFixt/livechat/issues/216
