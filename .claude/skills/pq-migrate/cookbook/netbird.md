# NetBird: peer tunnels, ML-KEM exchange, control plane, self-hosted

As of: 2026-12-13
Bucket: key-exchange

NetBird v0.85.0 (7 December 2026) adds a hybrid X25519 + ML-KEM-1024 exchange that fills the WireGuard pre-shared key. It is experimental and off by default, so a tunnel is `classical` until both peers run v0.85.0 or later with it turned on. The TLS control plane is a separate layer: NetBird Cloud's management, signal and relay hosts negotiated `X25519MLKEM768` on 13 December 2026, and the legacy TURN host refused it. You control each peer's version and mode, the account minimum, and on self-hosted the proxy in front of the server.

## Detect

- `netbird` on `PATH`, the NetBird desktop app, the `netbirdio/netbird` image, the state directory `/var/lib/netbird`. Never read a profile file there. It holds the private key.
- Names only: `NB_SETUP_KEY`, `NB_MANAGEMENT_URL`, `NB_ENABLE_PQ_MLKEM`, `NB_PQ_MLKEM_STRICT`, MDM keys `mlkemEnabled` and `mlkemStrict`.
- Hosts: `api.netbird.io`, `signal.netbird.io`, `*.relay.netbird.io`, peer names under `netbird.cloud`, or your own management URL.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
netbird version                                                       # 0.85.0+ can run the ML-KEM exchange. 0.60.3+ offers hybrid TLS
netbird status -d | grep -E ':$|Status: |Quantum resistance'          # per peer: true or false, with a reason when false
netbird status -d | grep -E 'Management:|Signal:|\[(rels?|turns?):'   # the control and relay hosts this client uses
grep -rnoE 'NB_(ENABLE_PQ_MLKEM|PQ_MLKEM_STRICT|MANAGEMENT_URL)|enable-(pq-mlkem|rosenpass)|netbirdio/[a-z-]+' . | cut -d: -f1,2 | sort -u
for h in api.netbird.io signal.netbird.io relay.netbird.io; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo hybrid || echo 'no hybrid seen, run both probes'; done
```

- `pq` tunnel: the peer shows `Quantum resistance: true` and the mechanism line names ML-KEM. One record per peer the user cares about.
- `classical` tunnel: `Quantum resistance: false`. Owner `you`.
- `Quantum resistance: true` through Rosenpass is post-quantum too, but Rosenpass is deprecated since v0.82.0. Plan the move to ML-KEM.

Hosts, 13 December 2026, both probes:

| Host or part | Status |
| --- | --- |
| `api.netbird.io` (management), `signal.netbird.io`, `relay.netbird.io` and five sampled `streamline-*.relay.netbird.io` hosts, TCP 443 | `pq`. |
| `app.netbird.io`, `login.netbird.io`, `pkgs.netbird.io`, `docs.netbird.io`, `netbird.io`, `eu1.netbird.services` | `pq`. |
| `turn.netbird.io:443` (legacy TURN over TLS, same servers as `stun.netbird.io`) | `classical`. Hybrid-only offer refused with a handshake failure alert. Default lands on X25519. Owner `vendor`. |
| Relay over QUIC, UDP 443 | `unknown`. No reply to a hybrid or a classical offer from the probe network. Rerun the QUIC variant in [openssl.md](openssl.md#check) with `-alpn nb-quic` from a peer's network. |
| Self-hosted management, signal and relay | `unknown` until the wire check runs on your host. The reverse proxy that terminates TLS decides, Traefik in the default install. |
| `<name>.<cluster>.netbird.services` and custom domains on the NetBird reverse proxy | `unknown` until the wire check runs on your host. |

| Client release | Built with | TLS to the control plane |
| --- | --- | --- |
| Up to v0.60.0 | Go 1.23 or older | `classical`. At most the pre-standard Kyber draft |
| v0.60.3 and later | Go 1.24, Go 1.26 from v0.78.0 | Offers `X25519MLKEM768` by default |

## Fix

1. `local` This machine: upgrade the client to v0.85.0 or later with the package manager or installer you used. The desktop toggle needs v0.85.1.
2. `local` Turn on permissive mode. A connected client ignores the flags, so disconnect first.
   ```bash
   netbird down
   netbird up --enable-pq-mlkem --pq-mlkem-strict=false
   ```
   Rollback: `netbird down`, then `netbird up --enable-pq-mlkem=false`.
3. `remote` Servers and containers: `sudo netbird service reconfigure --service-env NB_ENABLE_PQ_MLKEM=true,NB_PQ_MLKEM_STRICT=false`, or `-e NB_ENABLE_PQ_MLKEM=true` on the container. Managed devices: the `mlkemEnabled` MDM key. Rollback: set the value to `false` where it was set.
4. `remote` Account-wide minimum: in the Dashboard, Settings, Clients, Post-Quantum Key Exchange, choose Permissive. It needs Management v0.85.0 or later, and older clients ignore it. Rollback: choose Off. It is a minimum, so it never turns a peer's own setting off.
5. `remote` Strict mode (`--pq-mlkem-strict`, `NB_PQ_MLKEM_STRICT=true`, `mlkemStrict`) only when every peer it must reach runs ML-KEM. It blocks all traffic to peers without it. Rollback: `--pq-mlkem-strict=false`.
6. `remote` Rosenpass users: set Rosenpass permissive on every peer, enable ML-KEM permissive peer by peer, turn Rosenpass off, then go strict. Enabling ML-KEM turns Rosenpass off on that peer.
7. `remote` Self-hosted: upgrade Management to v0.85.0 or later, then make the proxy in front of it hybrid. See [traefik.md](traefik.md), [caddy.md](caddy.md) and [nginx.md](nginx.md).
8. `turn.netbird.io`: record as `classical`, owner `vendor`, with the refused probe as evidence. Relayed packets are still WireGuard packets, so ML-KEM on both peers protects the payload on that hop `[inferred]`.

## Verify

`netbird status -d` shows `Quantum resistance: true` for each peer, and `Quantum resistance mechanism` names ML-KEM. Then rerun both endpoint probes against the management, signal and relay hosts from the status output.

## Quiet failures

- Permissive mode falls back to classic WireGuard when the exchange fails or the peer does not run it. Nothing warns you. Read the per-peer line.
- Only the pre-shared key is post-quantum. Peer authentication still relies on WireGuard keys and Signal's end-to-end encryption, both X25519.
- Android and iOS take only the MDM keys and the account setting, and only once the app ships a client with ML-KEM. Until then they are `classical`, and strict peers cannot reach them.
- Precedence is MDM, then the daemon environment, then the saved profile. A flag that seems ignored is overridden, or was passed while connected.
- Rotation runs over UDP 51833 on the NetBird interface. If the client cannot open its ML-KEM port, permissive continues without ML-KEM and strict stops the client from starting.
- A static `--preshared-key` never rotates. Treat it as in [wireguard.md](wireguard.md).
- The feature is experimental and its settings may change. Embedded reverse proxy peers run at most permissive.
- Hybrid key exchange does not make the server's RSA or ECDSA certificate post-quantum.

## Sources

- https://docs.netbird.io/client/post-quantum-cryptography
- https://netbird.io/knowledge-hub/post-quantum-key-exchange-ml-kem
- https://github.com/netbirdio/netbird/releases/tag/v0.85.0
- https://docs.netbird.io/about-netbird/ports-and-firewalls
- https://docs.netbird.io/docs-static/files/netbird-cloud-endpoints.json
- https://docs.netbird.io/get-started/cli
- https://docs.netbird.io/selfhosted/selfhosted-quickstart
- https://docs.netbird.io/manage/reverse-proxy
- https://raw.githubusercontent.com/netbirdio/netbird/v0.85.0/go.mod
- https://raw.githubusercontent.com/netbirdio/netbird/v0.85.1/client/status/status.go
- https://raw.githubusercontent.com/netbirdio/netbird/v0.85.1/shared/relay/tls/alpn.go
