# Electron

As of: 2026-12-08
Bucket: key-exchange

An Electron app has two TLS stacks. Chromium's network stack (renderer `fetch`, `net.fetch`, `net.request`) is hybrid by default from Electron 34 (Chromium 132) `[inferred]`. Electron's Node (`https`, Node `fetch`, `axios` in the main process) is built on BoringSSL and follows its defaults, which added the hybrid in the BoringSSL that Chromium 152 ships, so Node-stack traffic is classical below Electron 44 `[inferred]`.

## Detect

- `"electron"` in `package.json`, `electron-builder.yml`, `forge.config.js`.
- Installed apps on macOS: `/Applications/*.app/Contents/Frameworks/Electron Framework.framework`.

## Check

```bash
node -p "require('electron/package.json').version"                    # 44+ = Node stack capable
ELECTRON_RUN_AS_NODE=1 ./node_modules/.bin/electron -e "fetch('https://www.cloudflare.com/cdn-cgi/trace').then(r=>r.text()).then(t=>console.log(t.match(/kex=.*/)[0]))"   # Node stack
grep -rnE "setSSLConfig|ecdhCurve" --include='*.js' --include='*.ts' . | grep -v node_modules
defaults read "/Applications/<App>.app/Contents/Frameworks/Electron Framework.framework/Resources/Info.plist" CFBundleVersion   # installed app
```

- Chromium stack: in the app's DevTools console run `(await (await fetch('https://www.cloudflare.com/cdn-cgi/trace')).text()).match(/kex=.*/)[0]`.
- `pq`: `kex=X25519MLKEM768` from each stack the app uses. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`. Observed on the Node stack of Electron 43.8.13 on 8 December 2026. Also `setSSLConfig({ maxVersion: 'tls1.2' })`.
- An installed app you do not build is owner `vendor`.

## Fix

1. `local` Raise `electron` to 44 or later (45 is current). Show the diff, rebuild, and rerun the Node-stack check.
2. `local` Below 44: send main-process HTTP through `net.fetch` instead of Node `https` `[inferred]`. Remove `ecdhCurve` options and `maxVersion: 'tls1.2'`.
3. `remote` Publish the app update to your release channel. Rollback: point the update feed back at the previous release. Signing is in [release-signing.md](release-signing.md).

## Verify

Rerun the DevTools console check and the Node-stack one-liner on the packaged build, not the dev build.

## Quiet failures

- Electron's `process.versions.openssl` reads `0.0.0`, so the [nodejs.md](nodejs.md) OpenSSL check says nothing here.

## Sources

- https://releases.electronjs.org/releases.json
- https://www.electronjs.org/docs/latest/api/environment-variables
- https://www.electronjs.org/docs/latest/api/session
- https://chromium.googlesource.com/chromium/src/+/refs/tags/152.0.7977.54/DEPS
- https://chromium.googlesource.com/chromium/src/+/refs/tags/150.0.7871.46/services/network/public/mojom/ssl_config.mojom
- https://github.com/google/boringssl/commit/e748facba
