# cert-manager

As of: 2026-12-08
Bucket: auth-cert

cert-manager issues RSA-2048 keys by default, and every certificate it issues today is classical. ML-DSA exists only in v1.22.0-alpha.0, behind the alpha gate `MLDSAPrivateKeys`, for the SelfSigned and CA issuers. Its own TLS (the webhook and its calls to ACME, Vault and the API server) uses Go's defaults, so it offers `X25519MLKEM768` from v1.18.4 and v1.19.0, the first releases with `go 1.24` or later in `go.mod`.

## Detect

- `cert-manager.io/v1`, `kind: Certificate`, `kind: ClusterIssuer`, `kind: Issuer`, `cert-manager.io/cluster-issuer` annotations, `privateKey:` blocks.
- Images `quay.io/jetstack/cert-manager-controller`, `-webhook`, `-cainjector`, Helm repo `charts.jetstack.io`, `cmctl` on `PATH`.

## Check

```bash
kubectl get pods -A -o jsonpath='{range .items[*]}{.spec.containers[*].image}{"\n"}{end}' | grep -oE 'cert-manager-[a-z]+:v[0-9.]+' | sort -u   # v1.18.4+ or v1.19.0+ pass
kubectl get certificates -A -o custom-columns=NS:.metadata.namespace,NAME:.metadata.name,ALG:.spec.privateKey.algorithm,SIZE:.spec.privateKey.size,ISSUER:.spec.issuerRef.name
kubectl get clusterissuers,issuers -A -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.spec.acme.server}{.spec.vault.server}{"\n"}{end}'
grep -rnE 'algorithm: *(RSA|ECDSA|Ed25519|MLDSA)|featureGates:.*MLDSA' --include='*.yaml' --include='*.yml' .
```

- `classical`: an empty `ALG` column means RSA-2048. `RSA`, `ECDSA` and `Ed25519` are classical. Owner `you` for SelfSigned and CA issuers. Owner `vendor` for ACME and other external CAs, because no public CA issues ML-DSA certificates.
- `pq` (auth-cert): `MLDSA` with the gate on, and every client of that certificate verifies ML-DSA. Alpha only, never for production.
- Key exchange: any cert-manager image below v1.18.4 is `classical`, owner `you`.
- `unknown`: no cluster access.

| Endpoint, 8 December 2026 | Status |
| --- | --- |
| `acme-v02.api.letsencrypt.org` | `classical`, refused the hybrid-only probe. Owner `vendor` |
| `charts.jetstack.io` | `pq`, both probes |
| `quay.io` (image pulls) | `classical` on the registry API. See [quay.md](quay.md) |

## Fix

1. `remote` Upgrade to v1.21.3 or v1.20.5. `helm upgrade cert-manager jetstack/cert-manager -n cert-manager --version v1.21.3 --reuse-values`. Read the upgrade notes for CRD changes first. Rollback: `helm rollback cert-manager -n cert-manager`.
2. `local` Remove `GODEBUG=tlsmlkem=0` from `extraEnv` in the Helm values. Show the diff.
3. `key` Pilot ML-DSA on one internal CA path only. Needs v1.22.0-alpha.0 or later, `featureGates: MLDSAPrivateKeys=true` and `webhook.featureGates: MLDSAPrivateKeys=true`, and an API server built with Go 1.27 (Kubernetes v1.38) for the `CertificateSigningRequest` path. Then:
   ```yaml
   privateKey:
     algorithm: MLDSA
     size: 65        # 44 (default), 65 or 87
   ```
   Rollback: turn the gate off and reissue with the old `privateKey`. Clients need Go 1.27 or OpenSSL 3.5+, see [private-pki-mtls.md](private-pki-mtls.md).

## Verify

Rerun the image check after the upgrade. For a pilot certificate: `kubectl get secret <name> -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -text | grep 'Public Key Algorithm'` must show ML-DSA.

## Quiet failures

- The webhook's own serving CA (`cert-manager-webhook-ca`) is generated as ECDSA P-384. It is internal and stays classical.
- A CA issuer with a key made by OpenSSL 3.5 fails: OpenSSL writes ML-DSA keys in the `both` format and Go reads only seed-only keys.
- Vault, Venafi and external issuers pass an ML-DSA request through. The signing CA decides.
- An ML-DSA certificate in a Secret breaks any ingress or app that cannot load it `[inferred]`.

## Sources

- https://github.com/cert-manager/cert-manager/releases/tag/v1.22.0-alpha.0
- https://github.com/cert-manager/cert-manager/blob/master/design/20261007.mldsa-private-keys.md
- https://github.com/cert-manager/cert-manager/blob/v1.22.0-alpha.0/internal/controller/feature/features.go
- https://github.com/cert-manager/cert-manager/blob/v1.22.0-alpha.0/pkg/apis/certmanager/v1/types_certificate.go
- https://github.com/cert-manager/cert-manager/blob/v1.22.0-alpha.0/deploy/charts/cert-manager/values.yaml
- https://github.com/cert-manager/cert-manager/issues/8929
- https://github.com/cert-manager/cert-manager/blob/v1.18.3/cmd/webhook/go.mod
- https://github.com/cert-manager/cert-manager/blob/v1.18.4/cmd/webhook/go.mod
- https://github.com/cert-manager/cert-manager/blob/v1.19.0/cmd/webhook/go.mod
- https://github.com/cert-manager/cert-manager/blob/v1.21.3/pkg/server/tls/authority/authority.go
- https://github.com/cert-manager/cert-manager/releases
- https://go.dev/doc/godebug
