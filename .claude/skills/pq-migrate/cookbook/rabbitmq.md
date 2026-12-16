# RabbitMQ

As of: 2026-12-08
Bucket: key-exchange

RabbitMQ terminates TLS in Erlang/OTP, so the OTP release decides. OTP 29 prefers `x25519mlkem768` by default, and RabbitMQ supports it from 4.4.0 and 4.3.7. OTP 28 can offer it when configured, and OTP 27 cannot. In every case OTP's `crypto` must be linked against OpenSSL 3.5 or later.

## Detect

- `rabbitmqctl version`, `rabbitmq.conf`, `advanced.config`, `rabbitmq-env.conf`.
- `amqps://` and `amqp://` URLs, `listeners.ssl`, `ssl_options.`, `supported_groups`.
- Clients: `pika`, `aio-pika`, npm `amqplib`, `github.com/rabbitmq/amqp091-go`, `com.rabbitmq:amqp-client`, `RabbitMQ.Client`, `lapin`, `bunny`.
- Managed: `aws_mq_broker`, `*.mq.*.amazonaws.com`, `*.cloudamqp.com`.

## Check

First find where each local node listens. Nodes run as `beam.smp`. A node only on `127.0.0.1` or `::1` is `loopback only`, not a finding even with TLS off. Check it again if it is ever bound to another address. For the rest, use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
lsof -nP -iTCP -sTCP:LISTEN | grep beam                                   # macOS and Linux. ss -ltnp on Linux without lsof
rabbitmq-diagnostics server_version && rabbitmq-diagnostics erlang_version
grep -nE '^(listeners\.(tcp|ssl)|ssl_options\.(versions|supported_groups))' /etc/rabbitmq/rabbitmq.conf
openssl s_client -connect <host>:5671 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

- `pq`: `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: `<NULL>`, no group line, a reset, OTP 27 or older, a plain `listeners.tcp` port that leaves the host, or `supported_groups` without `x25519mlkem768`.
- `unknown`: host unreachable, or the local `openssl` is below 3.5. To read OTP's own OpenSSL, use the `erl` check in [erlang-elixir.md](erlang-elixir.md#check).

| Server | Post-quantum when |
| --- | --- |
| RabbitMQ 4.4.0+, 4.3.7+ on OTP 29 | By default, with `crypto` on OpenSSL 3.5+ |
| RabbitMQ 4.3.6+ on OTP 28 | Only with `ssl_options.supported_groups.1 = x25519mlkem768` |
| OTP 27 | Never |
| Official images | `rabbitmq:4.4` ships OTP 29.1.3 and OpenSSL 3.5.10. `4.0` to `4.3` ship OTP 27.3 and stay classical |
| Amazon MQ, CloudAMQP | No statement found. `unknown` |

Clients follow their runtime: pika ([python.md](python.md)), amqplib ([nodejs.md](nodejs.md)), amqp091-go ([go.md](go.md)), the Java client ([java.md](java.md)), Elixir and Erlang clients ([erlang-elixir.md](erlang-elixir.md)).

## Fix

1. `remote` Upgrade to RabbitMQ 4.4 on OTP 29, or `rabbitmq:4.4` images, one node at a time. Rollback: the previous image, one node at a time.
2. `remote` On OTP 28, in `rabbitmq.conf`, then restart the node:
   ```ini
   ssl_options.supported_groups.1 = x25519mlkem768
   ssl_options.supported_groups.2 = x25519
   ssl_options.supported_groups.3 = secp256r1
   ```
   Rollback: remove the three lines and restart.
3. `local` Remove a `supported_groups` list that has no `x25519mlkem768`.
4. `local` Move `amqp://` URLs that leave the host to `amqps://`.

## Verify

Rerun the `openssl s_client` check on 5671 and on every other TLS listener: management 15671, MQTT 8883, STOMP 61614, streams 5551.

## Quiet failures

- Each plugin listener has its own TLS block, for example `management.ssl.*` and `mqtt.listeners.ssl`. One can pass while another stays classical.
- Inter-node traffic uses Erlang distribution, which is plain TCP unless TLS for it is set up separately.
- An OTP 29 build whose `crypto` links OpenSSL 3.0 has no hybrid at all.

## Sources

- https://github.com/rabbitmq/rabbitmq-website/blob/main/blog/2026-10-20-rabbitmq-4.4-release/index.md
- https://www.rabbitmq.com/blog/2026/10/20/rabbitmq-4.4-release
- https://www.rabbitmq.com/docs/which-erlang
- https://www.rabbitmq.com/docs/ssl
- https://github.com/docker-library/rabbitmq/blob/master/versions.json
