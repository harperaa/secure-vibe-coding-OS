# Alibaba Cloud: OpenAPI, RAM and STS, OSS, KMS, Container Registry, load balancers, ESA

As of: 2026-12-13
Bucket: key-exchange

Every Alibaba Cloud service host tested on 13 December 2026 was `classical`. The OpenAPI hosts refused a hybrid-only offer and settled on X25519. OSS, KMS, the registry, Log Service and the sign-in hosts spoke TLS 1.2 only. Alibaba Cloud owns all of it and no customer setting changes it. The engineer controls their own ECS servers, can put ESA in front of public sites (hybrid by default from client to edge), and can encrypt data before it reaches OSS. For Model Studio and the Qwen API use [dashscope.md](dashscope.md).

## Detect

- `aliyun` and `ossutil` on `PATH`.
- Terraform: provider `aliyun/alicloud`, `alicloud_alb_listener`, `alicloud_slb_listener`, `alicloud_oss_bucket`, `alicloud_oss_bucket_https_config`, `alicloud_kms_key`.
- SDKs: npm `@alicloud/*`, `ali-oss`, PyPI `alibabacloud-*`, `aliyun-python-sdk-core`, `oss2`, Go `github.com/aliyun/alibaba-cloud-sdk-go`, `github.com/aliyun/aliyun-oss-go-sdk`.
- Hosts: `*.aliyuncs.com`, `*.aliyun.com`, `*.alibabacloud.com`.
- Env var names: `ALIBABA_CLOUD_ACCESS_KEY_ID`, `ALIBABA_CLOUD_ACCESS_KEY_SECRET`, `ALICLOUD_ACCESS_KEY`, `ALICLOUD_SECRET_KEY`, `OSS_ACCESS_KEY_ID`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Use your own regions, bucket and listener domains:

```bash
grep -rnoE '[a-z0-9.-]+\.aliyuncs\.com|alicloud_[a-z_]+|ALIBABA_CLOUD_[A-Z_]+|ALICLOUD_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.terraform . | cut -d: -f1,3 | sort -u
ossutil api get-bucket-https-config --bucket <bucket>      # read-only. TLS 1.3 is off unless TLSv1.3 is listed
for h in ecs.<region>.aliyuncs.com sts.<region>.aliyuncs.com kms.<region>.aliyuncs.com registry.<region>.aliyuncs.com oss-<region>.aliyuncs.com <bucket>.oss-<region>.aliyuncs.com <your-listener-or-esa-domain>; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|Peer Temp Key: [A-Za-z0-9, ]+|alert number [0-9]+' || echo 'no handshake'; done; done
```

| Host class | Status, 13 December 2026 |
| --- | --- |
| OpenAPI control plane under `aliyuncs.com`: `ecs` on the central host and in `cn-hangzhou`, `ap-southeast-1`, `us-west-1` and `eu-central-1`, plus `vpc`, `slb`, `alb`, `nlb`, `rds`, `cs`, `cr`, `cdn`, `cas` and `esa` | `classical`. TLS 1.3, alert 40 on the hybrid-only offer, X25519 on the mixed offer. Owner `vendor`. |
| RAM and STS: `ram.aliyuncs.com`, `sts.aliyuncs.com`, `sts.<region>.aliyuncs.com` | `classical`, same result. Owner `vendor`. |
| OSS region endpoints: `oss-<region>.aliyuncs.com` in six regions, `s3.oss-<region>.aliyuncs.com` | `classical`. TLS 1.2 only, alert 70 on any TLS 1.3 offer. Owner `vendor`. |
| OSS bucket hosts, custom domains, `<bucket>.oss-accelerate.aliyuncs.com` | `unknown` until the wire check runs on your bucket. TLS 1.3 exists only when TLS version management lists it. No group setting is documented. |
| KMS: `kms.<region>.aliyuncs.com` in four regions | `classical`. TLS 1.2 only. Owner `vendor`. |
| Container Registry: `registry.<region>.aliyuncs.com`, `registry-intl.<region>.aliyuncs.com` | `classical`. TLS 1.2 only. Owner `vendor`. |
| Log Service: `<region>.log.aliyuncs.com` | `classical`. TLS 1.2 only. Owner `vendor`. |
| Console and sign-in: `home.console.aliyun.com`, `signin.aliyun.com`, `account.aliyun.com`, `signin.alibabacloud.com`, `account.alibabacloud.com` | `classical`. TLS 1.2 only. Owner `vendor`. |
| `www.alibabacloud.com`, `www.aliyun.com` | `pq` on both probes. These are the public sites only. |
| ESA sites | Alibaba states `X25519MLKEM768` is on by default from client to edge, with no toggle. The page does not cover edge to origin. Probe your domain. |
| ALB, CLB and NLB listeners | `unknown` until the wire check runs on your listener. An ALB TLS security policy sets versions and cipher suites, not groups. |
| KMS keys | `ML_DSA_44`, `ML_DSA_65` and `ML_DSA_87` key specs exist for software-protected keys on instance version `dkms-4.6.0` or later with the post-quantum module. No ML-KEM key spec is listed. |
| ECS instances | Your own server decides. See [nginx.md](nginx.md) and [openssl.md](openssl.md). |

