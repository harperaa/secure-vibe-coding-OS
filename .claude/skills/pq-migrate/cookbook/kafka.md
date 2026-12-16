# Kafka

As of: 2026-12-08
Bucket: key-exchange

Brokers and Java clients use the JDK's TLS, so the JDK version decides both ends. JDK 25.0.5 or later and JDK 27 offer the hybrid by default. JDK 21 does not. Clients on librdkafka carry their own OpenSSL, which is post-quantum capable from librdkafka 2.14.2.

## Detect

- `kafka-topics.sh --version`, `kafka-server-start.sh`, `kcat -V`, `server.properties`, `client.properties`.
- `bootstrap.servers`, `security.protocol=SSL` or `SASL_SSL`, `ssl.curves.list`, `jdk.tls.namedGroups`.
- Clients: `org.apache.kafka:kafka-clients`, `confluent-kafka`, `librdkafka`, `node-rdkafka`, `kafkajs`, `github.com/twmb/franz-go`, `github.com/IBM/sarama`, `github.com/segmentio/kafka-go`, `kafka-python`, `aiokafka`, `rdkafka`, `karafka`.
- Managed: `aws_msk_cluster`, `*.kafka.*.amazonaws.com`, `*.confluent.cloud`, `*.aivencloud.com`.

## Check

First find where each local broker listens. Brokers run as `java`, so match the port. A broker only on `127.0.0.1` or `::1` is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address. For the rest, use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep -E 'java.*:(9092|9093|9094)'   # macOS and Linux. ss -ltnp on Linux without lsof
docker exec <broker> java -version 2>&1 | head -1          # or the JDK on the broker host
grep -nE '^(listeners|advertised\.listeners|ssl\.)' <path>/server.properties
grep -rnE 'jdk\.tls\.namedGroups|ssl\.curves\.list' --include='*.properties' --include='*.conf' --include='*.env' --include='Dockerfile*' . | cut -d: -f1,2
python3 -c "import confluent_kafka as k; print(k.libversion())"   # librdkafka version
openssl s_client -connect <host>:<ssl-port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

- `pq`: `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: `<NULL>`, no group line, a reset, a `PLAINTEXT` or `SASL_PLAINTEXT` listener, a broker JDK below the versions below, or a named-groups pin without an ML-KEM group.
- `unknown`: host unreachable, or the local `openssl` is below 3.5.

| Component | Post-quantum when |
| --- | --- |
| Broker, Connect, Streams, Java clients | JDK 25.0.5+ or JDK 27. JDK 21 and 26 stay classical, see [java.md](java.md) |
| `apache/kafka` image | 4.4 uses Temurin 25. 4.1 to 4.3 use Temurin 21 and stay classical |
| librdkafka clients (`confluent-kafka` Python, Go, .NET) | 2.14.2+ bundle OpenSSL 3.5.6 or later. Same version number for `confluent-kafka-python` |
| Distro or Homebrew librdkafka | The system OpenSSL decides |
| KafkaJS | Node, see [nodejs.md](nodejs.md) |
| franz-go, sarama, kafka-go | Go, see [go.md](go.md) |
| kafka-python, aiokafka | Python, see [python.md](python.md) |
| Amazon MSK, Confluent Cloud, Aiven | No statement found. `unknown` until the wire check runs |
| Confluent Cloud management API (`api.confluent.cloud`) | `classical` on 13 December 2026. TLS 1.3 with X25519, hybrid-only offer refused. Owner `vendor`. Broker hosts are per cluster and stay `unknown` until the wire check runs |

## Fix

1. `remote` Run brokers on JDK 25.0.5 or later, or JDK 27, one broker at a time. Rollback: the previous image or `JAVA_HOME`, one broker at a time.
2. `local` Java clients: the same JDK in the build file, CI and base image.
3. `local` Remove `-Djdk.tls.namedGroups=...` and `ssl.curves.list` pins, or put `X25519MLKEM768` first.
4. `local` librdkafka clients: `confluent-kafka` 2.14.2 or later. Show the diff.
5. `local` Move `PLAINTEXT` listeners that leave the host to `SSL` or `SASL_SSL`.

## Verify

Rerun the `openssl s_client` check against every broker's TLS listener, including controller and inter-broker listeners.

## Quiet failures

- Inter-broker and controller listeners are their own hops. A client listener can pass while replication stays classical.
- A floating `temurin:25` tag built before October 2026 holds 25.0.4 or older. Read `java -version` inside the image.
- Kafka has no setting of its own for groups. A named-groups option is proposed as KIP-1376 `[reported]`.
- Proxies such as Kroxylicious are separate hops with their own JDK.

## Sources

- https://builds.shipilev.net/backports-monitor/release-notes-25.0.5.html
- https://github.com/apache/kafka/blob/4.4/docker/jvm/Dockerfile
- https://github.com/apache/kafka/blob/4.3/docker/jvm/Dockerfile
- https://kafka.apache.org/community/downloads/
- https://github.com/confluentinc/librdkafka/blob/master/CHANGELOG.md
- https://github.com/confluentinc/confluent-kafka-python/blob/master/CHANGELOG.md
- https://docs.confluent.io/platform/current/clients/librdkafka/html/md_CONFIGURATION.html
- https://kroxylicious.io/blog/kroxylicious-proxy/2026/11/19/post-quantum-named-groups.html
- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
