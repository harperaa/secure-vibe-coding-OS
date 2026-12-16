# OpenVPN

As of: 2026-12-07
Bucket: key-exchange

OpenVPN's control channel is TLS. Hybrid key exchange is automatic when both ends link OpenSSL 3.5 or later and no classical `tls-groups` list is pinned. A VPN tunnel is exactly the long-lived traffic that harvest-now-decrypt-later targets.

## Detect

- `openvpn --version`
- `*.ovpn` files, `/etc/openvpn/`
- OpenVPN Connect or Access Server installs

## Check

```bash
openvpn --version | head -1                                    # the linked library is on this line
grep -nE '^[[:space:]]*(tls-groups|ecdh-curve|tls-crypt|tls-auth)' <file>.ovpn /etc/openvpn/*.conf 2>/dev/null
grep 'key agreement' /var/log/openvpnas.log                     # Access Server
```

- `pq`: the server or client log shows `key agreement: X25519MLKEM768`.
- `classical`: either end below OpenSSL 3.5, or a `tls-groups` pin without an ML-KEM group.
- Capable releases: Access Server 3.3.0, OpenVPN Connect 3.9.0 on macOS, 3.7.2 on Android, 3.7.4 on iOS.

## Fix

1. `remote` Run both ends on OpenSSL 3.5 or later. Upgrade Access Server and the Connect clients to the versions above.
2. `local` Remove a classical `tls-groups` pin, or set it explicitly:
   ```
   tls-groups X25519MLKEM768:X25519
   ```
3. `key` As a stopgap while ends upgrade, add `tls-crypt` with a new static key. It wraps the control channel in a symmetric key. Distribute it over SSH that passes [openssh.md](openssh.md).

## Verify

Reconnect and read the `key agreement` line in the server or client log.

## Quiet failures

- One end still on OpenSSL 3.0. The tunnel falls back to classical and still connects.
- A `tls-crypt` key distributed over a classical channel protects nothing against recorded traffic.

## Sources

- https://blog.openvpn.net/ai-threat-to-encryption-post-quantum
- https://openvpn.net/as-docs/v3/tutorials/tutorial--post-quantum-cryptography/
