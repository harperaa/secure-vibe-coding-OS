# Hugging Face Hub: model downloads, tokens and model signing

As of: 2026-12-08
Bucket: key-exchange

`huggingface.co`, the Inference Providers router and every host on Hugging Face's current download allowlist negotiated `X25519MLKEM768` on both probes on 8 December 2026. One older CDN host, `cdn-lfs.hf.co`, refused the hybrid. Downloads are `pq` when your runtime offers the hybrid, so the owner is `you`. Signing is different: OpenSSF model signing supports only ECDSA keys today, so a signed model has a classical signature with no ML-DSA option yet.

## Detect

- Code: `from_pretrained(`, `snapshot_download(`, `hf_hub_download(`, `pipeline(`. CLI: `hf download`, `huggingface-cli download`.
- Packages: PyPI `huggingface_hub`, `transformers`, `diffusers`, npm `@huggingface/hub`, `@huggingface/inference`.
- Env var names: `HF_TOKEN`, `HF_ENDPOINT`, `HF_HUB_OFFLINE`. Model signing: PyPI `model-signing`, files named `model.sig`. Report names only.

## Check

```bash
grep -rnE '(from_pretrained|snapshot_download|hf_hub_download)\(' --include='*.py' . | grep -v 'revision=' | cut -c1-160   # unpinned downloads
for h in huggingface.co router.huggingface.co cas-server.xethub.hf.co transfer.xethub.hf.co us.aws.cdn.hf.co cdn-lfs-us-1.hf.co cdn-lfs.hf.co; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
grep -rlE 'hf_[A-Za-z0-9]{30,}' --include='.env*' . 2>/dev/null | wc -l   # files holding tokens, a count only
```

| Host | 8 December 2026 |
| --- | --- |
| `huggingface.co`, `hf.co`, `api.hf.co`, `router.huggingface.co` | `pq` on both probes |
| `cas-server.xethub.hf.co`, `transfer.xethub.hf.co`, their `-eu` twins, `us.aws.cdn.hf.co`, `us.gcp.cdn.hf.co`, `cdn-lfs-us-1.hf.co`, `cdn-lfs-eu-1.hf.co` | `pq` on both probes |
| `cas-bridge.xethub.hf.co` (legacy, not on the current allowlist) | `pq` on both probes |
| `cdn-lfs.hf.co` (legacy) | `classical`. Hybrid-only offer refused. Default lands on X25519. Owner `vendor`. |
| OpenSSF model signing (`model-signing` 1.1.1) | `classical` signature: ECDSA P-256, P-384 or P-521, or Sigstore. Owner `vendor`. |

## Fix

1. `local` Raise the Python or Node runtime that downloads. See [python.md](python.md), [nodejs.md](nodejs.md). Show the diff.
2. `local` Pin downloads to a commit: `revision="<commit sha>"` in `from_pretrained`, `snapshot_download` and `hf_hub_download`. A pin makes a tampered or replaced file fail to resolve `[inferred]`. Show the diff.
3. `local` If `HF_ENDPOINT` points at a mirror or proxy, run the endpoint check on that host.
4. `key` After the client passes, rotate `HF_TOKEN` values that crossed a classical hop. Settings, Access Tokens: create a fine-grained token, deploy it, then invalidate the old one.
5. Model signatures: keep signing with `model-signing`, and record the signature as `classical`. ML-DSA support is requested in sigstore/model-transparency issue 595, which is open. A first ML-DSA pull request was closed unmerged.

## Verify

Rerun the host loop and the unpinned-download grep. Expect no unpinned calls in production code.

## Quiet failures

- `revision="main"` is the default and is not a pin.
- A firewall allowlist built from an old list can force traffic through legacy hosts such as `cdn-lfs.hf.co`.
- LM Studio, vLLM, llama.cpp and Ollama's Hugging Face pulls all land on these hosts with their own runtime. See [vllm.md](vllm.md) and [lm-studio.md](lm-studio.md).

## Sources

- https://huggingface.co/docs/huggingface_hub/package_reference/file_download
- https://github.com/huggingface/hub-docs/blob/main/docs/hub/models-downloading.md
- https://github.com/huggingface/huggingface_hub/blob/main/src/huggingface_hub/constants.py
- https://github.com/sigstore/model-transparency/issues/595
- https://github.com/sigstore/model-transparency/blob/main/src/model_signing/_signing/sign_ec_key.py
- https://github.com/sigstore/model-transparency/releases
