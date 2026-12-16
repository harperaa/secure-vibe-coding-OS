# HashiCorp Vault

As of: 2026-12-07
Bucket: key-exchange

Vault has three exposed parts: its TLS listener, asymmetric keys in the Transit engine, and the PKI engine. The listener follows the Go build of the Vault binary. `[reported]` Transit has `ml-dsa`, `slh-dsa` and `hybrid` key types in Vault Enterprise, and the PKI engine signs with ML-DSA from 2.2.0. Check the API docs for your version and edition.

## Detect

- `vault version`, `VAULT_ADDR`, or `vault_*` resources in Terraform.

## Check

```bash
vault version
openssl s_client -connect <vault-host>:8200 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"
vault list transit/keys 2>/dev/null
vault read -format=json transit/keys/<name> 2>/dev/null | grep '"type"'
```

- Listener: `pq` when the endpoint check negotiates `X25519MLKEM768`.
- Transit: `classical` for `rsa-*`, `ecdsa-*` and `ed25519` key types. Symmetric types (`aes256-gcm96`, `chacha20-poly1305`) are not a finding.
- `unknown`: no token or no network path. Say so.

## Fix

1. `remote` Upgrade Vault to a release whose listener negotiates the hybrid group. Do not trust the Go version alone: `go version -m "$(command -v vault)" | grep -i tlsmlkem` printing `tlsmlkem=0` means classical. The endpoint check is the proof.
2. `key` Transit: where your version and edition offer `ml-dsa` or `hybrid` key types, create a new key and move signers and verifiers across. Otherwise list the classical keys with their owners.
3. `key` PKI engine: treat it as private PKI. See [private-pki-mtls.md](private-pki-mtls.md).
4. `local` Clients: the Vault CLI and SDKs follow their runtime's TLS. See the runtime cookbooks.

## Verify

Rerun the endpoint check against every Vault node and any load balancer in front of them.

## Quiet failures

- A load balancer that terminates TLS in front of Vault. Its policy decides the key exchange, not Vault.
- Auto-unseal through a cloud KMS over a classical connection.

## Sources

- https://www.hashicorp.com/blog/nist-s-post-quantum-cryptography-standards-our-plans
- https://developer.hashicorp.com/vault/api-docs/secret/transit
