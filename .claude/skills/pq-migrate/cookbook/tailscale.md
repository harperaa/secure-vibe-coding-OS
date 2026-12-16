# Tailscale

As of: 2026-12-07
Bucket: key-exchange

Tailscale 1.106 adds an ephemeral ML-KEM-768 step to the WireGuard handshake. It applies only when both peers run 1.106 or later. Otherwise the tunnel falls back to classical without warning.

## Detect

- `tailscale version`, or Tailscale.app on macOS.

## Check

```bash
tailscale version | head -1                      # 1.106+ required
tailscale status --verbose                       # 1.106.4+: peers on the hybrid handshake carry a hybrid-pq label [reported]
tailscale status --json | grep -c 'wg-v1-ts-pqh-v1'   # count of peer sessions on the hybrid protocol [reported]
```

- `pq`: this node and the peer are both on 1.106 or later, and the peer shows the `hybrid-pq` label.
- `classical`: either side is older.
- One record per peer the user cares about, not one for the whole tailnet.

## Fix

1. `local` This machine: update Tailscale (`brew upgrade tailscale`, the App Store, or the distro package).
2. `remote` Every other node. List the peers below 1.106 from the admin console or `tailscale status --json`, and give the user the list. Servers, CI runners and containers that pin an old image are the usual stragglers.
3. `remote` Turn on auto-updates in the admin console so nodes do not drift back.

## Verify

`tailscale status --verbose` on 1.106.4 or later shows the `hybrid-pq` label for each peer.

## Quiet failures

- Silent fallback. One old peer makes that tunnel classical and nothing warns you.
- Self-hosted control servers. `[reported]` Headscale below v0.29.8 leaves 1.106 clients unable to reach older peers. Upgrade Headscale first.
- Still classical after the upgrade: the connection to the coordination server, `tailscale cert` HTTPS certificates, and Tailnet Lock signatures. The tunnel contents are protected. The control plane is not yet.
- Subnet routers and exit nodes. Traffic leaving them is only as protected as its own protocol.

## Sources

- https://tailscale.com/blog/pqc-key-exchange
- https://tailscale.com/docs/concepts/post-quantum-cryptography
- https://tailscale.com/changelog
