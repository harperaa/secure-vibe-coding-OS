# OpenSSL, base images, endpoint checks

As of: 2026-12-13
Bucket: key-exchange

OpenSSL 3.5 and later turn on hybrid post-quantum key exchange by default and prefer `X25519MLKEM768`. Much post-quantum TLS arrives by upgrading this library, but not all: servers that set their own group list stay classical until that setting changes. This cookbook also holds the endpoint check every TLS cookbook uses.

## Detect

- Every `openssl` on `PATH`. The first one is what scripts get.
- Dockerfiles and compose files: the base image decides the OpenSSL inside the container.
- The library a running service links: `otool -L <binary> | grep -i ssl` on macOS, `ldd <binary> | grep -i ssl` on Linux.

## Check

```bash
openssl version                                             # 3.5+ = capable. LibreSSL 3.x = cannot run the checks below
openssl list -kem-algorithms | grep -iE 'ML-KEM|X25519MLKEM768'
docker exec <running-container> sh -c 'openssl version 2>/dev/null; node -p process.versions.openssl 2>/dev/null; python3 -I -c "import ssl;print(ssl.OPENSSL_VERSION)" 2>/dev/null'
```

Use an existing in-scope container. If only an image is available, mark the runtime check unknown and identify the image that needs verification.

### Endpoint check

Used for any HTTPS or TLS service. Run the control and both probes against each host, and report each host on its own line. One product often has hybrid and classical hosts side by side.

```bash
# Control. Can this machine complete any handshake with the host, and on which TLS version? No group list, no -tls1_3.
openssl s_client -connect <host>:443 -servername <host> </dev/null 2>&1 | grep -E '^New, |Negotiated TLS1.3 group|Peer Temp Key'
# 1. Does the server support the hybrid? Offer only the hybrid.
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert|error|failed|reset'
# 2. What does a normal client get? Offer the hybrid first and X25519 second, as default clients do.
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E "Negotiated TLS1.3 group|Peer Temp Key"
```

- Control: run it first. It passes when it prints `New, TLSv1.3, ...` or `New, TLSv1.2, ...`. It fails when it prints nothing (DNS failure, timeout, blocked port) or `New, (NONE), Cipher is (NONE)` (the host refused every handshake). A failed control makes the host `unknown`, whatever probes 1 and 2 print.
- `pq`: both probes print `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: the mixed offer negotiates a classical group. Attribute this to the vendor only after the hybrid-only probe confirms an explicit rejection and client configuration has been ruled out.
- `classical`, TLS 1.2 only: the control prints `New, TLSv1.2, ...` and both probes are refused. Hybrid groups do not exist in TLS 1.2, so the server cannot negotiate one.
- An explicit rejection on probe 1 prints `alert handshake failure` with `Negotiated TLS1.3 group: <NULL>` on OpenSSL 3.5 or `Negotiated TLS1.3 group NID: 0` on OpenSSL 4.x.
- Keep `-tls1_3` on probes 1 and 2. Without it some servers fall back to TLS 1.2 on probe 1, which prints no group line and looks like a normal connection.
- `unknown`: a reset, missing group, timeout or other inconclusive result. Also use this status when the local `openssl` is below 3.5 or is LibreSSL 3.x. On macOS `/usr/bin/openssl` is LibreSSL. Use the Homebrew one (`$(brew --prefix)/bin/openssl`) or report `unknown`.

### Client check

For a runtime, library or app making outbound calls. The question is whether the client sends a hybrid key share in its first message, not whether it can complete a hybrid handshake.

```bash
# OPTIONAL, THIRD PARTY: tls.peet.ws is not a vendor you use; it sees your IP and ClientHello. Ask the user before running this. Node shown; use the runtime under test.
node -e "fetch('https://tls.peet.ws/api/tls').then(r=>r.json()).then(j=>console.log(j.tls.extensions.find(e=>e.name.startsWith('key_share')).shared_keys.map(k=>Object.keys(k)[0].split(' ')[0]).join(' ')))"
```

- `pq`: the key share list starts with `X25519MLKEM768`.
- `classical`: the list has only classical groups such as `X25519` or `P-256`.
- The Cloudflare test (`https://www.cloudflare.com/cdn-cgi/trace`, read the `kex=` line) is weaker. Cloudflare asks a client to retry with the hybrid, so a client that supports it but lists it last still shows `kex=X25519MLKEM768` there, and gets classical from most other servers. Deno 2.5 to 2.9.8, rustls 0.23.28 to 0.23.47 without `prefer-post-quantum`, and OTP 28.3 do this. Use `kex=` as a first look only. A finding moves to 🟢 on the client check.

