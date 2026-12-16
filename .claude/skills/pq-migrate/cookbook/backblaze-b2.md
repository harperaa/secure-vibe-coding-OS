# Backblaze B2

As of: 2026-12-08
Bucket: key-exchange

Every Backblaze B2 host refused a hybrid-only handshake on 8 December 2026: the native API, the S3-compatible endpoints and the download hosts. Every object you upload or download crosses a `classical` hop with Backblaze as owner, and no client setting changes it. No Backblaze statement on post-quantum was found. The fix is to encrypt data on your side before it leaves.

## Detect

- SDKs and tools: PyPI `b2sdk`, `b2`, npm `backblaze-b2`, Go `github.com/Backblaze/blazer`, the `b2` CLI. Any S3 SDK or `rclone` remote pointed at a B2 endpoint.
- Hosts: `api.backblazeb2.com`, `api00N.backblazeb2.com`, `s3.<region>.backblazeb2.com`, `f00N.backblazeb2.com`.
- Env var names: `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET`, and `AWS_ENDPOINT_URL` or `S3_ENDPOINT` set to a B2 host. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE '[a-z0-9.-]*backblazeb2\.com|b2sdk|backblaze-b2|Backblaze/blazer|B2_APPLICATION_KEY[A-Z_]*' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
grep -nE 'backblazeb2|type = b2' ~/.config/rclone/rclone.conf 2>/dev/null | cut -d: -f1   # rclone remotes, line numbers only
for h in api.backblazeb2.com s3.<region>.backblazeb2.com f00<N>.backblazeb2.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `api.backblazeb2.com`, `s3.us-west-004`, `s3.eu-central-003`, `f000`, `f004` | `classical`. Hybrid-only offer gets alert 10 (unexpected message), not alert 40. Default lands on X25519. Owner `vendor`. |
| SSE-C (customer-provided keys) | `classical`. The key travels in a request header on every call, so it crosses the classical hop `[inferred]`. |
| Event notification signatures (`X-Bz-Event-Notification-Signature`) | HMAC-SHA256. Symmetric, not exposed. |

## Fix

1. `local` Encrypt before upload. `rclone crypt`, `restic` and `age` keep the content safe on the classical hop. See [age.md](age.md) and [symmetric.md](symmetric.md). Show the config diff.
2. `local` Replace SSE-C with client-side encryption, so no key crosses the wire `[inferred]`.
3. Record every B2 host as `classical`, owner `vendor`, with the refused probe as evidence.
4. `remote` Ask Backblaze support for a key exchange timeline.

## Verify

Rerun the host loop. Until it shows `pq`, confirm that every remote or bucket that holds sensitive data is wrapped by client-side encryption.

## Quiet failures

- A CDN in front of B2 makes the visitor hop `pq`, but the CDN-to-B2 hop stays classical.
- Alert 10 instead of alert 40 is still a refusal. Do not read it as a network fault.
- Object names and metadata are not encrypted by most tools.

## Sources

- https://www.backblaze.com/docs/cloud-storage-event-notifications-reference-guide
- https://www.backblaze.com/docs/cloud-storage-s3-compatible-api
- https://rclone.org/crypt/
