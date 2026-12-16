# Node.js

As of: 2026-12-07
Bucket: key-exchange

Node bundles its own OpenSSL. Post-quantum TLS is on by default from Node 24.5.0, backported to 22.20.0, which bundle OpenSSL 3.5.

## Detect

- `node -v`, a `package.json`, `.nvmrc`, `.node-version`, or a `FROM node:` line.

## Check

```bash
node -v
node -p process.versions.openssl                          # 3.5+ = capable
grep -rnE 'ecdhCurve|groups:' --include='*.js' --include='*.ts' --include='*.mjs' . | grep -v node_modules
grep -rnE 'FROM node:' --include='Dockerfile*' .
node -e "fetch('https://www.cloudflare.com/cdn-cgi/trace').then(r=>r.text()).then(t=>console.log(t.match(/kex=.*/)[0]))"
```

- `pq`: the last command prints `kex=X25519MLKEM768` and the [client check](openssl.md#client-check) shows `X25519MLKEM768` as the first key share.
- `classical`: `kex=X25519`, bundled OpenSSL below 3.5, or `ecdhCurve` / `groups` passed to `tls` or `https`.

## Fix

1. `local` Raise the Node version in `.nvmrc`, `engines`, CI and the Dockerfile to 24.5 or later, or 22.20 or later. Node 18 and 20 images stay classical.
2. `local` Remove `ecdhCurve` and `groups` options. Passing either replaces the default list.
3. Primitives: ML-DSA is available through `node:crypto` from 24.6.0, and through WebCrypto from 24.7.0.

## Verify

Rerun the `kex=` one-liner with the deployed Node version. For a Node server, use the endpoint check in [openssl.md](openssl.md#check).

## Quiet failures

- CLIs packaged with `pkg` bundle their own Node and ignore the system Node. The standalone Bitwarden `bw` 2026.11.1 binaries bundle Node 22.15.1 with OpenSSL 3.0.16, so they are classical. See [bitwarden.md](bitwarden.md).
- Inside Electron, `process.versions.openssl` reads `0.0.0`, because Electron builds Node on BoringSSL. The OpenSSL version rule does not apply there. See [electron.md](electron.md).
- Bun and Deno do not use Node's OpenSSL. Bun is post-quantum by default from 1.4.1, and 1.4.0 and earlier are classical. See [bun.md](bun.md). Deno uses rustls. A `kex=` pass from Cloudflare on Deno 2.5 to 2.9.8 proves support, not preference. See [deno.md](deno.md).
- Native modules that bundle their own TLS, such as `@grpc/grpc-js` alternatives built on gRPC core. They ignore Node's OpenSSL.
- A corporate proxy that terminates TLS. The `kex=` value then describes the proxy, not your client.

## Sources

- https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/
- https://nodejs.org/en/blog/release/v24.6.0
