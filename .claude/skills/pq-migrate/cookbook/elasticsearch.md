# Elasticsearch, OpenSearch

As of: 2026-12-08
Bucket: key-exchange

Both are Java servers that ship a bundled JDK, so the bundled JDK decides the HTTP and transport ports. JDK 25.0.5 or later and JDK 27 offer the hybrid by default. JDK 21, 26 and 25.0.4 or older do not. An override such as `ES_JAVA_HOME` replaces the bundled JDK.

## Detect

- `elasticsearch --version`, `opensearch --version`, `elasticsearch.yml`, `opensearch.yml`, `ES_JAVA_HOME`, `OPENSEARCH_JAVA_HOME`.
- `xpack.security.http.ssl`, `xpack.security.transport.ssl`, `plugins.security.ssl`.
- Clients: `@elastic/elasticsearch`, `elasticsearch` (PyPI), `co.elastic.clients`, `github.com/elastic/go-elasticsearch`, `opensearch-py`, `@opensearch-project/opensearch`, `org.opensearch.client`, `github.com/opensearch-project/opensearch-go`.
- Managed: `aws_opensearch_domain`, `aws_elasticsearch_domain`, `*.es.amazonaws.com`, `*.elastic-cloud.com`, `*.cloud.es.io`.

## Check

First find where each local node listens. Nodes run as `java`, so match the port. A node only on `127.0.0.1` or `::1` is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address. For the rest, use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep -E 'java.*:(9200|9300)'           # macOS and Linux. ss -ltnp on Linux without lsof
curl -su <user> 'https://<host>:9200/_nodes/jvm?filter_path=nodes.*.version,nodes.*.jvm.version,nodes.*.jvm.using_bundled_jdk'   # ENGINEER-RUN: prompts for a password; the agent never handles it
openssl s_client -connect <host>:9200 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # HTTP
openssl s_client -connect <host>:9300 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # transport
```

- `pq`: `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: `<NULL>`, no group line, a reset, `http://` on a port that leaves the host, or a node JDK from the classical list.
- `unknown`: host unreachable, the transport port needs a client certificate you do not have, or the local `openssl` is below 3.5.

| Server | Post-quantum when |
| --- | --- |
| Elasticsearch | Bundled JDK 27 from 8.19.22, 9.4.8, 9.5.5 and 9.6.0. Every 9.3 release and earlier patches bundle JDK 25.0.2 or older, or JDK 26 |
| OpenSearch | Bundled JDK 25.0.5 from 3.10.0. 3.9 and older bundle older JDKs. 2.19 bundles JDK 21 |
| Amazon OpenSearch Service | Not on AWS's post-quantum list. `unknown` |
| Elastic Cloud | No statement found. `unknown` |

Clients follow their runtime: Node ([nodejs.md](nodejs.md)), Python ([python.md](python.md)), Java ([java.md](java.md)), Go ([go.md](go.md)). Kibana, Logstash, Beats and OpenSearch Dashboards are separate clients with their own runtimes.

## Fix

1. `remote` Upgrade to a release in the table with a rolling restart. Take a snapshot first. Rollback is a snapshot restore, because neither product supports downgrades.
2. `remote` Remove `ES_JAVA_HOME` or `OPENSEARCH_JAVA_HOME`, or point it at JDK 25.0.5 or later. Rollback: restore the variable.
3. `local` Remove `-Djdk.tls.namedGroups=...` from `jvm.options` and `jvm.options.d/`, or put `X25519MLKEM768` first.
4. `local` Raise client runtimes per their cookbooks.

## Verify

Rerun both `openssl s_client` checks against every node, then read `jvm.version` again from `_nodes/jvm`.

## Quiet failures

- Elasticsearch ignores `JAVA_HOME` and reads only `ES_JAVA_HOME`. OpenSearch reads `OPENSEARCH_JAVA_HOME`, then `JAVA_HOME`.
- The transport port between nodes is its own hop. HTTP can pass while replication stays classical.
- A load balancer or proxy in front of port 9200 terminates TLS itself. Check it with its own cookbook.

## Sources

- https://github.com/elastic/elasticsearch/blob/v9.4.8/build-tools-internal/version.properties
- https://github.com/elastic/elasticsearch/blob/v9.3.8/build-tools-internal/version.properties
- https://github.com/elastic/elasticsearch/blob/main/distribution/src/bin/elasticsearch-env
- https://github.com/opensearch-project/OpenSearch/blob/3.10.0/gradle/libs.versions.toml
- https://github.com/opensearch-project/OpenSearch/blob/main/distribution/src/bin/opensearch-env
- https://builds.shipilev.net/backports-monitor/release-notes-25.0.5.html
- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
