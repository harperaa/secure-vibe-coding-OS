# Bun

As of: 2026-12-08
Bucket: key-exchange

Bun bundles its own BoringSSL and ignores the system OpenSSL and Node's OpenSSL. Bun 1.4.1 (4 September 2026) moved to a BoringSSL that puts `X25519MLKEM768` first in its default groups, so `fetch`, `Bun.serve`, `Bun.connect`, `node:tls` and `node:https` are hybrid by default. Bun 1.4.0 and every 1.3.x release are classical, and the version is the one thing that decides it.

## Detect

- `bun --version`, `bun.lock`, `bun.lockb`, `bunfig.toml`.
- `"packageManager": "bun@<version>"` or `engines.bun` in `package.json`.
- `FROM oven/bun:<tag>` in a Dockerfile. Tags: `latest`, `1`, `1.4`, `1.4.5`, with `-alpine`, `-debian`, `-slim` and `-distroless` variants.
- `oven-sh/setup-bun` with `bun-version` in CI.
- Code: `Bun.serve(`, `Bun.connect(`, `Bun.listen(`, and `ecdhCurve` in a `tls` object.

## Check

```bash
bun --version                                                          # 1.4.1+ = capable
bun -e "console.log((await (await fetch('https://www.cloudflare.com/cdn-cgi/trace')).text()).match(/kex=.*/)[0])"
grep -rnE 'ecdhCurve' --include='*.ts' --include='*.js' --include='*.mjs' . | grep -v node_modules   # pins replace the default
grep -rnE 'FROM oven/bun|bun-version' --include='Dockerfile*' --include='*.yml' --include='*.yaml' .
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # a Bun.serve host
```

- `pq`: `kex=X25519MLKEM768`, and the server check prints `X25519MLKEM768`. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`, a Bun below 1.4.1 (observed: 1.3.12 does not list the hybrid at all), an image tag below `1.4.1`, or an `ecdhCurve` value without `X25519MLKEM768`.

## Fix

1. `local` Run `bun upgrade` on the machine. Raise `packageManager`, `engines.bun`, the `setup-bun` `bun-version` and the Dockerfile `FROM` to `1.4.1` or later. `oven/bun:1.4` tracks the line. Show the diff.
2. `local` Remove `ecdhCurve` from `tls` options. Any value replaces BoringSSL's default list.
3. `local` Rebuild binaries made with `bun build --compile`. They carry the runtime of the build machine `[inferred]`.
4. `remote` Redeploy each `Bun.serve` service on the new image. Rollback: redeploy the previous image tag.
5. Primitives: Bun 1.4 adds ML-KEM and ML-DSA to `crypto.subtle` and `node:crypto`. ML-KEM-512 and SLH-DSA are not available.

## Verify

Rerun the `kex=` one-liner with the Bun version that runs in production, inside the image when it is containerized. For a Bun server, rerun the `openssl s_client` check from a machine with OpenSSL 3.5 or later.

## Quiet failures

- The 1.4 ClientHello is about 1.5 KB, so it spans two TCP segments. Some middleboxes reset it, and `fetch` fails with `ECONNRESET`. An open issue reports this against one Azure OpenAI region on Windows. The workaround `tls: { ecdhCurve: "X25519:P-256:P-384" }` is classical. Scope it to the one failing host, never globally.
- `tls.DEFAULT_ECDH_CURVE` does not change `fetch`. Only a per-request `tls.ecdhCurve` does `[inferred]`.
- A global `bun` on a laptop says nothing about the version pinned in CI or the image.
- Bun is often installed under `~/.bun/bin` and missing from a non-interactive `PATH`. Check there before you record `unknown`.
- A TLS-terminating proxy changes what `kex=` describes.

## Sources

- https://github.com/oven-sh/bun/releases/tag/bun-v1.4.1
- https://github.com/oven-sh/bun/blob/bun-v1.4.1/scripts/build/deps/boringssl.ts
- https://github.com/oven-sh/bun/pull/40862
- https://github.com/google/boringssl/commit/e748facba
- https://github.com/oven-sh/bun/blob/main/test/js/node/tls/node-tls-connect.test.ts
- https://github.com/oven-sh/bun/issues/49346
- https://bun.com/1.4
- https://hub.docker.com/r/oven/bun/tags