Variants of the same check:

```bash
openssl s_client -starttls postgres -connect <host>:5432 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert|error|failed|reset'   # also: mysql, smtp, imap
openssl s_client -quic -alpn h3 -connect <host>:443 -groups X25519MLKEM768 -brief </dev/null 2>&1 | head -1          # HTTP/3 is a separate handshake over UDP
openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups SecP256r1MLKEM768:SecP384r1MLKEM1024 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'   # the other two RFC 10024 hybrids. Run it when probe 1 is refused
```

A host that refuses probe 1 can still accept `SecP256r1MLKEM768` or `SecP384r1MLKEM1024`. Browsers and default clients send an `X25519MLKEM768` key share, so that host stays `classical` for them. A client you configure can list the P-256 hybrid first and get a hybrid handshake. Seen on Oracle Cloud Object Storage on 13 December 2026, see [oracle-cloud.md](oracle-cloud.md).

The QUIC variant prints no group line. `CONNECTION ESTABLISHED` means `pq`, because the only group offered was the hybrid. A handshake error alone leaves the result unknown.

## Fix

1. `local` macOS check tooling: `brew install openssl@3` and call it by its own path, `$(brew --prefix)/bin/openssl`. It sits beside the system LibreSSL and replaces nothing.
2. `os` Linux system OpenSSL. The engineer runs this. Upgrade through the distro package manager (`sudo apt install --only-upgrade openssl libssl3t64` on Debian and Ubuntu, `sudo dnf upgrade openssl openssl-libs` on Fedora and RHEL). Rollback: reinstall the previous package version from the package cache. When the release has no 3.5 package (Ubuntu 24.04, Debian 12), the fix is a release upgrade to Debian 13 or Ubuntu 26.04 LTS, planned by the engineer with a snapshot first.
3. `local` Base images: move the `FROM` line to an image built on Debian 13, Ubuntu 26.04 or a current Alpine, then rebuild. Show the diff.
4. `os` Servers. The engineer runs this: upgrade the OpenSSL package with the distro package manager, then restart every service that links it. A running process keeps the old library until it restarts. Rollback: the previous package version, then the same restarts.

Never build OpenSSL from source and wire it into the system loader (`/etc/ld.so.conf.d`, a system-wide `LD_LIBRARY_PATH`, a copy into `/usr/lib`). It passes the endpoint check, but every program on the machine then loads a library the package manager does not update, so security fixes stop reaching them.

## Verify

Run the endpoint check against each service after the restart or redeploy.

## Quiet failures

- Statically linked or vendored TLS ignores the system OpenSSL: Go binaries, Node's bundled OpenSSL, Rust with rustls, gRPC (BoringSSL), appliances.
- Servers with their own group list. PostgreSQL uses `ssl_groups` and stays classical on every version until it is edited. MySQL through 9.7 and nats-server through 2.11 hard-code classical curves `[reported]`. Postfix 3.10 and earlier, OpenSMTPD portable on OpenSSL, and Exim on GnuTLS are classical the same way. See [postfix.md](postfix.md), [opensmtpd.md](opensmtpd.md) and [exim.md](exim.md).
- System crypto policies. On RHEL 9, Alma, Rocky and Amazon Linux 2023, OpenSSL 3.5 stays classical until `sudo update-crypto-policies --set DEFAULT:PQ` (an `os` change the engineer runs, with confirmation and rollback: [os-defaults.md](os-defaults.md) fix 3). RHEL 10.1 has it on by default.
- macOS system tools. `/usr/bin/curl`, Apple Git over HTTPS and `/usr/bin/python3` link LibreSSL and are classical on a fully patched machine. Check with `curl -s https://www.cloudflare.com/cdn-cgi/trace | grep kex=`.
- TLS 1.2 connections are always classical. Hybrid ML-KEM groups exist only in TLS 1.3.
- A service that was not restarted after the upgrade.
- Middleboxes. The hybrid ClientHello is about 1.2 KB larger and often spans two packets. Old firewalls and TLS-inspecting proxies sometimes drop it.

## Sources

- https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/
- https://www.rfc-editor.org/rfc/rfc10024
