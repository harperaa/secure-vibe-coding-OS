# IBM Cloud: IAM, Key Protect, VPC, Cloud Object Storage, Container Registry, Code Engine

As of: 2026-12-13
Bucket: key-exchange

IAM, the console, VPC, the standard Key Protect endpoints, Secrets Manager and most platform APIs negotiated `X25519MLKEM768` on 13 December 2026, so those hops are `pq` when the client offers the hybrid. Cloud Object Storage, four Container Registry hosts, the Code Engine API and Monitoring refused it and are `classical` with IBM as owner. The dedicated "quantum-safe" Key Protect endpoints (`qsc.*`) accept pure ML-KEM only and refuse `X25519MLKEM768`, so use the standard endpoint. The engineer controls the client runtime, the endpoint a client points at, and encryption before upload.

## Detect

- `ibmcloud` on `PATH`.
- Terraform: provider `IBM-Cloud/ibm`, `ibm_is_lb_listener`, `ibm_cos_bucket`, `ibm_kms_key`.
- SDKs: PyPI `ibm-cloud-sdk-core`, `ibm-cos-sdk`, npm `ibm-cloud-sdk-core`, `ibm-cos-sdk`, `@ibm-cloud/*`, Go `github.com/IBM/go-sdk-core`, `github.com/IBM/keyprotect-go-client`, `github.com/IBM/ibm-cos-sdk-go`.
- Hosts: `*.cloud.ibm.com`, `*.appdomain.cloud`, `icr.io`, `<region>.icr.io`, `qsc.<region>.kms.cloud.ibm.com`.
- The old quantum-safe build from IBM's Key Protect page: `build-oqssa.sh`, `opt/oqssa`, `ClientQSCConfig`, `KP_QSC_ALGO_`, `go build --tags quantum`.
- Env var names: `IBMCLOUD_API_KEY`, `IC_API_KEY`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Use your own regions and the registry host in your image names:

```bash
grep -rnoE '[a-z0-9.-]+\.(cloud\.ibm\.com|appdomain\.cloud)|([a-z]{2}\.)?icr\.io|ClientQSCConfig|KP_QSC_ALGO_[A-Za-z0-9_]+|oqssa' --exclude-dir=node_modules --exclude-dir=.terraform . | cut -d: -f1,3 | sort -u
ibmcloud --version
for h in iam.cloud.ibm.com <region>.kms.cloud.ibm.com <region>.iaas.cloud.ibm.com s3.<region>.cloud-object-storage.appdomain.cloud icr.io <region>.icr.io api.<region>.codeengine.cloud.ibm.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|Peer Temp Key: [A-Za-z0-9, ]+|alert number [0-9]+' || echo 'no handshake'; done; done
# qsc endpoints only: pure ML-KEM, then the hybrid
for g in MLKEM1024 X25519MLKEM768; do openssl s_client -connect qsc.<region>.kms.cloud.ibm.com:443 -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -oE 'Negotiated TLS1.3 group: [A-Za-z0-9]+|alert number [0-9]+'; done
```

| Host class | Status, 13 December 2026 |
| --- | --- |
| IAM, console and login: `iam.cloud.ibm.com`, `cloud.ibm.com`, `login.ibm.com`, `resource-controller.cloud.ibm.com`, `globalcatalog.cloud.ibm.com` | `pq`. |
| Key Protect standard: `<region>.kms.cloud.ibm.com` | `pq` in `us-south`, `us-east`, `eu-de`, `eu-gb`, `jp-tok`, `au-syd` and `ca-tor`. |
| Key Protect `qsc.<region>.kms.cloud.ibm.com` (`us-south`, `eu-gb`, `eu-de`) | Pure ML-KEM only, TLS 1.3 only. Negotiated `MLKEM768` and `MLKEM1024`. Alert 40 on `X25519MLKEM768`, on both P-curve hybrids, on X25519, P-256 and P-384, and on a default OpenSSL offer. |
| VPC `<region>.iaas.cloud.ibm.com`, classic `api.softlayer.com`, Kubernetes Service `containers.cloud.ibm.com`, Schematics, Databases API, Transit Gateway, App ID, watsonx `<region>.ml.cloud.ibm.com` | `pq`. |
| Secrets Manager `<region>.secrets-manager.cloud.ibm.com` | `pq` in `us-south` and `eu-de`. Instance hosts `<instance>.<region>.secrets-manager.appdomain.cloud` are `unknown` until the wire check runs on your instance. |
| Hyper Protect Crypto Services | `<region>.broker.hs-crypto.cloud.ibm.com` is `pq`. `api.us-south.hs-crypto.cloud.ibm.com:443` reset every handshake, so it is `unknown`. Probe your instance endpoint and port. |
| Cloud Object Storage: `s3.<location>.cloud-object-storage.appdomain.cloud` in seven locations, `config.cloud-object-storage.cloud.ibm.com` | `classical`. TLS 1.3 with P-256 or P-384 only. Alert 40 on the hybrid-only and the mixed offer. Owner `vendor`. |
| Container Registry | Mixed by host. `icr.io`, `us.icr.io`, `uk.icr.io` and `jp.icr.io` are `classical` (X25519, alert 40 on hybrid-only), owner `vendor`. `de.icr.io`, `au.icr.io`, `ca.icr.io`, `br.icr.io` and `es.icr.io` are `pq`. |
| Code Engine API `api.<region>.codeengine.cloud.ibm.com` | `classical` in `us-south`, `eu-de` and `eu-gb`. Owner `vendor`. App hosts under `codeengine.appdomain.cloud` are `unknown` until probed on your app. |
| Monitoring `<region>.monitoring.cloud.ibm.com` | `classical` in `us-south` and `eu-de`. P-256 only. Owner `vendor`. |
| VPC load balancers, Cloud Internet Services domains | `unknown` until the wire check runs on your listener or domain. IBM wrote in July 2024 that the Cloud Internet Services edge accepted the draft Kyber hybrid. |
| Private and direct endpoints (`private.*`, `s3.private.*`, `s3.direct.*`) | `unknown`. Probe from inside your network. |

