# Alibaba Cloud Model Studio (DashScope, Qwen API)

As of: 2026-12-08
Bucket: key-exchange

The DashScope hosts `dashscope.aliyuncs.com` (Beijing), `dashscope-intl.aliyuncs.com` (Singapore) and `cn-hongkong.dashscope.aliyuncs.com` refused a hybrid-only offer on 8 December 2026 and settled on X25519. Qwen API traffic on these hosts is `classical` with Alibaba Cloud as owner. Alibaba documents a post-quantum default for its ESA edge product, but not for Model Studio.

## Detect

- SDKs: PyPI `dashscope`, npm `dashscope`, or the `openai` SDK with a `/compatible-mode/v1` base URL.
- Env var names: `DASHSCOPE_API_KEY`, `DASHSCOPE_HTTP_BASE_URL`, `DASHSCOPE_BASE_URL`. Report names only.
- Hosts: `dashscope.aliyuncs.com`, `dashscope-intl.aliyuncs.com`, `cn-hongkong.dashscope.aliyuncs.com`, and the newer per-workspace `<WorkspaceId>.<region>.maas.aliyuncs.com`.

## Check

```bash
grep -rnoE '[a-z0-9.-]*(dashscope(-intl)?\.aliyuncs\.com|maas\.aliyuncs\.com)|DASHSCOPE_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in dashscope.aliyuncs.com dashscope-intl.aliyuncs.com cn-hongkong.dashscope.aliyuncs.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `dashscope.aliyuncs.com`, `dashscope-intl.aliyuncs.com` | `classical`. Alert 40 on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| `cn-hongkong.dashscope.aliyuncs.com` | `classical`. `<NULL>` on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| `<WorkspaceId>.<region>.maas.aliyuncs.com` | `unknown`. Probe your own workspace host. |

## Fix

1. Record each host as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
2. `local` If you have a workspace host, probe it. Move to it only if it passes. Show the diff.
3. `local` For sensitive prompts, decide whether to run Qwen open weights on your own server ([vllm.md](vllm.md)) or a host that passes `[inferred]`.
4. `key` After the host passes, rotate keys that crossed the classical hop. Keys work only in the region that created them.

## Verify

Rerun the host loop. Expect `X25519MLKEM768` on both probes before you change the status.

## Quiet failures

- ESA's post-quantum default covers sites behind ESA. Nothing shows that DashScope sits behind it.

## Sources

- https://www.alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope
- https://www.alibabacloud.com/help/en/edge-security-acceleration/esa/user-guide/post-quantum-encryption
- https://pypi.org/project/dashscope/
