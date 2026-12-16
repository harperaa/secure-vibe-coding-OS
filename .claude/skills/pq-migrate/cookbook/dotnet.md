# .NET: C#, F#, PowerShell 7

As of: 2026-12-08
Bucket: key-exchange

.NET has no TLS code of its own. `SslStream`, `HttpClient`, Kestrel and PowerShell 7 hand the handshake to the OS: OpenSSL on Linux, Schannel on Windows, Apple's stack on macOS. So the host or the base image decides, not the `TargetFramework`.

## Detect

- `dotnet --list-runtimes`, `pwsh --version`, `*.csproj`, `*.fsproj`, `global.json`, `Directory.Build.props`.
- `<TargetFramework>` values. .NET 8 and 9 reached end of support on 10 November 2026.
- `FROM mcr.microsoft.com/dotnet/<sdk|aspnet|runtime|runtime-deps>:<tag>`. The tag picks the distro and its OpenSSL.
- `SslProtocols.Tls12`, `SecurityProtocolType.Tls12`, `UseNetworkFramework`, `OPENSSL_CONF`, `nuget sign`, `MLKem`, `MLDsa`.

## Check

```bash
dotnet --list-runtimes                                                       # 8.x or 9.x = out of support
grep -rnE '<TargetFrameworks?>' --include='*.*proj' --include='Directory.Build.props' .
grep -rnE 'FROM .*mcr\.microsoft\.com/dotnet/' --include='Dockerfile*' .     # map the tag with the table below
grep -rnE 'SslProtocols\.Tls12|SecurityProtocolType\.Tls12|UseNetworkFramework|OPENSSL_CONF' --include='*.cs' --include='*.fs' --include='*.ps1' --include='*.*proj' .
openssl version                                                              # Linux host: 3.5+ = capable
pwsh -NoProfile -c '(Invoke-WebRequest https://www.cloudflare.com/cdn-cgi/trace).Content' | grep kex=
```

- `pq`: the `pwsh` line prints `kex=X25519MLKEM768`, or a Kestrel service passes the endpoint check in [openssl.md](openssl.md#check). Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`, Linux OpenSSL below 3.5, Windows without Schannel hybrid, macOS without the Network.framework switch, or a `Tls12` pin.
- On Linux .NET sets no group list and reads OpenSSL's `system_default` config. It inherits OpenSSL's default, which is hybrid from 3.5 `[inferred]`.

| Image tag | OS, OpenSSL | Status |
| --- | --- | --- |
| `10.0`, `10.0-noble*` | Ubuntu 24.04, 3.0.13 | `classical` |
| `11.0`, `latest`, `*-resolute*` | Ubuntu 26.04, 3.5.5 | capable |
| `*-alpine` | Alpine 3.24, 3.5 | capable |
| `*-azurelinux3.0*` | Azure Linux 3.0, 3.3.7 | `classical` |
| `*-azurelinux4.0*` | Azure Linux 4.0, 3.5.4 | capable, run the check |
| `8.0`, `9.0` | out of support | move off |
| `*-nanoserver-*`, `*-windowsservercore-*` | Schannel | see [os-defaults.md](os-defaults.md) |

## Fix

1. `local` Move the `FROM` line to an `11.0`, `10.0-resolute`, `-alpine` or `-azurelinux4.0` tag, then rebuild. Show the diff.
2. `local` Raise `<TargetFramework>` to `net10.0` (LTS) or `net11.0`. This keeps the runtime patched. It does not change the key exchange by itself.
3. `remote` Linux hosts running framework-dependent apps: OpenSSL 3.5 or later per [openssl.md](openssl.md#fix), and the RHEL crypto-policy step in [os-defaults.md](os-defaults.md#fix). Restart the app. Rollback: reinstall the previous package and restart.
4. `remote` Windows hosts, IIS, Kestrel and Windows PowerShell 5.1: enable the Schannel hybrid as in [os-defaults.md](os-defaults.md#fix). The rollback is there.
5. `local` macOS clients: call `AppContext.SetSwitch("System.Net.Security.UseNetworkFramework", true)` at startup, or set `DOTNET_SYSTEM_NET_SECURITY_USENETWORKFRAMEWORK=1` for the process. This is client only. The group then follows Network.framework, which is hybrid on macOS 26 `[inferred]`.
6. `local` Remove `Tls12` pins and any `Groups` line in an `OPENSSL_CONF` file the app ships.
7. Primitives: `MLKem` and `MLDsa` are stable classes with some `[Experimental]` methods. `SlhDsa` and `CompositeMLDsa` are `[Experimental]` (`SYSLIB5006`). They work on Linux with OpenSSL 3.5+ and on Windows with PQC in CNG. Windows has no SLH-DSA. macOS, iOS, Android and Browser have none. Check `IsSupported`. .NET 11 adds experimental `CompositeMLKem` and `Hpke`. .NET Framework gets the types from `Microsoft.Bcl.Cryptography`.

## Verify

Run the client check inside the image: `docker run --rm mcr.microsoft.com/dotnet/sdk:<tag> pwsh -NoProfile -c '(Invoke-WebRequest https://www.cloudflare.com/cdn-cgi/trace).Content'`. SDK images ship PowerShell. Use the SDK tag with the same distro as the runtime tag. For Kestrel, run the endpoint check in [openssl.md](openssl.md#check).

## Quiet failures

- Chiseled and distroless images have no shell or `openssl`. The tag is the evidence.
- `SslStream` does not report the negotiated group. Test from outside the app.
- nuget.org on 8 December 2026: downloads from `api.nuget.org` negotiated X25519MLKEM768. `dotnet nuget push` goes to `www.nuget.org`, which refused the hybrid and chose secp384r1. `mcr.microsoft.com` refused it too (secp521r1). Owner `vendor`.
- NuGet signing accepts only RSA certificates of 2048 bits or more. No post-quantum option exists. See [release-signing.md](release-signing.md).
- .NET 11 on macOS with the Network.framework switch can hang on concurrent TLS 1.3 handshakes (dotnet/runtime#138774, open).
- .NET Framework and Windows PowerShell 5.1 use Schannel, so the Windows setting covers them.
- MAUI apps on Android and iOS use the platform TLS stack. Test from the device with the `kex=` URL `[inferred]`.

## Sources

- https://learn.microsoft.com/en-us/dotnet/standard/security/cross-platform-cryptography
- https://learn.microsoft.com/en-us/dotnet/core/whats-new/dotnet-10/libraries
- https://learn.microsoft.com/en-us/dotnet/core/whats-new/dotnet-11/libraries
- https://devblogs.microsoft.com/dotnet/post-quantum-cryptography-in-dotnet/
- https://github.com/dotnet/runtime/blob/main/src/native/libs/System.Security.Cryptography.Native/pal_ssl.c
- https://github.com/dotnet/runtime/issues/138774
- https://github.com/dotnet/dotnet-docker/blob/main/README.runtime.md
- https://packages.ubuntu.com/resolute/openssl
- https://github.com/microsoft/azurelinux/blob/3.0/SPECS/openssl/openssl.spec
- https://learn.microsoft.com/en-us/azure/azure-linux/whats-new-azure-linux-4
- https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/releases-index.json
- https://learn.microsoft.com/en-us/powershell/scripting/install/powershell-support-lifecycle
- https://learn.microsoft.com/en-us/nuget/reference/signed-packages-reference
- https://techcommunity.microsoft.com/blog/post-quantum-crypto-tech-blog/windows-tls-1-3-and-post-quantum-crypto-faq/4556389
