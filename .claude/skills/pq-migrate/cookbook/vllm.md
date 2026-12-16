# vLLM

As of: 2026-12-08
Bucket: key-exchange

`vllm serve` listens on port 8000 and, with no `--host`, on every interface. It serves plain HTTP unless you pass `--ssl-keyfile` and `--ssl-certfile`. So a default vLLM server is on the wire with no TLS, which is `classical` with owner `you`. Bound to `127.0.0.1` it gets no finding. With TLS on, Python's `ssl` module and the OpenSSL it links decide the group, so OpenSSL 3.5 or later offers the hybrid.

## Detect

- `pip show vllm`, `vllm --version`, `vllm serve` in scripts, `vllm/vllm-openai` images, Helm charts.
- Flags: `--host`, `--port`, `--ssl-keyfile`, `--ssl-certfile`, `--ssl-ca-certs`, `--ssl-cert-reqs`, `--api-key`.
- Clients: base URLs with `:8000/v1`. Env var names: `VLLM_API_KEY`. Report names only.

## Check

```bash
lsof -nP -iTCP:8000 -sTCP:LISTEN                    # *:8000 or 0.0.0.0:8000 = on the wire. 127.0.0.1:8000 only = loopback
grep -rnE 'vllm serve|vllm-openai|--ssl-(keyfile|certfile)|--host' --include='*.sh' --include='*.yaml' --include='*.yml' --include='Dockerfile*' . | cut -c1-160
python3 -c "import ssl;print(ssl.OPENSSL_VERSION)"  # in the vLLM environment: 3.5+ = hybrid when TLS is on
openssl s_client -connect <host>:8000 -servername <host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -m1 'Negotiated TLS1.3 group'   # with TLS on
```

| Item | Status |
| --- | --- |
| No `--host`, or `--host 0.0.0.0`, no SSL flags | `classical`, no TLS. Owner `you`. |
| `--host 127.0.0.1` | Not on the wire. `Not in use`, `loopback only`. |
| SSL flags set, Python on OpenSSL 3.5+ | `pq` when both probes pass |
| SSL flags set, OpenSSL below 3.5 | `classical`. Owner `you`. |

## Fix

1. `local` Bind to loopback with `--host 127.0.0.1` when only local clients call it. Show the diff.
2. `remote` For remote clients, put [nginx.md](nginx.md), [caddy.md](caddy.md) or [traefik.md](traefik.md) with the hybrid in front, or pass `--ssl-keyfile` and `--ssl-certfile` on an image with OpenSSL 3.5 or later. See [python.md](python.md). Rollback: redeploy the previous command line or image.
3. `local` Across machines without a proxy, use Tailscale 1.106 or later ([tailscale.md](tailscale.md)) or `ssh -L` after [openssh.md](openssh.md) passes.
4. `key` Rotate `--api-key` values that crossed the network in clear text.

## Verify

Rerun the `lsof` line. With TLS on, rerun both probes from [openssl.md](openssl.md#check) against the server port.

## Quiet failures

- vLLM logs `0.0.0.0` for the default host. That means every interface, not loopback.
- `--ssl-ciphers` applies to TLS 1.2 and below only. It does not change TLS 1.3 groups.
- In Kubernetes, a Service in front of vLLM is still plain HTTP inside the cluster unless a mesh or the SSL flags encrypt it. See [kubernetes.md](kubernetes.md).
- Model weights come from Hugging Face. See [huggingface.md](huggingface.md).

## Sources

- https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/entrypoints/common/cli_args.py
- https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/entrypoints/launchers/launcher.py
- https://github.com/vllm-project/vllm/releases/tag/v0.35.0
