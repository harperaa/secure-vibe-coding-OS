# Wasabi

As of: 2026-12-13
Bucket: key-exchange

Every Wasabi S3 endpoint refused a hybrid-only handshake on 13 December 2026, in all 16 storage regions. Every object you upload or download therefore crosses a `classical` hop with Wasabi as owner, and no client setting changes it. The console, IAM and STS hosts did negotiate `X25519MLKEM768`, which does not help the data path, and no Wasabi statement on post-quantum was found. The fix is to encrypt data on your side before it leaves.

## Detect

- Tools: any S3 SDK, the AWS CLI, `rclone`, `restic`, `s3cmd` or a backup product pointed at a Wasabi endpoint. An `rclone` remote with `provider = Wasabi`.
- Hosts: `s3.wasabisys.com`, `s3.<region>.wasabisys.com`, `<bucket>.s3.<region>.wasabisys.com`, `iam.wasabisys.com`, `sts.wasabisys.com`, `console.wasabisys.com`.
- Env var names: `AWS_ENDPOINT_URL`, `AWS_ENDPOINT_URL_S3` or `S3_ENDPOINT` set to a Wasabi host, with `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE '[a-z0-9.-]+\.wasabisys\.com|provider *= *Wasabi' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
grep -nE 'wasabisys|provider *= *Wasabi' ~/.config/rclone/rclone.conf ~/.aws/config 2>/dev/null | cut -d: -f1,2   # file and line number only
for h in s3.wasabisys.com s3.<region>.wasabisys.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|alert number [0-9]+'; done   # alert number 40 = refused
for h in s3.wasabisys.com s3.<region>.wasabisys.com iam.wasabisys.com sts.wasabisys.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 13 December 2026 |
| --- | --- |
| `s3.wasabisys.com` and `s3.<region>.wasabisys.com` for us-east-1, us-east-2, us-central-1, us-west-1, us-west-2, ca-central-1 | `classical`. TLS 1.3 with X25519. Hybrid-only offer refused with alert 40. Owner `vendor`. |
| eu-central-1, eu-central-2, eu-west-1, eu-west-2, eu-west-3, eu-south-1, and the aliases `s3.nl-1`, `s3.de-1`, `s3.uk-1`, `s3.fr-1`, `s3.uk-2`, `s3.it-1` | `classical`. Same result. Owner `vendor`. |
| ap-northeast-1, ap-northeast-2, ap-southeast-1, ap-southeast-2 | `classical`. Same result. Owner `vendor`. |
| `partner.wasabisys.com` (WAC API), `wacm.wasabisys.com`, `billing.wasabisys.com`, `stats.wasabisys.com` | `classical`. Same result. Owner `vendor`. |
| `console.wasabisys.com`, `iam.wasabisys.com`, `sts.wasabisys.com` | `pq`. A CDN answers for these names. The hop behind it is not visible. |
| SSE-C (customer-provided keys) | `classical`. The key travels in the `x-amz-server-side-encryption-customer-key` header on every call, so it crosses the classical hop `[inferred]`. |
| Default encryption at rest | AES-256 with a key Wasabi holds. Symmetric, but it starts after the classical hop. |

## Fix

1. `local` Encrypt before upload. `rclone crypt`, `restic` and `age` keep the content safe on the classical hop. See [age.md](age.md) and [symmetric.md](symmetric.md). Show the config diff.
2. `local` Backup products that write to Wasabi: turn on the product's own encryption for the job, so data is sealed before it reaches the endpoint `[inferred]`. Show the diff.
3. `local` Replace SSE-C with client-side encryption, so no key crosses the wire `[inferred]`.
4. Record every S3 endpoint you use as `classical`, owner `vendor`, with the refused probe as evidence.
5. `remote` Ask Wasabi support for a date for `X25519MLKEM768` on the S3 endpoints.

## Verify

Rerun both host loops with every region your buckets use. Until they show `pq`, confirm that every remote, job or bucket that holds sensitive data is wrapped by client-side encryption: list a few stored objects and check that the names and contents are ciphertext.

## Quiet failures

- `iam` and `sts` passing says nothing about `s3`. Run the check on the endpoint your bucket lives on.
- Virtual-hosted names such as `<bucket>.s3.<region>.wasabisys.com` reach the same endpoints. A bucket name in the host does not change the result.
- A CDN in front of a bucket makes the visitor hop `pq`. The CDN to Wasabi hop stays classical.
- Presigned URLs carry their signature in the query string over the same hop. Keep their lifetime short `[inferred]`.
- Object sizes and modification times stay visible with most tools. `rclone crypt` leaves names readable when `filename_encryption = off`.
- Objects already uploaded in plain form stay that way. Client-side encryption protects new uploads only.

## Sources

- https://docs.wasabi.com/docs/service-urls-for-wasabis-storage-regions
- https://docs.wasabi.com/docs/service-url-endpoints.md
- https://docs.wasabi.com/docs/how-does-sse-c-encryption-work-with-wasabi
- https://docs.wasabi.com/docs/what-are-wasabis-recommended-general-user-security-best-practices
- https://rclone.org/crypt/
