# OVHcloud: API, Public Cloud (OpenStack), Object Storage, KMS, load balancers

As of: 2026-12-13
Bucket: key-exchange

The OVHcloud API and the Control Panel hosts spoke TLS 1.2 only on 13 December 2026, so they are `classical` with OVHcloud as owner. Object Storage differs by region and by endpoint family: some hosts negotiated `X25519MLKEM768`, some refused it, and some answered both ways from one address. KMS accepted P-256 and P-384 only. The engineer controls which storage region holds sensitive data, encryption before upload, and their own instances.

## Detect

- `ovhcloud`, `okms` and `openstack` on `PATH`. `ovh.conf`, `clouds.yaml`.
- Terraform: provider `ovh/ovh` (`ovh_cloud_project_*`), or the OpenStack provider with an `auth.cloud.ovh.net` auth URL.
- SDKs: PyPI `ovh`, npm `@ovhcloud/node-ovh`, Go `github.com/ovh/go-ovh`. Any S3 SDK or `rclone` remote pointed at an OVHcloud endpoint.
- Hosts: `api.ovh.com`, `eu.api.ovh.com`, `ca.api.ovh.com`, `api.us.ovhcloud.com`, `*.cloud.ovh.net`, `*.cloud.ovh.us`, `*.okms.ovh.net`, `*.k8s.ovh.net`.
- Env var names: `OVH_ENDPOINT`, `OVH_APPLICATION_KEY`, `OVH_APPLICATION_SECRET`, `OVH_CONSUMER_KEY`, `OS_AUTH_URL`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Run each probe six times, because one address can serve hybrid and classical connections:

```bash
grep -rnoE '[a-z0-9.-]*api\.ovh\.com|api\.us\.ovhcloud\.com|[a-z0-9.-]+\.(cloud|okms|k8s)\.ovh\.(net|us)|OVH_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.terraform . | cut -d: -f1,3 | sort -u
ovhcloud version
for h in eu.api.ovh.com auth.cloud.ovh.net s3.<region>.io.cloud.ovh.net storage.<region>.cloud.ovh.net <region>.okms.ovh.net; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s:\n' $h $g; for i in 1 2 3 4 5 6; do openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|Peer Temp Key: [A-Za-z0-9, ]+|alert number [0-9]+' || echo 'no handshake'; done | sort | uniq -c; done; done
```

| Host class | Status, 13 December 2026 |
| --- | --- |
| API: `api.ovh.com`, `eu.api.ovh.com`, `ca.api.ovh.com`, `api.us.ovhcloud.com` | `classical`. TLS 1.2 only, alert 70 on any TLS 1.3 offer. Owner `vendor`. |
| Control Panel and sign-in: `www.ovh.com`, `manager.eu.ovhcloud.com`, `manager.us.ovhcloud.com`, `ca.ovh.com`, `us.ovhcloud.com` | `classical`. TLS 1.2 only. Owner `vendor`. |
| OpenStack identity: `auth.cloud.ovh.net` | `classical`. TLS 1.2 only. Owner `vendor`. `auth.cloud.ovh.us` is mixed: hybrid on most connections, TLS 1.2 on the rest. |
| OpenStack services | `classical`. Compute, network, image and volume hosts (`gra11`, `bhs5`, `us-east-va-1`) are TLS 1.2 only. `key-manager.gra`, `load-balancer.gra11` and Horizon are TLS 1.3 with X25519, alert 40 on hybrid-only. Owner `vendor`. |
| Object Storage S3, `s3.<region>.io.cloud.ovh.net` and `.ovh.us` | `pq`: `de`, `eu-west-par`, `eu-south-mil`, `ca-east-tor`, `sgp`, `ap-south-mum`, `us-east-va`. `classical` (X25519, alert 40): `gra`, `sbg`, `rbx`, `waw`, `ap-southeast-syd`, `us-west-or`. Mixed: `bhs`, `uk`. |
| Object Storage S3, legacy `s3.<region>.perf.cloud.ovh.net` | `pq`: `de`, `us-east-va`. `classical`: `gra`, `sbg`. Mixed: `bhs`. |
| Swift, `storage.<region>.cloud.ovh.net` and `.ovh.us` | `pq`: `bhs`, `syd`, `us-east-va`, `us-west-or`. `classical`: `gra` and `sbg` (TLS 1.2 only), `de`, `uk`, `waw` (X25519). |
| KMS: `<region>.okms.ovh.net` in six regions | `classical`. P-256 or P-384 only. Alert 40 on the hybrid-only and the mixed offer. Owner `vendor`. |
| AI Endpoints (`oai.endpoints.kepler.ai.cloud.ovh.net`), Logs Data Platform (`gra1.logs.ovh.com`) | `classical`. Owner `vendor`. |
| Load Balancer listeners, Managed Kubernetes API (`*.k8s.ovh.net`), Managed Private Registry | `unknown` until the wire check runs on your host. The load balancer guide shows no group setting. |
| KMS keys | AES, RSA and EC only. ML-KEM, ML-DSA and SLH-DSA keys are a roadmap item opened on 10 December 2026, with no date. |
| Instances and bare metal servers | Your own server decides. See [nginx.md](nginx.md) and [openssl.md](openssl.md). |

