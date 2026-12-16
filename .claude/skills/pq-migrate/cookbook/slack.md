# Slack

As of: 2026-12-13
Bucket: key-exchange

Slack is mid-rollout. On 13 December 2026 incoming webhooks (`hooks.slack.com`) refused a hybrid-only handshake on every try, and the Web API host (`slack.com/api`) refused it in most runs and negotiated `X25519MLKEM768` in others. Treat bot tokens and every message your app posts as crossing a `classical` hop with Slack as owner until `slack.com` passes on repeated runs. `api.slack.com`, `edgeapi.slack.com`, Socket Mode and file hosts were `pq`. No Slack statement on post-quantum was found. Request signing is HMAC-SHA256, symmetric and fine.

## Detect

- SDKs: npm `@slack/web-api`, `@slack/bolt`, `@slack/webhook`, PyPI `slack_sdk`, `slack-bolt`, `slackclient`, Go `github.com/slack-go/slack`, Java `com.slack.api:bolt`, Ruby gem `slack-ruby-client`.
- Hosts: `slack.com/api`, `hooks.slack.com/services/`, `wss-primary.slack.com`, `files.slack.com`.
- Env var names: `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_WEBHOOK_URL`, `SLACK_CLIENT_SECRET`. Report names only. A webhook URL is a secret.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'hooks\.slack\.com|slack\.com/api|@slack/[a-z-]+|slack_sdk|slack-bolt|slack-go/slack|SLACK_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in slack.com slack.com slack.com hooks.slack.com api.slack.com wss-primary.slack.com files.slack.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 13 December 2026 |
| --- | --- |
| `hooks.slack.com` | `classical`. Hybrid-only offer refused with alert 40 on 8 of 8 tries. Default lands on X25519. Owner `vendor`. |
| `slack.com` (Web API at `slack.com/api`) | Mixed. Refused on 8 of 8 tries in one run and negotiated the hybrid on 3 of 3 in another, minutes apart. Record `classical`, owner `vendor`, until repeated runs pass. |
| `api.slack.com`, `edgeapi.slack.com` | `pq` on 8 of 8 tries. Both were `classical` on 8 December 2026. |
| `wss-primary.slack.com` (Socket Mode), `files.slack.com` | `pq`. |
| Request signatures (`X-Slack-Signature`, `v0`) | HMAC-SHA256. Symmetric, not exposed. |

## Fix

1. `local` Make sure the runtime behind the SDK offers the hybrid, so your app switches the day Slack does. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
2. Record the Web API and webhook hosts as `classical`, owner `vendor`, with the refused probe as evidence.
3. `local` Socket Mode receives events over the hybrid host instead of a public HTTP endpoint. Replies still go through `slack.com/api` `[inferred]`.
4. `local` Do not post secrets, credentials or regulated data into Slack from code. Link to the record instead.

## Verify

Rerun the host loop. It probes `slack.com` three times because the answer varies by connection. Expect `pq` on every line for `slack.com` and `hooks.slack.com` once Slack finishes switching. Then run your runtime's client check.

## Quiet failures

- `files.slack.com` passing says nothing about the API host that carries the token.
- One passing probe of `slack.com` is not proof. The host answers from several addresses and they do not agree yet.
- Slack's mutual TLS for requests to your app is a separate hop your server decides. See [private-pki-mtls.md](private-pki-mtls.md).

## Sources

- https://docs.slack.dev/authentication/verifying-requests-from-slack
- https://docs.slack.dev/apis/web-api/
