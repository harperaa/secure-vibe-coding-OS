# Android

As of: 2026-12-08
Bucket: key-exchange

The phone decides by default, and Android documents no post-quantum default. The Conscrypt module that Google Play system updates ship holds code to offer `X25519MLKEM768`, but a staged rollout flag gates it. `[reported]` Apps on Android 17 still got `X25519` from OkHttp in December 2026. Until the on-device test runs, the platform stack is `unknown`. The one thing the app controls is its TLS stack: bundled Conscrypt 2.7.0 or later placed first, or Cronet. Flutter is in [flutter.md](flutter.md) and React Native in [react-native.md](react-native.md).

## Detect

- `build.gradle` or `build.gradle.kts` with `com.android.application`, `minSdk`, `targetSdk`, `gradle/libs.versions.toml`, `AndroidManifest.xml`, `res/xml/network_security_config.xml`.
- Dependencies: `com.squareup.okhttp3:okhttp`, `org.conscrypt:conscrypt-android`, `play-services-cronet`, `cronet-embedded`, `io.grpc:grpc-okhttp`.

## Check

```bash
grep -rnE '(minSdk|targetSdk)(Version)? *=? *[0-9]+' --include='*.gradle' --include='*.gradle.kts' .   # neither switches PQ on
grep -rnoE '(conscrypt-android|okhttp3:okhttp|play-services-cronet|cronet-embedded|grpc-okhttp)(:[0-9][0-9.]*)?' --include='*.gradle*' --include='*.toml' .
grep -rnE 'ProviderInstaller\.install|insertProviderAt|setNamedGroups' --include='*.kt' --include='*.java' .
adb shell getprop ro.build.version.release                    # Android version on the test device
adb shell pm list packages --apex-only --show-versioncode | grep -i conscrypt   # Play-updated module version
adb logcat -d | grep -m3 'kex='                               # after a debug build logs the trace line
```

- `pq`: each HTTP client in the app logs `kex=X25519MLKEM768` on a real device. Expect it from bundled Conscrypt 2.7.0 or later placed first. Cronet and WebView use Chromium's network stack, which puts the hybrid first `[inferred]`. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`. Expect it from OkHttp or `HttpURLConnection` on the platform provider while the flag is off, from the Play Services provider that `ProviderInstaller` installs `[reported]`, and from a named-groups list without the hybrid.
- `minSdk` and `targetSdk` do not decide it. The platform change (ID 556729260) applies to every `targetSdk`, behind the module flag. `minSdk` only sets the oldest phone you must test.
- Network security config has no key-exchange setting. Its `pin-set` matters later, when server keys change.
- React Native and Expo `fetch` run on OkHttp on Android, so this page covers them there. See [react-native.md](react-native.md). Flutter `dart:io` uses its own BoringSSL and skips the platform stack. See [flutter.md](flutter.md).
- Owner is `you` while the Fix below is available. Your API hosts decide too. Check them with [openssl.md](openssl.md#check).

## Fix

1. `local` OkHttp: add `org.conscrypt:conscrypt-android` 2.7.0 or later, and call `Security.insertProviderAt(Conscrypt.newProvider(), 1)` in `Application.onCreate()` before the first request. The same line covers React Native on Android. See [react-native.md](react-native.md). It adds a few MB per ABI `[reported]`. Rollback: remove the line and the dependency.
2. `local` If the app calls `ProviderInstaller`, insert Conscrypt again at position 1 in `onProviderInstalled()`, or drop the call.
3. `local` Or move traffic to Cronet (`play-services-cronet` or `cronet-embedded`).
4. `local` Remove `setNamedGroups` lists that leave out `X25519MLKEM768`. A named-groups API for OkHttp `ConnectionSpec` was not in a release on 8 December 2026.
5. `key` Self-managed APK signing keys: Android 17 adds a hybrid ML-DSA APK signature scheme that needs a new classical key too. Play App Signing users wait for Google Play. See [release-signing.md](release-signing.md).

## Verify

In a debug build, request `https://www.cloudflare.com/cdn-cgi/trace` with every client the app uses and log the `kex=` line. Run it on the oldest and newest Android you support, and again a minute after launch, after `ProviderInstaller` has finished.

## Quiet failures

- `ProviderInstaller` finishes in the background and moves the Play Services provider first. Early requests pass and later ones fall back to `X25519` `[reported]`.
- A Play system update can flip the platform flag, so a device result holds only for that module version `[inferred]`.
- The hybrid ClientHello is larger. Some old servers and some network paths drop it `[reported]`.
- Third-party SDKs for ads, analytics and payments bring their own HTTP clients. Test their hosts too.

## Sources

- https://github.com/google/conscrypt/releases/tag/2.7.0
- https://github.com/google/conscrypt/blob/master/platform/src/main/java/org/conscrypt/Platform.java
- https://source.android.com/docs/core/ota/modular-system
- https://developer.android.com/privacy-and-security/security-config
- https://developer.android.com/about/versions/17/features
- https://developer.android.com/reference/javax/net/ssl/SSLParameters
- https://github.com/square/okhttp/issues/9497
- https://chromium.googlesource.com/chromium/src/+/refs/heads/main/net/ssl/ssl_config_service.cc
- https://github.com/immich-app/immich/issues/33889
- https://github.com/nextcloud/android/issues/18211
