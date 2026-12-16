# Azure

As of: 2026-12-07
Bucket: key-exchange

Front Door and App Service are hybrid by default. Blob Storage, Key Vault and API Management negotiated classical `secp384r1` on 7 December 2026, and none of them has a customer setting. The practical fix is to put Front Door in front of what can sit behind it.

## Detect

- `az` on `PATH`
- Terraform: `azurerm_cdn_frontdoor_*`, `azurerm_application_gateway`, `azurerm_api_management`, `azurerm_storage_account`, `azurerm_key_vault`
- Hosts: `*.azurefd.net`, `*.azurewebsites.net`, `*.blob.core.windows.net`, `*.vault.azure.net`, `*.azure-api.net`, `*.openai.azure.com`

## Check

```bash
az afd custom-domain list -g <rg> --profile-name <profile> --query '[].[hostName,tlsSettings]'
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"
```

| Service | Status |
| --- | --- |
| Front Door Standard, Premium | `pq` by default. Key exchange policy `Standard` includes `X25519MLKEM768`. `Enhanced`, or `Custom` without it, is `classical`. |
| App Service, Functions inbound | Rolling out by default, no setting. Run the endpoint check. |
| Blob Storage, Key Vault, API Management | `classical` (secp384r1), no setting. |
| Application Gateway | `classical`, no group setting `[reported]`. |
| Key Vault keys | No post-quantum key types. Vaults offer RSA, EC and oct-HSM, Managed HSM offers RSA-HSM, EC-HSM and oct-HSM. See [hsm-hardware-keys.md](hsm-hardware-keys.md). |
| Azure OpenAI, AI Foundry | `classical`. TLS 1.3 with secp384r1 only, both probes refused on 8 December 2026. Owner Microsoft. See [azure-openai.md](azure-openai.md). |
| VPN Gateway | Classical groups only. See [strongswan.md](strongswan.md). |
| Windows VMs, IIS, Kestrel | See [os-defaults.md](os-defaults.md). |
| AKS | From 30 April 2027 kubelet, containerd and managed add-ons start offering the hybrid through node image and add-on releases. Clusters on Kubernetes 1.38 or later offer it from the start. The app routing add-on runs ingress-nginx, whose patches ended in November 2026. See [kubernetes.md](kubernetes.md), [ingress-nginx.md](ingress-nginx.md) and [istio.md](istio.md). |
| Microsoft Container Registry (`mcr.microsoft.com`) | Microsoft says it supports the hybrid. Probes on 8 December 2026 got no group on either offer. Run the endpoint check yourself and record what you see. |

## Fix

1. `remote` Front Door custom domains on `Enhanced` or `Custom`:
   ```bash
   az afd custom-domain update -g <rg> --profile-name <profile> --custom-domain-name <name> --server-tls-group-policy Standard
   ```
   Rollback: set the previous policy.
2. `remote` Put Front Door in front of Application Gateway, API Management and App Service where the architecture allows it. This covers the client hop only.
3. `remote` Blob Storage and Key Vault have no fix today. Record them as `classical` with Microsoft as owner, and keep sensitive payloads encrypted before upload with [age.md](age.md) or [symmetric.md](symmetric.md).

## Verify

Rerun the endpoint check against each custom domain.

## Quiet failures

- Front Door to origin is a second TLS hop. The client hop passing says nothing about it.
- SDK clients on Windows use Schannel, which is off by default. See [os-defaults.md](os-defaults.md).

## Sources

- https://github.com/Azure/AKS/issues/6087
- https://learn.microsoft.com/en-us/azure/aks/app-routing-nginx-to-gateway-api-migration
- https://learn.microsoft.com/en-us/azure/key-vault/keys/about-keys
- https://learn.microsoft.com/en-us/azure/frontdoor/tls-key-exchange-policy
- https://learn.microsoft.com/en-us/cli/azure/afd/custom-domain
- https://azure.github.io/AppService/2026/11/09/post-quantum-tls-app-service-azure-functions.html
- https://learn.microsoft.com/en-us/azure/vpn-gateway/vpn-gateway-about-compliance-crypto
