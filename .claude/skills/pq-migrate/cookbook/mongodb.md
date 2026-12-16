# MongoDB

As of: 2026-12-08
Bucket: key-exchange

`mongod` on Linux sets no groups, so the OpenSSL it loads decides. On OpenSSL 3.5 or later it offers the hybrid by default. Windows builds use Schannel and macOS builds use Secure Transport, so the operating system decides there. MongoDB has no setting that names key exchange groups.

## Detect

- `mongod --version`, `mongos --version`, `mongosh --version`, `mongod.conf`, `net.tls` blocks.
- `mongodb://` and `mongodb+srv://` URLs. Report hosts only, a URL can hold a password.
- Drivers: `pymongo`, `motor`, npm `mongodb` and `mongoose`, `go.mongodb.org/mongo-driver`, `org.mongodb`, `MongoDB.Driver`, Rust `mongodb`.
- Managed: `*.mongodb.net` (see [mongodb-atlas.md](mongodb-atlas.md)), `*.docdb.amazonaws.com`, `aws_docdb_cluster`, `*.mongo.cosmos.azure.com`.

## Check

First find where each local server listens. A server only on `127.0.0.1`, `::1` or a Unix socket is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address. For the rest, use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep -E 'mongod|mongos'       # macOS and Linux. On Linux without lsof: ss -ltnp
mongod --version | grep -i openssl                          # the OpenSSL this build reports
grep -nE 'mode:|disabledProtocols' /etc/mongod.conf         # requireTLS, or disabled
mongosh --build-info | grep -iE 'nodeVersion|opensslVersion' # the shell is its own client
openssl s_client -connect <host>:27017 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

- `pq`: `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: `<NULL>`, no group line, a reset, `net.tls.mode: disabled`, a running OpenSSL below 3.5, or a Windows or macOS server.
- `unknown`: host unreachable, or the local `openssl` is below 3.5.

| Server | Post-quantum when |
| --- | --- |
| `mongod` on Linux | Running OpenSSL 3.5+. Official image `mongo:9.0` runs Ubuntu 26.04 and passes `[inferred]`. `mongo:8.0` and `8.3` run Ubuntu 24.04 (OpenSSL 3.0) |
| `mongod` on Windows, macOS | Schannel or Secure Transport. See [os-defaults.md](os-defaults.md) |
| Atlas | See [mongodb-atlas.md](mongodb-atlas.md). Owner `vendor` |
| Amazon DocumentDB | 8.0.3+ instance-based clusters, on by default. Older engines classical. Owner `you` |
| Azure Cosmos DB for MongoDB | No statement found. `unknown` |

Clients follow their runtime: the Node driver and Mongoose [nodejs.md](nodejs.md), PyMongo and Motor [python.md](python.md), the Java driver [java.md](java.md), the Go driver [go.md](go.md). C, C++, PHP and Ruby drivers follow their linked OpenSSL. Rust `mongodb` needs the `rustls-tls-aws-lc` feature. `mongosh` bundles its own Node, and 2.14.3 is built on Node 24.22.2.

## Fix

1. `remote` Move `mongod` to a Linux build or image on OpenSSL 3.5 and restart each member. Rollback: the previous image tag, one member at a time.
2. `remote` DocumentDB: upgrade the cluster to 8.0.3 or later. Rollback: restore a snapshot.
3. `remote` `net.tls.mode: requireTLS` where traffic leaves the host. Use `preferTLS` first during a rollout. Rollback: the previous mode.
4. `local` Raise client runtimes per the table. Add `tls=true` to connection strings that lack it.

## Verify

Rerun the `openssl s_client` check against every replica set member and every `mongos`. For DocumentDB, watch the `TLSHandshakesPostQuantum` and `TLSHandshakesClassical` CloudWatch metrics.

## Quiet failures

- A running `mongod` keeps the OpenSSL it loaded. Restart after a host upgrade.
- RHEL 9 crypto-policies keep OpenSSL 3.5 classical, see [os-defaults.md](os-defaults.md).
- `mongodb+srv://` resolves to several hosts. Check each one.
- Some firewalls reset the larger hybrid ClientHello. A client that connects only with classical groups points to the network path.

## Sources

- https://www.mongodb.com/docs/manual/core/security-transport-encryption/
- https://github.com/mongodb/mongo/blob/master/src/mongo/util/net/ssl_manager_openssl.cpp
- https://github.com/docker-library/mongo/blob/master/9.0/Dockerfile
- https://github.com/docker-library/mongo/blob/master/8.0/Dockerfile
- https://packages.ubuntu.com/resolute/openssl
- https://docs.aws.amazon.com/documentdb/latest/devguide/security.encryption.ssl.html
- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
- https://github.com/mongodb-js/mongosh/blob/v2.14.3/.evergreen.yml
