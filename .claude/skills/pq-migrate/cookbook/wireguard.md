# WireGuard

As of: 2026-12-07
Bucket: key-exchange

Plain WireGuard is classical and by design will not add new algorithms. The supported defense is a pre-shared key per peer, which is mixed into the handshake and is symmetric.

## Detect

- `wg`, `wg-quick`, `/etc/wireguard/*.conf`, or `[Interface]` and `[Peer]` blocks in a repo.

## Check

Never print a key. These commands report presence only.

```bash
sudo wg show all dump | awk 'NF>=8 {print $1, $2, ($3=="(none)" ? "no-psk" : "psk")}'    # ENGINEER-RUN (needs root). Never without the awk filter: the raw dump holds private keys and PSKs
grep -c '^\[Peer\]' <file>.conf; grep -c '^PresharedKey' <file>.conf                       # the two counts must match
```

- `pq`: every peer has a pre-shared key that was distributed over a post-quantum channel.
- `classical`: any peer with `no-psk`.
- `unknown`: a pre-shared key exists but nobody knows how it was distributed. Treat it as `classical`.

## Fix

All steps are `key`. Print the commands. The user runs them.

1. Generate one key per peer pair: `wg genpsk`.
2. Copy it to the other end over SSH with post-quantum key exchange. Confirm that first with [openssh.md](openssh.md#check).
3. Add it to both ends:
   ```ini
   [Peer]
   PublicKey = <peer-public-key>
   PresharedKey = <output of wg genpsk>
   AllowedIPs = 10.0.0.2/32
   ```
4. Reload: `sudo bash -c 'wg syncconf <iface> <(wg-quick strip <iface>)'`. The whole command runs as root, because the config file is readable only by root. The engineer runs it after confirming, with a backup of `/etc/wireguard/<iface>.conf`. Rollback: restore the backup and run the same command.
5. Rotate the key on a schedule.

## Verify

Rerun the `dump` check. Every peer must show `psk`, and `wg show <iface> latest-handshakes` must show a recent handshake.

## Quiet failures

- `cilium_wg0` in `wg show` belongs to Cilium. It has no pre-shared key option, so the fix above does not apply. See [cilium.md](cilium.md).
- A pre-shared key sent over a classical channel protects nothing against recorded traffic.
- A pre-shared key committed to a repo in plain text.
- Tools built on WireGuard (Tailscale, NetBird, Netmaker) have their own answer. Use their cookbook or [watchlist.md](watchlist.md).

## Sources

- https://tailscale.com/blog/pqc-key-exchange
- https://netbird.io/knowledge-hub/post-quantum-key-exchange-ml-kem