No Alibaba Cloud statement on post-quantum TLS for its API, OSS or KMS endpoints was found. The only one found covers ESA.

## Fix

1. Record each OpenAPI, RAM, STS, OSS, KMS and registry host you use as `classical`, owner `vendor`, with the refused probe as evidence. No SDK, CLI or runtime upgrade changes it.
2. `local` OSS: encrypt before upload with [age.md](age.md), or with `rclone crypt` or `restic` as in [backblaze-b2.md](backblaze-b2.md). Show the config diff. Server-side encryption does not protect the hop.
3. `remote` Public web apps: put ESA in front of the origin, so the client hop is hybrid. Rollback: point the DNS record back at the origin. The hop from ESA to your origin stays `unknown` until probed `[inferred]`.
4. `remote` An ALB listener that fails the probe has no group setting. Use an NLB or CLB TCP listener and terminate TLS on your own ECS proxy with OpenSSL 3.5 or later, see [nginx.md](nginx.md) `[inferred]`. Rollback: point DNS back at the HTTPS listener.
5. `key` New signing keys: use an `ML_DSA_65` key spec where your KMS instance supports it. This fixes signatures, not the TLS hop to KMS.
6. `key` After a host passes, rotate the AccessKey pairs and secrets that crossed the classical hop.

## Verify

Rerun the host loop. Expect `Negotiated TLS1.3 group: X25519MLKEM768` on both probes before you change a status.

## Quiet failures

- Turning on TLS 1.3 for an OSS bucket or an ALB policy does not make it hybrid. Those settings pick versions and cipher suites only.
- OSS, KMS and the registry are TLS 1.2 only. Hybrid groups exist only in TLS 1.3, so no client change can help.
- ESA's default covers client to edge. ESA to your origin is a second TLS hop.
- Internal and VPC endpoints (`*-internal.aliyuncs.com`, KMS instance addresses) cannot be probed from outside. They are `unknown` until probed from inside the VPC.
- STS tokens and AccessKey signatures travel on the classical hop for every call, also when the data itself is encrypted first.

## Sources

- https://www.alibabacloud.com/help/en/edge-security-acceleration/esa/user-guide/post-quantum-encryption
- https://www.alibabacloud.com/blog/what-is-post-quantum-encryption---and-how-to-enable-it-on-esa_603220
- https://www.alibabacloud.com/help/en/slb/application-load-balancer/user-guide/tls-security-policies
- https://www.alibabacloud.com/help/en/oss/user-guide/set-tls-version
- https://www.alibabacloud.com/help/en/kms/key-management-service/user-guide/key-types-and-specifications
- https://github.com/aliyun/aliyun-cli
