# Erlang/OTP, Elixir

As of: 2026-12-08
Bucket: key-exchange

OTP's `ssl` application implements TLS in Erlang and decides the group list and its order, while the `crypto` NIFs only supply primitives from the OpenSSL that OTP was compiled against. OTP 29.0 and later offer `x25519mlkem768` first by default, but only when `crypto` was built on OpenSSL 3.5 or later. OTP 28.3 to 28.x support it as opt-in, and OTP 27 and earlier have no hybrid group.

## Detect

- `erl`, `elixir --version` (its first line names the OTP release), `mix.exs`, `rebar.config`, `.tool-versions`.
- `FROM erlang:`, `FROM elixir:`, `hexpm/elixir:` and `hexpm/erlang:` image tags. Phoenix release Dockerfiles name OTP and Debian in `ARG OTP_VERSION` and `ARG DEBIAN_VERSION`.
- `supported_groups`, `versions: [:"tlsv1.2"]` or `{versions, ['tlsv1.2']}` in `config/*.exs`, `sys.config` and code.
- HTTP clients: Req, Finch and Mint, HTTPoison and hackney, Tesla, `httpc`, gun. Servers: Phoenix on Cowboy or Bandit.

## Check

```bash
erl -noshell -eval '{ok,V} = file:read_file(filename:join([code:root_dir(), "releases", erlang:system_info(otp_release), "OTP_VERSION"])), io:format("~s", [V]), halt().'   # 29+ = default on
erl -noshell -eval 'io:format("~p~n~s~n", [hd(ssl:groups(default)), element(3, hd(crypto:info_lib()))]), halt().'   # x25519mlkem768 first = pq default
erl -noshell -eval 'inets:start(), ssl:start(), {ok,{_,_,B}} = httpc:request(get, {"https://www.cloudflare.com/cdn-cgi/trace", []}, [{ssl, httpc:ssl_verify_host_options(true)}], []), [io:format("~s~n", [L]) || L <- string:split(B, "\n", all), lists:prefix("kex=", L)], halt().'
elixir -e ':inets.start() && :ssl.start() && IO.puts(Regex.run(~r/kex=\S+/, to_string(elem(elem(:httpc.request(:get, {String.to_charlist("https://www.cloudflare.com/cdn-cgi/trace"), []}, [ssl: :httpc.ssl_verify_host_options(true)], []), 1), 2))))'
grep -rnE "supported_groups|\[:?[\"']?tlsv1\.2[\"']?\]" --include='*.ex' --include='*.exs' --include='*.erl' --include='*.config' . | grep -vE '/(deps|_build)/'
```

- `pq`: the `httpc` one-liner prints `kex=X25519MLKEM768`. Req, Finch, Mint, hackney, Cowboy and Bandit set no groups of their own, so they follow the same default. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`, the first default group is `x25519`, OTP below 29 with no `supported_groups` set, `crypto` on OpenSSL below 3.5, or TLS capped at 1.2.
- An OTP server picks the first group in its own list that the client supports. OTP 28 servers prefer `x25519` unless configured.

## Fix

1. `local` Move to OTP 29.1.3 or later: `erlang:29`, `elixir:<version>` (OTP 29 by default) or `elixir:<version>-otp-29`, and `hexpm/elixir:<elixir>-erlang-29.<x>-debian-trixie-<date>` with `DEBIAN_VERSION` on trixie in the runner stage too. Show the diff. `erlang:28`, `elixir:otp-28` and the `elixir:1.18` and `1.19` tags are OTP 28.5. `erlang:27` is on Debian 12.
2. `local` OTP 28.3 to 28.x, when an upgrade must wait. Set the list on every client and server, ML-KEM first:
   ```elixir
   supported_groups: [:x25519mlkem768, :x25519, :secp256r1, :secp384r1]   # Req: connect_options: [transport_opts: [...]]
   ```
   Erlang: `{supported_groups, [x25519mlkem768, x25519, secp256r1, secp384r1]}`.
3. `local` Remove `versions` lists that leave out `tlsv1.3`, and `supported_groups` lists without an ML-KEM group. `eccs` applies only before TLS 1.3, so Plug's `cipher_suite: :strong` and `:compatible` presets do not block the hybrid.
4. `local` Builds with kerl, asdf or mise: point OTP at OpenSSL 3.5 or later, for example `KERL_CONFIGURE_OPTIONS="--with-ssl=<openssl-3.5-prefix>"`, then rebuild `[inferred]`. Homebrew's `erlang` 29.1.3 links `openssl@4`.
5. `remote` Phoenix endpoints on Cowboy or Bandit: deploy the OTP 29 release, then run Verify. Rollback: redeploy the previous release, or set `supported_groups: [:x25519, :secp256r1, :secp384r1]` in the endpoint's `https` options `[inferred]`. Behind a proxy or load balancer, the public hop is the proxy's.
6. `remote` RabbitMQ runs on OTP. See [rabbitmq.md](rabbitmq.md).

## Verify

Rerun the `kex=` one-liner in the deployed release or container. For servers, run `openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'`.

