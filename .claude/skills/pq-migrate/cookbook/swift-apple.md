# Swift and Apple platforms

As of: 2026-12-08
Bucket: key-exchange

URLSession and Network.framework offer hybrid `X25519MLKEM768` by default on iOS, iPadOS, macOS, tvOS, watchOS and visionOS 26 and later. The OS on the user's device decides each connection, not the SDK you build with, so the deployment target decides how many of your users can be classical. Server-side Swift on Linux depends on swift-nio-ssl 2.37.1 or later, or on the host libcurl for Foundation's `URLSession`.

## Detect

- `swift --version`, `xcodebuild -version`, `Package.swift`, `Package.resolved`, `*.xcodeproj`, `Podfile`, `Podfile.lock`.
- Deployment targets: `IPHONEOS_DEPLOYMENT_TARGET` and `MACOSX_DEPLOYMENT_TARGET` in `project.pbxproj`, `platforms:` in `Package.swift`, `platform :ios` in `Podfile`.
- Code: `NIOSSL`, `AsyncHTTPClient`, `FoundationNetworking`, `import CryptoKit`, `SSLCreateContext` (Secure Transport), `NSAppTransportSecurity` in `Info.plist`.
- Vendored TLS: `OpenSSL-Universal` or `BoringSSL-GRPC` in `Podfile.lock`.

## Check

```bash
xcodebuild -version | head -1                                                    # Xcode and SDK you build with
grep -rhoE '(IPHONEOS|MACOSX|TVOS|WATCHOS|XROS)_DEPLOYMENT_TARGET = [0-9.]+' --include=project.pbxproj . | sort | uniq -c   # below 26 = some users classical
grep -nE '\.(iOS|macOS|tvOS|watchOS|visionOS)\(' Package.swift 2>/dev/null           # SwiftPM platforms
grep -nE '^ *platform :' Podfile 2>/dev/null
find . -name Package.resolved -not -path '*/.build/*' -exec grep -A6 '"swift-nio-ssl"' {} + | grep '"version"'   # 2.37.1+ = pq
grep -rnE 'SSLCreateContext|\.curves *=|NIOTLSCurve' --include='*.swift' --include='*.m' --include='*.mm' .
grep -nE 'OpenSSL-Universal|BoringSSL-GRPC' Podfile.lock 2>/dev/null
nscurl --tls-diagnostics https://<host> 2>/dev/null | grep -i 'key exchange group'   # macOS 26+, your API host
printf '%s\n' 'import Foundation' 'let (d, _) = try await URLSession.shared.data(from: URL(string: "https://www.cloudflare.com/cdn-cgi/trace")!)' 'print(String(decoding: d, as: UTF8.self).split(separator: "\n").first { $0.hasPrefix("kex=") } ?? "")' | swift -   # this Mac's URLSession
```

- `pq`: the Swift one-liner prints `kex=X25519MLKEM768`, every deployment target is 26 or later, and swift-nio-ssl is 2.37.1 or later with no `curves` override. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: deployment targets below 26, Secure Transport, vendored OpenSSL, swift-nio-ssl below 2.37.1, or a `curves` list without `.x25519_MLKEM768`.
- AsyncHTTPClient runs on Network.framework on Apple platforms by default, so the OS decides there. On Linux it uses swift-nio-ssl.
- Swift on Linux: `URLSession` from `FoundationNetworking` runs on libcurl and the host TLS library. Classify it with [curl-git-https.md](curl-git-https.md) and [openssl.md](openssl.md).
- App Transport Security has no key for key-exchange groups. Hybrid needs TLS 1.3, so a server stuck on TLS 1.2 stays classical whatever ATS says `[inferred]`.
- The host side of every connection decides too. Check your API hosts with [openssl.md](openssl.md#check).

## Fix

1. `local` Server-side Swift: raise swift-nio-ssl to 2.37.1 or later in `Package.swift` (`from: "2.37.1"`), then `swift package update swift-nio-ssl`. Remove `curves` lists that leave out `.x25519_MLKEM768`. Show the diff.
2. `local` Replace Secure Transport and vendored OpenSSL with URLSession or Network.framework. Apple says Secure Transport will not get post-quantum TLS.
3. `local` Swift on Linux with `URLSession`: move the base image to one with OpenSSL 3.5 or later, see [openssl.md](openssl.md#fix), or move the calls to AsyncHTTPClient.
4. `local` Deployment target: only raising it to 26 guarantees the hybrid for every user of the system stack. That drops older devices, so it is the user's product decision. Otherwise record the older OS share as `classical` with the deployment target as evidence.
5. `local` App-layer encryption: move HPKE to `HPKE.Ciphersuite.XWingMLKEM768X25519_SHA256_AES_GCM_256` and add `MLDSA65` signatures. Both need OS 26, so guard with `if #available(iOS 26, macOS 26, *)`.
6. `key` New `XWingMLKEM768X25519` or `MLDSA65` keys, including `SecureEnclave` ones, must be generated and their public keys distributed. Print the steps. The user runs them.

## Verify

Rerun the Swift one-liner on macOS 26 or later. For iOS, run the same request from a debug build on a device with the oldest and newest OS you support and log the `kex=` line. For Linux services, run it inside the deployed container.

## Quiet failures

- Some legacy servers cannot read the larger ClientHello and fail with OS 26 devices.
- `nscurl` and the one-liner test this Mac's OS. They say nothing about your users' phones.
- AsyncHTTPClient given a `MultiThreadedEventLoopGroup` on Apple platforms uses swift-nio-ssl, not Network.framework `[inferred]`.
- The Static Linux SDK bundles its own libcurl and BoringSSL. Its build script pins a January 2025 BoringSSL, from before the July 2026 default change, so treat `URLSession` there as classical until the `kex=` test passes `[inferred]`.
- gRPC-Core pods bundle BoringSSL. See [grpc.md](grpc.md). Flutter's `dart:io` ignores URLSession. See [flutter.md](flutter.md).

## Sources

- https://support.apple.com/en-us/122756
- https://support.apple.com/guide/security/quantum-secure-cryptography-apple-devices-secc7c82e533/web
- https://developer.apple.com/videos/play/wwdc2025/314/
- https://developer.apple.com/documentation/cryptokit/mlkem768
- https://developer.apple.com/documentation/cryptokit/xwingmlkem768x25519
- https://developer.apple.com/documentation/cryptokit/secureenclave/mldsa65
- https://github.com/apple/swift-nio-ssl/releases/tag/2.37.1
- https://github.com/apple/swift-nio-ssl/pull/582
- https://github.com/swift-server/async-http-client/blob/main/Sources/AsyncHTTPClient/HTTPClient.swift
- https://github.com/swiftlang/swift-corelibs-foundation
- https://github.com/swiftlang/swift-docker/blob/main/swift-ci/sdks/static-linux/scripts/fetch-source.sh
