# Oracle Cloud Infrastructure (OCI): API, identity, Vault, Object Storage, OCIR, load balancers

As of: 2026-12-13
Bucket: key-exchange

The OCI control plane (core API, identity, Vault, registry, console) negotiated `X25519MLKEM768` on 13 December 2026 in every region tested, so those hops are `pq` when the client offers the hybrid. Object Storage refused `X25519MLKEM768` and gave a default client P-256, but it accepted `SecP256r1MLKEM768`, so a client that sends that key share gets a hybrid. Streaming, log and metric ingestion, and Generative AI inference were TLS 1.2 only and are `classical` with Oracle as owner. For the database see [oracle-database.md](oracle-database.md).

## Detect

- `oci` on `PATH`, `~/.oci/config`.
- Terraform: provider `oracle/oci`, `oci_load_balancer_listener`, `oci_objectstorage_bucket`, `oci_kms_key`.
- SDKs: PyPI `oci`, npm `oci-sdk`, Go `github.com/oracle/oci-go-sdk`, Maven `com.oracle.oci.sdk`.
- Hosts: `*.oraclecloud.com`, `*.oci.customer-oci.com`, `*.ocir.io`, `*.oraclegovcloud.com`.
- Env var names: `OCI_CLI_USER`, `OCI_CLI_TENANCY`, `OCI_CLI_KEY_FILE`, `OCI_CLI_REGION`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Use your own regions:

```bash
grep -rnoE '[a-z0-9.-]+\.(oraclecloud\.com|oci\.customer-oci\.com|ocir\.io)|oci_[a-z_]+|OCI_CLI_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.terraform . | cut -d: -f1,3 | sort -u
oci --version
for h in iaas.<region>.oraclecloud.com identity.<region>.oraclecloud.com kms.<region>.oraclecloud.com <region>.ocir.io objectstorage.<region>.oraclecloud.com streaming.<region>.oci.oraclecloud.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|Peer Temp Key: [A-Za-z0-9, ]+|alert number [0-9]+' || echo 'no handshake'; done; done
# Object Storage only: the P-256 hybrid, first alone, then in the order the Fix recommends
for g in SecP256r1MLKEM768 SecP256r1MLKEM768:X25519MLKEM768:X25519:secp256r1; do openssl s_client -connect objectstorage.<region>.oraclecloud.com:443 -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|Peer Temp Key: [A-Za-z0-9, ]+|alert number [0-9]+'; done
```

| Host class | Status, 13 December 2026 |
| --- | --- |
| Core API `iaas.<region>.oraclecloud.com` | `pq` in `us-ashburn-1`, `eu-frankfurt-1`, `ap-tokyo-1`, `uk-london-1`, `us-chicago-1` and the government regions `us-langley-1` and `us-gov-ashburn-1`. |
| IAM and console: `identity.<region>`, `auth.<region>`, `login.<region>`, `console.<region>`, `cloud.oracle.com` | `pq` in `us-ashburn-1` and `eu-frankfurt-1`. |
| Vault: `kms.<region>.oraclecloud.com`, `vaults.<region>.oci.oraclecloud.com`, `secrets.vaults.<region>.oci.oraclecloud.com` | `pq` in both regions. The per-vault management and crypto endpoints are `unknown` until the wire check runs on your vault. |
| Registry: `<region>.ocir.io`, `iad.ocir.io`, `fra.ocir.io`, `container-registry.oracle.com` | `pq`. |
| Other control planes: `database`, `containerengine`, `functions`, `apigateway`, `resourcemanager`, `dns`, `certificatesmanagement`, `logging`, `telemetry`, `queue`, `network-load-balancer-api`, `generativeai` | `pq` where tested (`us-ashburn-1`, `us-chicago-1` for `generativeai`). |
| Object Storage: `objectstorage.<region>.oraclecloud.com`, `objectstorage.<region>.oci.customer-oci.com`, `swiftobjectstorage.<region>.oraclecloud.com`, seven regions with both government ones | `classical` for a default client. Alert 40 on `X25519MLKEM768` and on `X25519MLKEM768:X25519`. A default OpenSSL client lands on P-256. The server accepts `SecP256r1MLKEM768` and `SecP384r1MLKEM1024` when the client sends that key share. |
| Streaming (`streaming.<region>.oci.oraclecloud.com`, `cell-1.streaming`), log ingestion (`ingestion.logging`), metric ingestion (`telemetry-ingestion`) | `classical`. TLS 1.2 only, alert 70 on any TLS 1.3 offer. Owner `vendor`. |
| Generative AI inference `inference.generativeai.<region>.oci.oraclecloud.com` | `classical`. TLS 1.2 only in `us-chicago-1` and `eu-frankfurt-1`. Owner `vendor`. |
| Email Delivery `smtp.email.<region>.oci.oraclecloud.com:587` | `classical`. TLS 1.3 with P-256. Alert 10 on `X25519MLKEM768` and on `SecP256r1MLKEM768`. Owner `vendor`. |
| Load Balancer, API Gateway deployments, WAF | `unknown` until the wire check runs on your listener. A load balancer cipher suite sets ciphers, not groups. |
| Network Load Balancer, Compute instances, OKE cluster endpoint | Your own server decides. See [nginx.md](nginx.md), [openssl.md](openssl.md), [os-defaults.md](os-defaults.md) and [kubernetes.md](kubernetes.md). |
| Vault keys | AES, RSA and ECDSA only. No post-quantum key types. See [hsm-hardware-keys.md](hsm-hardware-keys.md). |

