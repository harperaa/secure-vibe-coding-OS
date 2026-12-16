# Gemini API: Google AI Studio and Vertex AI endpoints

As of: 2026-12-08
Bucket: key-exchange

The Gemini API (`generativelanguage.googleapis.com`) and the Vertex AI hosts, global, regional and the `rep` data-residency hosts, negotiated `X25519MLKEM768` on both probes on 8 December 2026. Google states that Google Cloud services and Google Front End load balancers support the hybrid. The server side is `pq`, and your client decides the hop. Owner `you`.

## Detect

- SDKs: PyPI `google-genai`, npm `@google/genai`, Go `google.golang.org/genai`, PyPI `google-cloud-aiplatform`.
- Env var names: `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_GENAI_USE_ENTERPRISE`, `GOOGLE_GENAI_USE_VERTEXAI`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`. Report names only.
- Hosts: `generativelanguage.googleapis.com`, `aiplatform.googleapis.com`, `<region>-aiplatform.googleapis.com`, `aiplatform.eu.rep.googleapis.com`, `aiplatform.us.rep.googleapis.com`.
- Claude on Vertex AI uses the same hosts, with `ANTHROPIC_VERTEX_PROJECT_ID` and `CLOUD_ML_REGION`.

## Check

```bash
grep -rnoE 'generativelanguage\.googleapis\.com|aiplatform(\.[a-z]+\.rep)?\.googleapis\.com|google-genai|@google/genai|GEMINI_API_KEY' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in generativelanguage.googleapis.com aiplatform.googleapis.com us-central1-aiplatform.googleapis.com aiplatform.eu.rep.googleapis.com oauth2.googleapis.com; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `generativelanguage.googleapis.com`, `aistudio.google.com` | `pq` on both probes |
| `aiplatform.googleapis.com`, `us-central1-` and `europe-west4-aiplatform.googleapis.com` | `pq` on both probes |
| `aiplatform.eu.rep.googleapis.com`, `aiplatform.us.rep.googleapis.com` | `pq` on both probes |
| `oauth2.googleapis.com` (token exchange for Vertex AI) | `pq` on both probes |

- `pq` for your service: the hosts you call pass, and your runtime passes the [client check](openssl.md#client-check).
- `classical`: a runtime below the hybrid default, or a custom `base_url` in `http_options` that fails the endpoint check.

## Fix

1. `local` Raise the runtime behind the SDK. See [python.md](python.md), [nodejs.md](nodejs.md), [go.md](go.md). The Google Cloud C++ and Rust client libraries offer the hybrid by default. Show the diff.
2. `local` Remove `GOOGLE_CLOUD_CPP_DISABLE_PQC` if it is set. It stops the C++ library from putting the hybrid first on REST.
3. `key` After the client passes, rotate Gemini API keys that crossed a classical client hop. AI Studio, API keys, or Cloud Console, Credentials: create, deploy, then delete the old key. For Vertex AI prefer service account impersonation or workload identity over keys.

## Verify

Rerun the host loop and the client check for the runtime in production.

## Quiet failures

- `GOOGLE_API_KEY` wins over `GEMINI_API_KEY` when both are set. Check both names before you report which key is in use.
- Unrestricted Gemini API keys stopped working on 19 June 2026. A failing call after an upgrade can be the key, not TLS.
- Google's statement covers its front ends in general. It does not list the AI hosts. Their status here comes from the live probe.
- Gemini CLI calls `cloudcode-pa.googleapis.com` with Node. See [gemini-cli.md](gemini-cli.md).

## Sources

- https://docs.cloud.google.com/swift/post-quantum-cryptography
- https://docs.cloud.google.com/cpp/docs/reference/help/post-quantum-cryptography
- https://github.com/googleapis/python-genai
- https://aistudio.google.com/docs/api-key
- https://docs.cloud.google.com/vertex-ai/docs/reference/rest
- https://code.claude.com/docs/en/google-vertex-ai
