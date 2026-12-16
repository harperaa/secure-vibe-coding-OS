# Algolia

As of: 2026-12-08
Bucket: key-exchange

Algolia's search and indexing hosts refused a hybrid-only handshake on 8 December 2026. Every record you index and every query your users type crosses a `classical` hop with Algolia as owner. The analytics, insights, crawler and query suggestion hosts were `pq`. Algolia's security docs require TLS but say nothing about post-quantum.

## Detect

- SDKs: npm `algoliasearch`, `instantsearch.js`, `react-instantsearch`, `@algolia/client-search`, PyPI `algoliasearch`, Go `github.com/algolia/algoliasearch-client-go`, Ruby gem `algolia`, PHP `algolia/algoliasearch-client-php`, Java `com.algolia:algoliasearch`.
- Hosts: `<APP_ID>-dsn.algolia.net`, `<APP_ID>.algolia.net`, `<APP_ID>-1.algolianet.com` to `-3`, `insights.algolia.io`, `analytics.algolia.com`.
- Env var names: `ALGOLIA_APP_ID`, `ALGOLIA_API_KEY`, `ALGOLIA_ADMIN_API_KEY`, `ALGOLIA_SEARCH_API_KEY`, `NEXT_PUBLIC_ALGOLIA_APP_ID`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later. Put your app ID in place of `<APP_ID>`:

```bash
grep -rnoE 'algolia(net)?\.(net|com|io)|algoliasearch|instantsearch|ALGOLIA_[A-Z_]+' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in <APP_ID>-dsn.algolia.net <APP_ID>-1.algolianet.com insights.algolia.io analytics.algolia.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Host | Status, 8 December 2026 |
| --- | --- |
| `<APP_ID>-dsn.algolia.net`, `<APP_ID>.algolia.net`, `<APP_ID>-1.algolianet.com` | `classical`. Hybrid-only offer refused with alert 40. Default lands on X25519. Measured with Algolia's public demo app. Owner `vendor`. |
| `insights.algolia.io`, `analytics.algolia.com`, `crawler.algolia.com`, `query-suggestions.us.algolia.com` | `pq`. |
| Secured API keys | Derived with HMAC-SHA256. Symmetric, not exposed. |

## Fix

1. `local` Make sure the runtime behind the SDK offers the hybrid, so indexing switches the day Algolia does. See [nodejs.md](nodejs.md), [python.md](python.md), [go.md](go.md), [java.md](java.md).
2. Record the search hosts as `classical`, owner `vendor`, with the refused probe as evidence.
3. `local` Index only the fields search needs. Keep personal and regulated fields out of records `[inferred]`. Show the diff.
4. `remote` Ask Algolia support for a key exchange timeline.

## Verify

Rerun the host loop with your app ID. Expect `pq` for the DSN host once Algolia switches.

## Quiet failures

- InstantSearch queries go from your visitors' browsers straight to the classical hosts. Your own client upgrade does not cover them.
- The insights host passing says nothing about the search host.

## Sources

- https://support.algolia.com/hc/en-us/articles/4406975260945-Is-my-data-encrypted-and-secured
- https://www.algolia.com/doc/libraries/sdk/methods/search/generate-secured-api-key
