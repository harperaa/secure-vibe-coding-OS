# Google Cloud: load balancers, Cloud CDN, Cloud Run, App Engine, Functions, GKE, Cloud SQL, Firebase, Google APIs

As of: 2026-12-08
Bucket: key-exchange

Google's front end is hybrid by default. Application Load Balancers have offered `X25519MLKEM768` by default since October 2026, and `*.googleapis.com`, Cloud Run, Cloud Functions, App Engine and Firebase Hosting all negotiated it on 8 December 2026. On a load balancer the one thing that decides it is the SSL policy field `postQuantumKeyExchange`: `DEFERRED` turns it off until October 2027. Firebase Realtime Database and the hop from a load balancer to its backends stay classical. For Cloud KMS keys use [gcp-kms.md](gcp-kms.md).

## Detect

- `gcloud`, `firebase` and `cloud-sql-proxy` on `PATH`. `firebase.json`, `.firebaserc`, `app.yaml` with a top-level `runtime:` line.
- Terraform: `google_compute_ssl_policy`, `post_quantum_key_exchange`, `google_compute_target_https_proxy`, `google_compute_region_target_https_proxy`, `google_compute_target_ssl_proxy`, `google_cloud_run_v2_service`, `google_sql_database_instance`, `google_firebase_database_instance`. GKE: `FrontendConfig` or `GCPGatewayPolicy` with an `sslPolicy` field.
- Hosts: `*.googleapis.com`, `*.run.app`, `*.appspot.com`, `*.cloudfunctions.net`, `*.web.app`, `*.firebaseapp.com`, `*.firebaseio.com`, `*.firebasedatabase.app`, `*.pkg.dev`.

## Check

```bash
gcloud compute ssl-policies list --format='table(name,profile,minTlsVersion,postQuantumKeyExchange)'
gcloud compute target-https-proxies list --format='table(name,sslPolicy.basename())'    # empty policy = Google default = pq
gcloud compute target-ssl-proxies list --format='table(name,sslPolicy.basename())'
grep -rnE 'post_quantum_key_exchange|postQuantumKeyExchange|sslPolicy' --include='*.tf' --include='*.yaml' --include='*.yml' .
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
"$(gcloud info --format='value(basic.python_location)')" -c 'import ssl; print(ssl.OPENSSL_VERSION)'   # gcloud's own TLS
cloud-sql-proxy --version                                                                # v2.15.2 or later offers the hybrid
```

| Service | Status, 8 December 2026 |
| --- | --- |
| Application Load Balancers (global, regional, classic, internal), proxy Network Load Balancers | `pq` by default since October 2026. No policy, `DEFAULT` or `ENABLED` is `pq`. `DEFERRED` is `classical` until October 2027, then always on. |
| Cloud CDN | Served through the Application Load Balancer, so its SSL policy decides `[inferred]`. |
| Media CDN | `unknown`. No Google statement found. Run the endpoint check on your domain. |
| Cloud Run, Cloud Functions, App Engine, their custom domain mappings | `pq` on the wire. No Google statement and no setting. |
| Firebase Hosting (`*.web.app`, `*.firebaseapp.com`, custom domains) | `pq` on the wire. |
| Firebase Realtime Database (`*.firebaseio.com`, `*.firebasedatabase.app`) | `classical`. Refuses a hybrid-only offer and negotiates X25519. No setting. Owner Google. |
| `*.googleapis.com`, Firestore, Cloud Storage, `*.pkg.dev`, `gcr.io`, `accounts.google.com` | `pq`. Google states its API endpoints offer hybrid ML-KEM. |
| GKE Ingress and Gateway | Creates an Application Load Balancer. The policy named in `FrontendConfig` or `GCPGatewayPolicy` decides. |
| Cloud SQL through the Auth Proxy or connectors | Client side `pq` on Proxy v2.15.2+ or v1.37.6+. Google does not say the instance side accepts it, so `unknown` until probed. See [postgresql.md](postgresql.md) and [mysql.md](mysql.md). |
| Client libraries and `gcloud` | Follow the runtime. `gcloud` uses the OpenSSL of its Python, 3.5 or later offers the hybrid. See [python.md](python.md), [go.md](go.md), [java.md](java.md), [nodejs.md](nodejs.md), [grpc.md](grpc.md). |
| Passthrough Network Load Balancers, Compute Engine VMs | Your own server decides. See [nginx.md](nginx.md) or [openssl.md](openssl.md). |

"On the wire" and `classical` rows come from endpoint checks with a hybrid-only offer on 8 December 2026. The check needs OpenSSL 3.5 or later. Any output other than `Negotiated TLS1.3 group: X25519MLKEM768` is `classical`.

## Fix

1. `local` Terraform: delete `post_quantum_key_exchange = "DEFERRED"` or set it to `"ENABLED"`. Show the diff. The user applies it.
2. `remote` Without infrastructure code:
   ```bash
   gcloud compute ssl-policies update <policy> --post-quantum-key-exchange ENABLED    # add --region <region> for a regional policy
   ```
   Rollback: the same command with `DEFERRED`. Older `gcloud` releases lack the flag (565.0.0 did), so run `gcloud components update` first.
3. `local` GKE: point `FrontendConfig` or `GCPGatewayPolicy` at a policy that is not `DEFERRED`. Show the diff.
4. `local` Cloud SQL: upgrade the Auth Proxy image or binary to v2.15.2 or later, and remove `GODEBUG=tlsmlkem=0` from its environment. The Python connector needs a Python linked to OpenSSL 3.5 or later.
5. `local` `gcloud` on an old Python: print `export CLOUDSDK_PYTHON=<python linked to OpenSSL 3.5+>` for the user to add. Do not edit the shell profile.
6. `remote` Firebase Realtime Database: no fix. Record it as `classical` with Google as owner. Move sensitive paths to Firestore, which passes, where the app allows it `[inferred]`.
7. `remote` Load balancer to backend: Google documents post-quantum key exchange for the frontend only. Record HTTPS backends as `classical` with Google as owner `[inferred]`.

## Verify

```bash
gcloud compute ssl-policies describe <policy> --format='value(postQuantumKeyExchange)'    # add --region for regional
```

Then rerun the endpoint check against every custom domain, not only the default `*.run.app` or `*.web.app` name.

## Quiet failures

- A policy left on `DEFERRED` turns on by itself in October 2027. Test old clients and middleboxes before then, not after.
- A policy with no `postQuantumKeyExchange` value prints an empty column. That is the Google default and is `pq`.
- Mobile and web apps that use the Firebase Realtime Database SDK talk to `*.firebaseio.com`, which is classical, even when Hosting passes.

## Sources

- https://docs.cloud.google.com/load-balancing/docs/post-quantum-tls
- https://docs.cloud.google.com/load-balancing/docs/ssl-policies-concepts
- https://docs.cloud.google.com/load-balancing/docs/use-ssl-policies
- https://docs.cloud.google.com/load-balancing/docs/release-notes
- https://docs.cloud.google.com/sdk/gcloud/reference/compute/ssl-policies/update
- https://github.com/hashicorp/terraform-provider-google/blob/main/website/docs/r/compute_ssl_policy.html.markdown
- https://cloud.google.com/blog/products/identity-security/pqc-in-plaintext-google-clouds-post-quantum-cryptography-roadmap
- https://github.com/GoogleCloudPlatform/cloud-sql-proxy/pull/2713
