# Private PKI, mTLS

As of: 2026-12-07
Bucket: auth-cert

Public web certificates are not yours to migrate yet. Private PKI is, because you control both the signer and the verifier. OpenSSL 3.5 and later generate and verify ML-DSA keys and certificates.

Two separate things are in play. The key exchange of an mTLS connection is covered by the TLS cookbooks. This cookbook is about the certificates.

## Detect

- An internal CA: `step-ca`, `cfssl`, cert-manager, Vault PKI, AWS Private CA.
- mTLS settings: `ssl_client_certificate`, `RequireAndVerifyClientCert`, `client_ca_file`, service mesh peer authentication.

## Check

```bash
openssl x509 -in <cert.pem> -noout -text | grep -E 'Signature Algorithm|Public Key Algorithm' | sort -u
openssl s_client -connect <host>:<port> -showcerts </dev/null 2>/dev/null | openssl x509 -noout -text | grep -E 'Signature Algorithm|Public Key Algorithm' | sort -u
```

- `classical`: RSA or ECDSA in either line.
- `pq`: ML-DSA in both.
- Record the certificate lifetime. Short-lived leaf certificates are low risk. A ten-year root is not.

## Fix

1. `key` Pilot an ML-DSA internal CA for one service-to-service path where you own both ends:
   ```bash
   # The engineer runs this in a directory OUTSIDE the repo; the key is encrypted and must never be committed
   openssl genpkey -algorithm ML-DSA-65 -aes-256-cbc -out ca.key
   openssl req -x509 -new -key ca.key -subj "/CN=internal-pq-ca" -days 3650 -out ca.crt
   ```
2. Before rollout, check that every client in the path can verify ML-DSA chains: Go (from 1.27 only), Java, Envoy, your service mesh, your load balancer. `[reported]` step-ca cannot issue ML-DSA certificates yet. cert-manager has it only behind the alpha gate `MLDSAPrivateKeys` in v1.22.0-alpha.0 ([cert-manager.md](cert-manager.md)). Kubernetes accepts ML-DSA certificate requests from v1.38, which is at rc.0 and due on 16 December 2026. Linkerd verifies only ECDSA, Ed25519 and RSA chains, and Istio 1.32 has no ML-DSA option for its CA ([linkerd.md](linkerd.md), [istio.md](istio.md)).
3. `local` Keep issuance automated and lifetimes short, with no certificate pinning. The later switch is then a config change.
4. `remote` Edge to origin: Cloudflare supports ML-DSA for Authenticated Origin Pulls, which makes it a ready first target.
5. AWS Private CA issues ML-DSA chains. See [aws.md](aws.md).

## Verify

Rerun the Check against the live endpoint, then run a real request through the path. A handshake that verifies in OpenSSL can still fail in a client library that lacks ML-DSA.

## Quiet failures

- Certificate pinning in mobile apps and agents. It blocks every later rotation.
- ML-DSA certificates are several kilobytes. Check handshake size limits on proxies and load balancers.
- A long-lived classical root that stays trusted after the leaves move.

## Sources

- https://blog.cloudflare.com/post-quantum-authentication-to-origins/
- https://letsencrypt.org/2026/06/03/pq-certs.html
