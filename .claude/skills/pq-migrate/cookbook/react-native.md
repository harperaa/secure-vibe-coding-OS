# React Native and Expo

As of: 2026-12-08
Bucket: key-exchange

React Native and Expo `fetch` run on OkHttp on Android and URLSession on iOS. So each platform's stack decides: [android.md](android.md) for Android and [swift-apple.md](swift-apple.md) for iOS. On Android the fix is the same bundled Conscrypt line as any OkHttp app.

## Detect

- `react-native` or `expo` in `package.json`, `app.json`, `app.config.*`.

## Check

```bash
grep -nE '"(react-native|expo)":' package.json 2>/dev/null
grep -rnoE 'conscrypt-android(:[0-9][0-9.]*)?' --include='*.gradle*' --include='*.toml' android 2>/dev/null
grep -rnE 'ProviderInstaller\.install|insertProviderAt' --include='*.kt' --include='*.java' android 2>/dev/null
adb logcat -d | grep -m3 'kex='                               # after a debug build logs the trace line
```

- `pq`: `fetch` logs `kex=X25519MLKEM768` on a real device. On Android, expect it with bundled Conscrypt 2.7.0 or later placed first. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`. On Android, expect it from OkHttp on the platform provider while the Conscrypt flag is off. See [android.md](android.md#check).
- iOS: URLSession follows the device OS. See [swift-apple.md](swift-apple.md).
- Owner is `you` while the Fix below is available. Your API hosts decide too. Check them with [openssl.md](openssl.md#check).

## Fix

1. `local` Android: add `org.conscrypt:conscrypt-android` 2.7.0 or later, and call `Security.insertProviderAt(Conscrypt.newProvider(), 1)` in `Application.onCreate()` before the first request. React Native builds its OkHttp client on the default provider, so the same line covers it `[inferred]`. It adds a few MB per ABI `[reported]`. Rollback: remove the line and the dependency.
2. `local` Android: if the app calls `ProviderInstaller`, insert Conscrypt again at position 1 in `onProviderInstalled()`, or drop the call.
3. `local` iOS: follow [swift-apple.md](swift-apple.md#fix).

## Verify

In a debug build, request `https://www.cloudflare.com/cdn-cgi/trace` with `fetch` and with every other client the app uses, and log the `kex=` line. Run it on both platforms, on the oldest and newest OS you support. On Android, run it again a minute after launch, after `ProviderInstaller` has finished.

## Quiet failures

- `ProviderInstaller` finishes in the background and moves the Play Services provider first. Early requests pass and later ones fall back to `X25519` `[reported]`.
- Third-party SDKs for ads, analytics and payments bring their own HTTP clients. Test their hosts too.

## Sources

- https://github.com/facebook/react-native/tree/main/packages/react-native/ReactAndroid/src/main/java/com/facebook/react/modules/network
- https://github.com/expo/expo/tree/main/packages/expo/ios/Expo/Fetch
- https://github.com/google/conscrypt/releases/tag/2.7.0