A mixed host counts as `classical` until both probes pass six times out of six. No OVHcloud statement on post-quantum TLS for its own endpoints was found. A post by its founder on 3 December 2026 recommends the hybrid to customers and says only that OVHcloud research is working on post-quantum cryptography.

## Fix

1. Record the API, Control Panel, identity, KMS and each failing storage host as `classical`, owner `vendor`, with the refused probe as evidence. No SDK or runtime upgrade changes a TLS 1.2 only host.
2. `local` Object Storage in a classical or mixed region: encrypt before upload with [age.md](age.md), or with `rclone crypt` or `restic` as in [backblaze-b2.md](backblaze-b2.md). Show the config diff.
3. `remote` New buckets for sensitive data: choose a region whose endpoint passed, when data residency allows it `[inferred]`. Rollback: keep the old bucket until the copy is verified. Probe again before each decision, because the rollout is still moving.
4. `local` Clients of the passing regions follow their runtime. `rclone` and the `ovhcloud` CLI follow [go.md](go.md). The AWS CLI, `boto3` and the OpenStack client follow [python.md](python.md).
5. `remote` A load balancer listener that fails the probe: use a TCP listener and terminate TLS on your own instances with OpenSSL 3.5 or later, see [nginx.md](nginx.md) `[inferred]`. Rollback: restore the `TERMINATED_HTTPS` listener.
6. `key` After the API and identity hosts pass, rotate the application keys, consumer keys and OpenStack passwords that crossed TLS 1.2.

## Verify

Rerun the host loop. A host is `pq` only when both probes print `X25519MLKEM768` six times out of six.

## Quiet failures

- A single probe can land on a hybrid backend of a mixed host. Count several connections.
- One region can differ by endpoint family. In `de` the S3 host passed and Swift failed. In `bhs` Swift passed and S3 was mixed.
- An OpenStack token fetched from the classical identity host is then sent to a storage host that passes. The token still crossed TLS 1.2.
- Keys fetched from KMS cross a classical hop, also when the data they protect is stored in a region that passes.
- Object names and metadata are not encrypted by most client-side tools.

## Sources

- https://blog.ovhcloud.com/en/posts/rsa-ecc-switch-paic-encryption/
- https://github.com/ovh/management-security-operations-roadmap/issues/237
- https://github.com/ovh/management-security-operations-roadmap/issues/238
- https://docs.ovhcloud.com/en/guides/storage-and-backup/object-storage/s3-location
- https://docs.ovhcloud.com/en/guides/manage-and-operate/kms/kms-usage
- https://docs.ovhcloud.com/en/guides/public-cloud/network-services/load-balancer-third-party-certificat
- https://github.com/ovh/ovhcloud-cli
- https://github.com/ovh/python-ovh
