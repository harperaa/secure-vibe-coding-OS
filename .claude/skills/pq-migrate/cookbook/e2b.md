# E2B sandboxes

As of: 2026-12-08
Bucket: key-exchange

E2B runs agent code in cloud sandboxes. The API host `api.e2b.app`, the older `api.e2b.dev`, `sandbox.e2b.app` and a documented sandbox host `3000-<id>.e2b.app` negotiated `X25519MLKEM768` on both probes on 8 December 2026. The server side is `pq`, and the SDK's runtime decides your hop. Owner `you`. Calls made from inside a sandbox use the sandbox image's TLS stack.

## Detect

- SDKs: npm and PyPI `e2b`, `@e2b/code-interpreter`, `e2b-code-interpreter`.
- Env var names: `E2B_API_KEY`, `E2B_DOMAIN`, `E2B_API_URL`, `E2B_SANDBOX_URL`. Report names only.
- Hosts: `api.e2b.app`, `sandbox.e2b.app`, sandbox hosts `<port>-<sandbox-id>.e2b.app`.

## Check

```bash
grep -rnoE '[a-z0-9.-]*e2b\.(app|dev)|code-interpreter|E2B_[A-Z_]+' --exclude-dir=node_modules --exclude-dir=.venv . | cut -d: -f1,3 | sort -u
for h in api.e2b.app sandbox.e2b.app api.e2b.dev; do for g in X25519MLKEM768 X25519MLKEM768:X25519; do printf '%s %s: ' $h $g; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups $g </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|Peer Temp Key' || echo 'no handshake'; done; done
```

| Host | 8 December 2026 |
| --- | --- |
| `api.e2b.app`, `api.e2b.dev`, `sandbox.e2b.app` | `pq` on both probes |
| `<port>-<sandbox-id>.e2b.app` (public sandbox URLs) | `pq` on both probes for the documented example host |
| Outbound calls from inside a sandbox | Decided by the template image. See [openssl.md](openssl.md#check). |
| Self-hosted E2B | Your own ingress. Run the endpoint check. |

## Fix

1. `local` Raise the runtime behind the SDK. See [nodejs.md](nodejs.md), [python.md](python.md). Show the diff.
2. `local` Build sandbox templates on a base image with OpenSSL 3.5 or later, so code inside calls out with the hybrid. Show the Dockerfile diff.
3. `key` After the client passes, rotate `E2B_API_KEY` values that crossed a classical client hop. Dashboard, API keys: create, deploy, then delete the old key.

## Verify

Rerun the host loop and the client check for the SDK's runtime. Run the client check inside one sandbox from the template.

## Quiet failures

- Self-hosted E2B depends on its own DNS and proxy setup, which the cloud probes do not cover.

## Sources

- https://github.com/e2b-dev/E2B/blob/main/packages/js-sdk/src/connectionConfig.ts
- https://docs.e2b.dev/network/public-url
- https://www.npmjs.com/package/e2b