## Quiet failures

- OTP built against OpenSSL 3.0 silently drops every ML-KEM group, and the default falls back to `x25519`. The check is compile time, so a newer runtime library does not help. A Phoenix release built in a `-debian-bookworm-` builder image is the common case.
- Debian 13 packages OTP 27.3 and Ubuntu 24.04 packages OTP 25.3. Distro `erlang` packages are classical.
- OTP 28.3 lists the hybrid groups after the classical ones and sends a key share only for the first group. Treat it as classical until the `kex=` check passes `[inferred]`.
- Erlang distribution over TLS (`inet_tls_dist`) and Postgrex, Redix and AMQP connections use the same `ssl` defaults. The database server decides its side. See [postgresql.md](postgresql.md), [redis.md](redis.md) and [rabbitmq.md](rabbitmq.md).
- OTP 29.1.3 (ssl 11.7.9) fixes HelloRetryRequest handling with ML-KEM groups. Prefer it over 29.0.

## Sources

- https://www.erlang.org/patches/OTP-29.0
- https://www.erlang.org/patches/OTP-28.3
- https://www.erlang.org/patches/OTP-28.1
- https://www.erlang.org/doc/apps/ssl/notes.html
- https://www.erlang.org/doc/apps/ssl/ssl_hardening.html
- https://www.erlang.org/doc/apps/ssl/ssl.html
- https://github.com/erlang/otp/blob/OTP-29.1.3/lib/ssl/src/tls_v1.erl
- https://github.com/erlang/otp/blob/OTP-28.5.0.9/lib/ssl/src/tls_v1.erl
- https://github.com/erlang/otp/blob/OTP-29.1.3/lib/ssl/src/tls_handshake_1_3.erl
- https://github.com/erlang/otp/blob/OTP-29.1.3/lib/crypto/c_src/openssl_config.h
- https://github.com/docker-library/official-images/blob/master/library/erlang
- https://github.com/docker-library/official-images/blob/master/library/elixir
- https://hub.docker.com/r/hexpm/elixir/tags
- https://github.com/phoenixframework/phoenix/blob/main/priv/templates/phx.gen.release/Dockerfile.eex
- https://github.com/elixir-plug/plug/blob/main/lib/plug/ssl.ex
- https://github.com/elixir-mint/mint/blob/main/lib/mint/core/transport/ssl.ex
- https://github.com/benoitc/hackney/blob/master/src/hackney_ssl.erl
- https://github.com/mtrudel/thousand_island/blob/main/lib/thousand_island/transports/ssl.ex
- https://packages.debian.org/trixie/erlang-base
- https://packages.ubuntu.com/noble/erlang-base
- https://github.com/Homebrew/homebrew-core/blob/main/Formula/e/erlang.rb
