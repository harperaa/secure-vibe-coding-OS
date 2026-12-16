# Akamai

As of: 2026-12-08
Bucket: key-exchange

Akamai offers `X25519MLKEM768` to visitors by default through the `pqcClientToEdge` behavior, on Enhanced TLS and Standard TLS hostnames, when the certificate has TLS 1.3 enabled. Traffic between Akamai servers is hybrid by default too. The origin hop is yours. The "PQC to Origin" behavior (`pqcOrigin`) is off until you add it to the property.

## Detect

- `akamai` on `PATH`, a `.edgerc` file, `akamai-edgegrid` or `edgegrid` in dependencies.
- Terraform: `akamai_property`, `akamai_property_rules_builder`, `akamai_property_activation`, `akamai_cps_dv_enrollment`. Hosts: `*.edgekey.net`, `*.edgesuite.net`, `*.akamaized.net`, `*.akamaihd.net`.

## Check

```bash
openssl s_client -connect <your-domain>:443 -servername <your-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
grep -rnE 'pqcClientToEdge|pqc_client_to_edge|pqcOrigin|pqc_origin|disallowed_tls_versions' --include='*.tf' --include='*.json' .
openssl s_client -connect <origin-host>:443 -servername <origin-host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Host or hop, measured 8 December 2026 | Status |
| --- | --- |
| Hostnames on `edgekey.net` (`www.akamai.com`) | `pq` |
| `*.akamaihd.net`, `a248.e.akamai.net` shared names | `pq` |
| `control.akamai.com`, `techdocs.akamai.com` | `pq` |
| A hostname whose certificate has TLS 1.3 disallowed, or `pqcClientToEdge` set to `false` | `classical` |
| Origin hop without `pqcOrigin` | `classical` |
| Origin hop with `pqcOrigin` and a `pq` origin | `pq` |

- `pqcOrigin` needs origin type "Your Origin", TLS 1.3 at the origin, and the SNI TLS Extension option in the Origin Server behavior. The rule format `v2026-11-12` lists both behaviors as GA.

## Fix

1. `remote` Origin hop: make the origin post-quantum first with its own cookbook, such as [nginx.md](nginx.md) or [aws.md](aws.md). Then add "Post Quantum Cryptography (PQC) to Origin" to the property in Property Manager, or `pqc_origin { enabled = true }` in `akamai_property_rules_builder`. Activate on staging, run Verify, then activate on production. Rollback: activate the previous property version.
2. `remote` Certificates with TLS 1.3 in `disallowed_tls_versions`: remove it from the CPS enrollment's deployment settings and deploy. Rollback: put it back.
3. `remote` Properties with `pqcClientToEdge` set to `false`: remove the override and activate. Rollback: activate the previous version.

## Verify

Rerun the endpoint check against each hostname. For the origin hop, confirm the active version has `pqcOrigin`, and that the origin check passes. Akamai falls back to X25519 silently when the origin lacks the hybrid.

## Quiet failures

- Hostnames that share one certificate can bypass PQC when only some of them enable it.
- An origin without the hybrid costs one extra round trip per new connection, a HelloRetryRequest.
- Older Terraform docs call `pqc_origin` limited availability and Enhanced TLS only. The newer Property Manager docs say GA on both. Check your contract if activation fails.

## Sources

- https://techdocs.akamai.com/property-mgr/reference/ga-pqc-client-to-edge
- https://techdocs.akamai.com/property-mgr/reference/ga-pqc-origin
- https://techdocs.akamai.com/property-mgr/docs/pqc-origin
- https://techdocs.akamai.com/terraform/docs/pqc-origin
- https://techdocs.akamai.com/terraform/docs/cps-rc-dv-enrollment
- https://www.akamai.com/blog/security/2026/dec/post-quantum-cryptography-move-calmly-with-urgency
