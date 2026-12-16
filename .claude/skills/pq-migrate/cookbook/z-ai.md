# Z.ai (GLM) and Zhipu BigModel

As of: 2026-12-08
Bucket: key-exchange

`api.z.ai` and the mainland host `open.bigmodel.cn` refused a hybrid-only offer with alert 40 on 8 December 2026 and settled on X25519 by default. GLM API traffic, including the coding plan endpoints that agent harnesses use, is `classical` with Z.ai as owner. No Z.ai statement on post-quantum TLS was found.

## Detect

- SDKs: PyPI `zai-sdk` (`ZaiClient`, `ZhipuAiClient`), the older PyPI `zhipuai`, npm `zhipuai`. Often the `openai` or `anthropic` SDK with a Z.ai base URL.
- Env var names: `ZAI_API_KEY`, `ZAI_BASE_URL`, `ZHIPUAI_API_KEY`, `ZHIPUAI_BASE_URL`. Report names only.
- Base URLs: `https://api.z.ai/api/paas/v4/`, coding plan `https://api.z.ai/api/anthropic` and `/api/coding/paas/v4`, mainland `https://open.bigmodel.cn/api/paas/v4/`.

## Check

```bash
grep -rnoE 'api\.z\.ai|open\.bigmodel\.cn|zai-sdk|zhipuai|Z(AI|HIPUAI)_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.z.ai open.bigmodel.cn; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.z.ai` | `classical`. Alert 40 on the hybrid-only offer, X25519 by default. Owner `vendor`. |
| `open.bigmodel.cn` | `classical`, same. Owner `vendor`. |

## Fix

1. Record both hosts as `classical`, owner `vendor`, with the refused hybrid-only probe as evidence.
2. `local` For sensitive prompts, decide whether to call GLM open weights on a host that passes, or on your own server ([vllm.md](vllm.md)) `[inferred]`. Show the diff if you take it.
3. `local` Raise your runtime anyway, so calls switch when Z.ai does. See [python.md](python.md), [nodejs.md](nodejs.md).
4. `key` After the host passes, rotate keys that crossed the classical hop.

## Verify

Rerun the host loop. Expect `X25519MLKEM768` on both probes before you change the status.

## Quiet failures

- Agent harnesses pointed at the coding plan URL send whole files and tool output to this classical host. Check `ANTHROPIC_BASE_URL` in [claude-code.md](claude-code.md) and `baseUrl` in [pi.md](pi.md).

## Sources

- https://docs.z.ai/guides/develop/http/introduction
- https://docs.z.ai/devpack/quick-start
- https://pypi.org/project/zai-sdk/
