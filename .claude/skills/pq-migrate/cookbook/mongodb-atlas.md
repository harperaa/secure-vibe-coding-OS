# MongoDB Atlas

As of: 2026-12-08
Bucket: key-exchange

Atlas has two hops. The Admin API at `cloud.mongodb.com` negotiated `X25519MLKEM768` on 8 December 2026. The database connection on port 27017 is a separate TLS handshake, and a shared-tier cluster refused a hybrid-only offer that day. Your data travels on the database hop, so treat it as `classical` until your own cluster passes. No Atlas statement on post-quantum was found.

## Detect

- Drivers: npm `mongodb`, `mongoose`, PyPI `pymongo`, `motor`, Go `go.mongodb.org/mongo-driver`, Java `org.mongodb:mongodb-driver-sync`, Ruby gem `mongo`, PHP `mongodb/mongodb`, Rust `mongodb`.
- Tools: `atlas` CLI, `mongosh`, Terraform `mongodbatlas_*`.
- Hosts: `*.mongodb.net` in `mongodb+srv://` strings, `cloud.mongodb.com`.
- Env var names: `MONGODB_URI`, `MONGO_URL`, `DATABASE_URL`, `MONGODB_ATLAS_PUBLIC_KEY`, `MONGODB_ATLAS_PRIVATE_KEY`, `MONGODB_ATLAS_CLIENT_ID`. Report names only. A connection string can hold a password.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Atlas speaks TLS directly on 27017:

```bash
grep -rnoE '@[a-z0-9.-]+\.mongodb\.net|mongodbatlas_[a-z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u   # host only, never the user:password part
dig +short SRV _mongodb._tcp.<cluster>.mongodb.net                                     # lists the shard hosts
openssl s_client -connect <shard-host>:27017 -servername <shard-host> -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical
openssl s_client -connect cloud.mongodb.com:443 -servername cloud.mongodb.com -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `cloud.mongodb.com`, `realm.mongodb.com` | `pq`. |
| A shared-tier cluster on 27017 | `classical`. Hybrid-only offer closed with no alert. Default lands on X25519. Owner `vendor`. |
| Your dedicated cluster | `unknown` until you run the check against each shard host. |
| Alert webhooks (`X-MMS-Signature`) | HMAC-SHA1. Symmetric, not exposed. Set a webhook secret, or no signature is sent. |

## Fix

1. `local` Make sure the driver's runtime offers the hybrid. Java drivers need JDK 25.0.5 or later. See [java.md](java.md), [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md).
2. Record a refusing cluster as `classical`, owner `vendor`, with the probe as evidence. Self-managed MongoDB is yours, see [mongodb.md](mongodb.md).
3. `local` Use Client-Side Field Level Encryption or Queryable Encryption for sensitive fields, with keys in your own KMS, so they cross the hop already encrypted `[inferred]`.
4. `remote` Ask MongoDB support for the cluster key exchange timeline.

## Verify

Rerun the shard host check for every host in the SRV record, then your driver's client check.

## Quiet failures

- `cloud.mongodb.com` passing says nothing about your cluster.
- Private endpoints and VPC peering keep traffic off the internet, but the TLS handshake is the same.

## Sources

- https://www.mongodb.com/docs/atlas/tutorial/webhook-integration/
- https://www.mongodb.com/docs/manual/core/csfle/
- https://www.mongodb.com/docs/atlas/setup-cluster-security/
