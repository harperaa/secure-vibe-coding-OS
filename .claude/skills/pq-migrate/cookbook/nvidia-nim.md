# NVIDIA NIM: API catalog and self-hosted containers

As of: 2026-12-08
Bucket: key-exchange

The hosted NIM endpoints `integrate.api.nvidia.com` and `ai.api.nvidia.com` refused a hybrid-only offer on 8 December 2026 and settled on X25519. Hosted NIM traffic is `classical` with NVIDIA as owner. Self-hosted NIM containers serve plain HTTP on port 8000 by default, which is `classical` with owner `you` once it leaves the machine. With `NIM_SSL_MODE=TLS`, an nginx inside the container terminates TLS.

## Detect

- Base URL `https://integrate.api.nvidia.com/v1`, PyPI `langchain-nvidia-ai-endpoints`, `nvcr.io/nim/` images.
- Env var names: `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, `NGC_API_KEY`, `NIM_SSL_MODE`, `NIM_SSL_KEY_PATH`, `NIM_SSL_CERTS_PATH`, `NIM_SSL_CA_CERTS_PATH`. Report names only.

## Check

```bash
grep -rnoE '(integrate|ai)\.api\.nvidia\.com|nvcr\.io/nim/[a-z0-9/_.-]+|N(VIDIA|GC|IM)_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in integrate.api.nvidia.com ai.api.nvidia.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'nvapi-[A-Za-z0-9_-]{20,}' --include='.env*' . 2>/dev/null | wc -l   # files holding keys, a count only
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `integrate.api.nvidia.com`, `ai.api.nvidia.com` | `classical`. `<NULL>` on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| Self-hosted NIM, `NIM_SSL_MODE` unset or `DISABLED`, reached from another machine | `classical`, no TLS. Owner `you`. |
| Self-hosted NIM bound or published to loopback only | Not on the wire. `Not in use`, `loopback only`. |
| Self-hosted NIM with `NIM_SSL_MODE=TLS` or `MTLS` | Run both probes on port 8000. The container's nginx and OpenSSL decide. |

## Fix

1. Record the hosted endpoints as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
2. `remote` Self-hosted: set `NIM_SSL_MODE=TLS` with key and certificate paths, or put [nginx.md](nginx.md) or [caddy.md](caddy.md) with the hybrid in front. Rollback: redeploy without the variables.
3. `local` Publish container ports on `127.0.0.1` when only local clients call them. Show the diff.
4. `key` Rotate `nvapi-` keys that crossed the hosted hop after it passes, and any NGC key baked into images.

## Verify

Rerun the host loop. For a self-hosted container with TLS on, run both endpoint probes against port 8000.

## Quiet failures

- Speech and Maxine NIMs spell the variable `NIM_SSL_CERT_PATH` and use port 8001 for gRPC.
- `NIM_SSL_MODE=TLS` passes only if the container's OpenSSL is 3.5 or later. An older image is classical even with TLS on.

## Sources

- https://docs.api.nvidia.com/nim/reference/llm-apis
- https://docs.nvidia.com/nim/large-language-models/latest/reference/advanced-configuration.html
- https://docs.langchain.com/oss/python/integrations/chat/nvidia_ai_endpoints
