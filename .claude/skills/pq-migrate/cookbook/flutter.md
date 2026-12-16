# Flutter and Dart

As of: 2026-12-08
Bucket: key-exchange

Flutter `dart:io` uses its own BoringSSL on both iOS and Android, so the phone's TLS stack does not decide it. Dart 3.13.7 and Flutter 3.47.8 and later offer `X25519MLKEM768`. Dart 3.13.6, Flutter 3.47.7 and earlier are classical.

## Detect

- `pubspec.yaml`, `.fvmrc`, `flutter-version:` in CI, `flutter --version`, `dart --version`.
- Pure Dart services: `FROM dart:` images.

## Check

```bash
flutter --version 2>/dev/null | head -2                       # Flutter 3.47.8+ or Dart 3.13.7+ = pq for dart:io
dart --version 2>&1                                           # pure Dart: 3.13.7+ = pq
grep -rnE 'flutter-version|"flutter": *"' .github .fvmrc 2>/dev/null
adb logcat -d | grep -m3 'kex='                               # Android target, after a debug build logs the trace line
```

- `pq`: each HTTP client in the app logs `kex=X25519MLKEM768` on a real device. Expect it from `dart:io` in Dart 3.13.7 or Flutter 3.47.8 and later. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`. Expect it from Dart 3.13.6 or Flutter 3.47.7 and earlier.
- `cupertino_http` and `cronet_http` use the platform stacks. For those, see [swift-apple.md](swift-apple.md) on iOS and [android.md](android.md) on Android.
- Owner is `you` while the Fix below is available. Your API hosts decide too. Check them with [openssl.md](openssl.md#check).

## Fix

1. `local` Flutter: raise to 3.47.8 or later in `.fvmrc`, CI and `environment:` in `pubspec.yaml`.
2. `local` Pure Dart services: Dart 3.13.7 or later, including `FROM dart:` images.

## Verify

In a debug build, request `https://www.cloudflare.com/cdn-cgi/trace` with every client the app uses and log the `kex=` line. Run it on both the iOS and the Android target, on the oldest and newest OS you support.

## Quiet failures

- The hybrid ClientHello is larger. Some old servers and some network paths drop it, and Dart apps saw 15 second handshake failures `[reported]`. Dart's `SecurityContext` has no setting to choose groups.
- Third-party SDKs for ads, analytics and payments bring their own HTTP clients. Test their hosts too.

## Sources

- https://boringssl.googlesource.com/boringssl/+/e748facbaa5ef6e53aa51c68328e2b2245325e72
- https://github.com/dart-lang/sdk/blob/3.13.7/DEPS
- https://github.com/dart-lang/sdk/issues/63670
- https://storage.googleapis.com/flutter_infra_release/releases/releases_macos.json
