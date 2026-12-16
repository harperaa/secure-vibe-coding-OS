# Deno

As of: 2026-12-08
Bucket: key-exchange

Deno uses rustls with the `aws-lc-rs` provider, not OpenSSL. Every release from 2.5.0 to 2.9.8 pins a rustls that supports `X25519MLKEM768` but lists it last and sends only an X25519 key share, so a client gets the hybrid only from servers that ask for it with a HelloRetryRequest. The rustls 0.23.48 upgrade that puts the hybrid first merged on 7 December 2026 and is in no stable release yet, so the rustls version inside the Deno build decides it.

## Detect

- `deno --version`, `deno.json`, `deno.jsonc`, `deno.lock`.
- `FROM denoland/deno:<tag>` in a Dockerfile. Tags: `latest`, `<version>`, and `alpine-`, `debian-`, `ubuntu-`, `distroless-`, `bin-` prefixes.
- `denoland/setup-deno` with `deno-version` in CI.
- Code: `Deno.serve(`, `Deno.connectTls(`, `Deno.listenTls(`, `Deno.startTls(`, `Deno.createHttpClient(`.

## Check

```bash
deno --version                                                         # 2.5.0+ = capable
curl -s "https://raw.githubusercontent.com/denoland/deno/v$(deno -V | cut -d' ' -f2)/Cargo.toml" | grep -E '^rustls ='   # 0.23.48+ = prefers the hybrid
deno eval "console.log((await (await fetch('https://www.cloudflare.com/cdn-cgi/trace')).text()).match(/kex=.*/)[0])"
grep -rnE 'FROM denoland/deno|deno-version' --include='Dockerfile*' --include='*.yml' --include='*.yaml' .
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # a Deno.serve host
```

- `pq` client: rustls 0.23.48 or later in the build, and `kex=X25519MLKEM768`. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical` client: Deno 2.4 and earlier (rustls 0.23.11, no hybrid). Deno 2.5.0 to 2.9.8 also counts as classical against servers that do not send a HelloRetryRequest `[inferred]`. Owner `vendor` until a stable release ships rustls 0.23.48. No flag or environment variable changes the groups.
- `pq` server: `Deno.serve` with TLS picks `X25519MLKEM768` when the client offers it. Observed on 2.9.2 with both key shares and with the hybrid only.
- `kex=X25519MLKEM768` from Cloudflare on 2.5 to 2.9.8 proves support, not preference. Cloudflare asks for the hybrid with a retry.

## Fix

1. `local` Raise Deno 2.4 and earlier to the current 2.9 release now: `deno upgrade`, the `setup-deno` `deno-version`, and the Dockerfile `FROM`. Show the diff.
2. `local` When a stable release lists `rustls = "=0.23.48"` or later in its `Cargo.toml`, pin that version. Which release that is could not be confirmed on 2026-12-08. Canary builds from 7 December 2026 on carry it `[inferred]`.
3. `remote` Redeploy `Deno.serve` services on the new image. Rollback: the previous image tag.
4. `local` Keep `--unsafely-ignore-certificate-errors` out of scripts and CI. It disables certificate checks and leaves the key exchange unchanged.

## Verify

Rerun the `Cargo.toml` lookup and the `kex=` one-liner with the Deno that runs in production. For a Deno server, rerun the `openssl s_client` check.

## Quiet failures

- `DENO_TLS_CA_STORE`, `DENO_CERT`, `--cert` and `NODE_EXTRA_CA_CERTS` change trust only. None of them changes the key exchange.
- `HTTPS_PROXY` sends `fetch` and module downloads through a proxy. `kex=` then describes the proxy.
- `node:tls` and `node:https` in Deno run on rustls. The polyfill validates `ecdhCurve` but does not apply it `[inferred]`.
- Binaries from `deno compile` carry the runtime they were built with. Rebuild after the upgrade `[inferred]`.

## Sources

- https://github.com/denoland/deno/blob/v2.9.8/Cargo.toml
- https://github.com/denoland/deno/pull/37278
- https://github.com/rustls/rustls/blob/v/0.23.40/rustls/src/crypto/aws_lc_rs/mod.rs
- https://github.com/rustls/rustls/releases/tag/v/0.23.48
- https://github.com/denoland/deno/releases
- https://docs.deno.com/runtime/reference/env_variables/
- https://docs.deno.com/runtime/reference/cli/run/
- https://hub.docker.com/r/denoland/deno/tags
