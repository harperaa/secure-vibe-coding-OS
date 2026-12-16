# OS defaults: macOS system tools, RHEL crypto-policies, Windows Schannel, browsers

As of: 2026-12-08
Bucket: key-exchange

The operating system decides the key exchange for every tool that uses its TLS stack. Three defaults are classical even when fully patched: macOS bundled LibreSSL tools, RHEL 9 family and Amazon Linux 2023 crypto-policies, and Windows Schannel.

## Detect

- macOS: `uname -s` is `Darwin`. `/usr/bin/curl --version`, `/usr/bin/python3`, `/usr/bin/ruby`.
- RHEL family: `/etc/crypto-policies/`, or `FROM` lines naming `ubi9`, `almalinux:9`, `rockylinux:9`, `amazonlinux:2023`.
- Windows: Windows hosts, `web.config`, `*.csproj`, `global.json`, `SslStream`.
- Firefox enterprise policy: `PostQuantumKeyAgreementEnabled`.

## Check

macOS:

```bash
/usr/bin/curl -s https://www.cloudflare.com/cdn-cgi/trace | grep kex=                 # X25519 = classical
/usr/bin/python3 -c 'import ssl; print(ssl.OPENSSL_VERSION)'                          # LibreSSL = classical
/usr/bin/ruby -ropenssl -e 'puts OpenSSL::OPENSSL_LIBRARY_VERSION'                    # LibreSSL = classical
nscurl --tls-diagnostics https://<host> | grep -i 'key exchange group'               # URLSession apps
defaults read /Library/Preferences/org.mozilla.firefox PostQuantumKeyAgreementEnabled 2>/dev/null   # 0 = classical [inferred path]
```

RHEL 9, Alma, Rocky, UBI9, Amazon Linux 2023:

```bash
update-crypto-policies --show
grep -ci mlkem /etc/crypto-policies/state/CURRENT.pol                                  # 0 = classical
```

Windows (PowerShell):

```powershell
Get-TlsEccCurve                                                                         # X25519_MLKEM768 first = pq
```

- macOS: URLSession and Network.framework apps are hybrid by default since macOS and iOS 26. Bundled `curl`, libcurl, Apple Git and `ruby` link LibreSSL 3.3.6, and `python3` links LibreSSL 2.8.3. All are classical. The built-in `httpd` links LibreSSL too.
- RHEL: hybrid is the default from RHEL 10.1 and opt-in from 9.7. Amazon Linux 2023 is opt-in.
- Windows: Schannel hybrid went GA on 14 July 2026 and is off by default. It needs KB5089573 (Windows 11 24H2 and 25H2), KB5095091 (26H1) or KB5099536 (Server 2025). This covers IIS, Kestrel, .NET on Windows and `curl.exe`.
- .NET on Linux follows the system OpenSSL. .NET 10 on macOS has no TLS 1.3 unless `System.Net.Security.UseNetworkFramework` is set.
- Firefox 127 and later: the policy `PostQuantumKeyAgreementEnabled=false` turns the hybrid off. Chrome, Edge and Safari defaults are in [browsers.md](browsers.md).

## Fix

1. `local` macOS: Homebrew `curl`, `git`, `python` and `ruby` first on `PATH`. Print the `PATH` line for the user to add. Do not edit shell profile files. See [curl-git-https.md](curl-git-https.md) and [python.md](python.md).
2. `local` macOS apps: replace Secure Transport (`SSLCreateContext`) and vendored TLS with URLSession or Network.framework.
3. `os` RHEL 9.7 and later, Alma, Rocky, Amazon Linux 2023. The engineer runs this:
   ```bash
   sudo update-crypto-policies --set DEFAULT:PQ
   ```
   Then restart every TLS service. Rollback: `sudo update-crypto-policies --set DEFAULT`.
4. `local` Container images on UBI9 and similar: add the same command to the Dockerfile, or move to a RHEL 10.1 based image. Show the diff.
5. `os` Windows, after the engineer installs the KB above. The engineer runs this in an elevated PowerShell:
   ```powershell
   Enable-TlsEccCurve -Name "X25519_MLKEM768" -Position 0
   ```
   Group Policy curve order overrides this setting. Rollback: `Disable-TlsEccCurve -Name "X25519_MLKEM768"`.
6. `local` .NET: remove `SslProtocols.Tls12` pins so TLS 1.3 can negotiate.
7. `remote` Firefox: remove the `PostQuantumKeyAgreementEnabled=false` policy.
8. `os` A system that is too old for any of the above (Ubuntu 24.04, Debian 12, macOS before 26): the fix is an OS release upgrade the engineer plans and runs, for example `sudo do-release-upgrade`. There is no in-place rollback, so take a snapshot or backup first. Never shadow the system TLS library with a source build. See [openssl.md](openssl.md#fix).

## Verify

Rerun the `kex=` check with the tool now first on `PATH`, `update-crypto-policies --show` after the change, or `Get-TlsEccCurve` on Windows. Then run the endpoint check in [openssl.md](openssl.md#check) against a service on that host.

## Quiet failures

- Scripts that call `/usr/bin/curl` or `/usr/bin/python3` by full path ignore `PATH`.
- A crypto-policy change applies only after each service restarts.
- Windows Group Policy that sets a curve order silently replaces `Enable-TlsEccCurve`.

## Sources

- https://support.apple.com/en-us/122756
- https://access.redhat.com/security/pqc/rhel
- https://docs.aws.amazon.com/linux/al2023/ug/crypto-policies-pq.html
- https://techcommunity.microsoft.com/blog/post-quantum-crypto-tech-blog/windows-tls-1-3-and-post-quantum-crypto-faq/4556389
- https://techcommunity.microsoft.com/blog/post-quantum-crypto-tech-blog/asp-net-kestrel-and-schannel-ga-with-tls-1-3-post-quantum-cryptography/4536649
- https://learn.microsoft.com/en-us/dotnet/core/whats-new/dotnet-10/libraries
- https://firefox-admin-docs.mozilla.org/reference/policies/postquantumkeyagreementenabled/