Oracle's roadmap post of 9 December 2026 commits to hybrid key establishment in TLS 1.3, SSH and IKEv2. It names no OCI endpoint and gives no dates. All three hybrids named here are in RFC 10024.

## Fix

1. `local` Clients of the `pq` hosts: the runtime decides whether the hybrid is offered. The OCI CLI and Python SDK follow [python.md](python.md), the Terraform provider and Go SDK follow [go.md](go.md), the Java SDK follows [java.md](java.md), and the TypeScript SDK follows [nodejs.md](nodejs.md).
2. `local` Object Storage: make the client send a `SecP256r1MLKEM768` key share. Put it first and keep the usual groups after it: `SecP256r1MLKEM768:X25519MLKEM768:X25519:secp256r1`. That order negotiated a hybrid on Object Storage and on hosts that only have `X25519MLKEM768`. Set it in the client that talks to Object Storage, not system-wide. In Go 1.26 or later that is `Config.CurvePreferences`, in Java the `jdk.tls.namedGroups` property `[inferred]`. Show the diff.
3. `local` Where the client cannot set groups, encrypt before upload with [age.md](age.md). Then record Object Storage as `classical`, owner `vendor`, with the refused probe as evidence.
4. Streaming, ingestion, Generative AI inference and Email Delivery: record as `classical`, owner `vendor`, with the refused probe as evidence. Keep secrets and personal data out of logs, metrics and prompts sent there.
5. `remote` A load balancer listener that fails the probe has no group setting. Use a Network Load Balancer and terminate TLS on your own instances with OpenSSL 3.5 or later `[inferred]`. Rollback: point DNS back at the old listener.

## Verify

Rerun the host loop. For Object Storage, run the client check from [openssl.md](openssl.md#check) with the real client and confirm `SecP256r1MLKEM768` is in its key share list.

## Quiet failures

- A client that lists `SecP256r1MLKEM768` without sending its key share gets P-256 from Object Storage. OpenSSL 4.1 does this by default. Go 1.26 enables the group by default, and whether it sends the key share was not tested.
- Browsers offer `X25519MLKEM768`, so a pre-authenticated request link opened in a browser is classical `[inferred]`.
- Object Storage often holds Terraform state, backups and database exports. Those are the long-lived payloads.
- TLS 1.2 only hosts cannot be fixed from the client. Hybrid groups exist only in TLS 1.3.
- The core API hosts refuse a client that offers X25519 alone (alert 10). That is a compatibility fault, not a post-quantum result.

## Sources

- https://blogs.oracle.com/security/post-quantum-cryptography-at-oracle-accelerating-our-path-together
- https://docs.oracle.com/en-us/iaas/Content/Balance/Tasks/managingciphersuites.htm
- https://docs.oracle.com/en-us/iaas/Content/KeyManagement/Concepts/keyoverview.htm
- https://docs.oracle.com/en-us/iaas/Content/Object/Concepts/dedicatedendpoints.htm
- https://www.rfc-editor.org/rfc/rfc10024
- https://go.dev/doc/go1.26
