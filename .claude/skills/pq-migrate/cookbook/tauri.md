# Tauri

As of: 2026-12-08
Bucket: key-exchange

A Tauri app has two TLS stacks: the OS webview and its Rust HTTP client. The webview follows the OS or browser it comes from. The Rust client is classical by default because `reqwest` 0.12 and the updater pick the `ring` provider.

## Detect

- `src-tauri/`, `tauri.conf.json`, `Tauri.toml`, `tauri-plugin-http`, `tauri-plugin-updater`, `webviewInstallMode`.

## Check

```bash
cargo tree --manifest-path src-tauri/Cargo.toml -i ring 2>/dev/null | head -5      # present = classical provider
cargo tree --manifest-path src-tauri/Cargo.toml -i reqwest 2>/dev/null | head -3   # 0.12 with rustls-tls = ring
grep -nE 'fixedRuntime' src-tauri/tauri.conf.json
```

- Webview: in the app's DevTools console run `(await (await fetch('https://www.cloudflare.com/cdn-cgi/trace')).text()).match(/kex=.*/)[0]`.
- `pq`: `kex=X25519MLKEM768` from each stack the app uses. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`. Also `ring` in the Tauri tree.
- Webviews: WebView2 on Windows follows Edge (131+ is hybrid). WKWebView follows the OS (macOS and iOS 26 are hybrid). Android WebView follows Chrome. See [browsers.md](browsers.md). WebKitGTK on Linux depends on the distro's GnuTLS build, and its default could not be confirmed. Run the console check.
- An installed app you do not build is owner `vendor`.

## Fix

1. `local` Add `rustls` 0.23.48 or later with the `aws_lc_rs` feature, and call `rustls::crypto::aws_lc_rs::default_provider().install_default()` first in `main`. `reqwest` 0.12 and the updater use an installed default and fall back to `ring` only when none exists. Show the diff. More on rustls in [rust.md](rust.md).
2. `local` Windows: replace `"type": "fixedRuntime"` with an evergreen install mode, or ship a fixed WebView2 of 131 or later.
3. `remote` Publish the app update to your release channel. Rollback: point the update feed back at the previous release. Signing is in [release-signing.md](release-signing.md).

## Verify

Rerun the console check on the packaged build, not the dev build. Rerun the `cargo tree` checks.

## Quiet failures

- A Cloudflare `kex=` pass can come from a retry the server asked for. A rustls build below 0.23.48 without `prefer-post-quantum` still passes there. Check the versions too.
- The Tauri updater installs `ring` as the process-wide default when nothing else did first. Every later `reqwest` client in the app inherits it.

## Sources

- https://v2.tauri.app/reference/webview-versions/
- https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/updater/src/updater.rs
- https://github.com/tauri-apps/plugins-workspace/blob/v2/plugins/http/Cargo.toml
- https://github.com/seanmonstar/reqwest/blob/v0.12.24/src/async_impl/client.rs
