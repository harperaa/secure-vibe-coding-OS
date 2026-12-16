# Amazon Bedrock

As of: 2026-12-08
Bucket: key-exchange

The Bedrock hosts tested on 8 December 2026 negotiated `X25519MLKEM768` on both probes: `bedrock-runtime`, `bedrock-agent-runtime`, the `bedrock` control plane, the FIPS runtime host and `bedrock-mantle`. On 7 December `bedrock-agent-runtime` in us-east-1 still answered with P-256, so the rollout is recent and you should probe your own regions. AWS says ML-KEM deployment is underway across all customer-facing service endpoints. Your SDK decides the hop, so the owner is `you`.

## Detect

- SDKs: boto3 `bedrock-runtime` and `bedrock-agent-runtime` clients, npm `@aws-sdk/client-bedrock-runtime`, `@anthropic-ai/bedrock-sdk`, PyPI `anthropic[bedrock]`, Go `service/bedrockruntime`.
- Env var names: `AWS_REGION`, `AWS_BEARER_TOKEN_BEDROCK`, `CLAUDE_CODE_USE_BEDROCK`, `ANTHROPIC_BEDROCK_BASE_URL`, `ANTHROPIC_BEDROCK_MANTLE_BASE_URL`. Report names only.
- Hosts: `bedrock-runtime.<region>.amazonaws.com`, `bedrock-agent-runtime.<region>.amazonaws.com`, `bedrock.<region>.amazonaws.com`, `bedrock-mantle.<region>.api.aws`.

## Check

```bash
grep -rnoE 'bedrock(-agent)?-runtime|bedrock-mantle|client-bedrock-runtime|bedrock-sdk|AWS_BEARER_TOKEN_BEDROCK' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in bedrock-runtime.<region>.amazonaws.com bedrock-agent-runtime.<region>.amazonaws.com bedrock-mantle.<region>.api.aws; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `bedrock-runtime` in us-east-1, us-west-2, eu-central-1, and `bedrock-runtime-fips.us-east-1` | `pq` on both probes |
| `bedrock-agent-runtime` in us-east-1, us-west-2 | `pq` on both probes. P-256 on 7 December. |
| `bedrock.us-east-1.amazonaws.com`, `bedrock-mantle.us-east-1.api.aws`, `sts.amazonaws.com` | `pq` on both probes |

- `pq` for your service: every region you call passes, and your SDK passes the [client check](openssl.md#client-check).
- `classical`: a region that fails, or an SDK that does not offer the hybrid. AWS's readiness list does not name Bedrock, so other regions can differ.

## Fix

1. `local` SDK clients: Python needs OpenSSL 3.5 or later under boto3. Java SDK v2 needs the AWS CRT HTTP client with `.postQuantumTlsEnabled(true)`. Rust needs the `prefer-post-quantum` feature. Others follow their runtime. See [aws.md](aws.md) fix 4. Show the diff.
2. `local` Probe each region in your config, not only us-east-1.
3. `key` Bedrock API keys (`AWS_BEARER_TOKEN_BEDROCK`) and IAM access keys that crossed a classical client hop: create the new credential, deploy it, then deactivate and delete the old one. Prefer short-lived role credentials.

## Verify

Rerun the host loop per region and the client check for the SDK runtime in production.

## Quiet failures

- PrivateLink interface endpoints terminate on a different front end. Probe the VPC endpoint DNS name from inside the VPC `[inferred]`.
- Claude Code on Bedrock uses its own runtime. See [claude-code.md](claude-code.md).

## Sources

- https://aws.amazon.com/security/post-quantum-cryptography/
- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
- https://code.claude.com/docs/en/amazon-bedrock
- https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys.html