IBM's Key Protect page (last updated 19 July 2026) still describes Kyber groups from a custom Open Quantum Safe build and says the standard endpoints are not post-quantum enabled. Neither matched the wire. OpenSSL has no Kyber groups, so that offer was made with a hand-built ClientHello that lists one group and no key share: the `qsc` hosts sent alert 40 for the round 2 and round 3 Kyber code points and a HelloRetryRequest for each ML-KEM group. IBM's post of 1 December 2026 plans post-quantum key exchange in TLS, IPsec and SSH for 2027. It names no IBM Cloud endpoint.

## Fix

1. `local` Key Protect: point clients at `<region>.kms.cloud.ibm.com` and remove `qsc.` hosts from config. Show the diff. The standard endpoint gives the hybrid to any client that offers it.
2. `local` Remove the Open Quantum Safe build that IBM's page describes: `build-oqssa.sh`, `LD_LIBRARY_PATH` set to `opt/oqssa/lib`, `--tags quantum`, `kp.ClientQSCConfig`. The Kyber groups it offers were refused, and a source-built OpenSSL on the loader path is never the fix. Build the app on a normal runtime, see [go.md](go.md). Show the diff.
3. `local` Other clients of the `pq` hosts follow their runtime. See [go.md](go.md), [python.md](python.md), [nodejs.md](nodejs.md) and [java.md](java.md).
4. `local` Cloud Object Storage: encrypt before upload with [age.md](age.md), or with `rclone crypt` or `restic` as in [backblaze-b2.md](backblaze-b2.md). Show the config diff. Then record it as `classical`, owner `vendor`, with the refused probe as evidence.
5. Container Registry, Code Engine API and Monitoring hosts that fail: record as `classical`, owner `vendor`, with the refused probe as evidence. A registry namespace belongs to one regional host, so changing the host name alone does not move an image.
6. Use a `qsc` endpoint only for National Security Systems work that requires pure ML-KEM, with a client pinned to `MLKEM1024`.

## Verify

Rerun the host loop. Then run the client check from [openssl.md](openssl.md#check) with the app's own runtime.

## Quiet failures

- A default client fails on a `qsc` host with alert 40. That reads like an outage. It is a group mismatch.
- Pure ML-KEM has no classical half. The hybrid on the standard endpoint is the recommended path.
- Cloud Object Storage sits behind other services: Schematics and Terraform state, backups, archived logs, VPC images. Each of those hops is classical `[inferred]`.
- Registry status differs by regional host. Probe the host that appears in your image names.
- Key Protect being `pq` says nothing about the service that calls it. A bucket encrypted with a Key Protect root key is still reached over the classical Object Storage hop.

## Sources

- https://cloud.ibm.com/docs/key-protect?topic=key-protect-quantum-safe-cryptography-tls-introduction
- https://cloud.ibm.com/docs/key-protect?topic=key-protect-regions
- https://cloud.ibm.com/docs/cloud-object-storage?topic=cloud-object-storage-endpoints
- https://cloud.ibm.com/docs/secrets-manager?topic=secrets-manager-endpoints
- https://github.com/open-quantum-safe/openssl/blob/OQS-OpenSSL_1_1_1-stable/oqs-template/oqs-kem-info.md
- https://newsroom.ibm.com/blog-ibm-advances-post-quantum-protections-for-clients
- https://www.ibm.com/products/cloud/quantum-safe
- https://community.ibm.com/community/user/cloud/blogs/kevin-schroeder/2024/07/24/ibm-edge-post-quantum
