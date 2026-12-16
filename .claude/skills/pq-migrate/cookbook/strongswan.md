# strongSwan, IPsec, site-to-site VPN

As of: 2026-12-07
Bucket: key-exchange

strongSwan 6.0 and later support ML-KEM in IKEv2 through RFC 9370 additional key exchanges. Both ends must list it.

## Detect

- `swanctl --version` or `ipsec --version`, or `swanctl.conf` / `ipsec.conf` in a repo.

## Check

```bash
swanctl --version | head -1                               # 6.0+ required
grep -rnE 'proposals|esp_proposals' /etc/swanctl/ 2>/dev/null
sudo swanctl --list-sas | grep -iE 'mlkem|KE1'   # ENGINEER-RUN (needs root)
```

- `pq`: an established SA lists an ML-KEM additional key exchange.
- `classical`: version below 6.0, or proposals without a `ke1_mlkem*` entry.

## Fix

1. `remote` Upgrade both ends to strongSwan 6.0 or later.
2. `local` or `remote` Add `ke1_mlkem768` to the IKE and ESP proposals on both ends, for example `aes256gcm16-prfsha384-x25519-ke1_mlkem768`.
3. `remote` Reload with `swanctl --load-all` and re-establish the tunnel. Back up `swanctl.conf` first, show the diff and get confirmation. Rollback: restore the backup, then `swanctl --load-all`.
4. `remote` Cloud and vendor IPsec, all `[reported]` and all opt-in:
   - AWS Site-to-Site VPN accepts an extra ML-KEM key exchange round on IKEv2 tunnels since 19 November 2026. Add it as optional, then make it required.
   - Cisco IOS XE 26.1 (`pqc mlkem768`), FortiOS 7.6.1 and later (`set addke1`), PAN-OS 11.2 and later for site-to-site.
   - Azure VPN Gateway and Google HA VPN document classical groups only. Record them as `classical` with the vendor as owner.

## Verify

`sudo swanctl --list-sas` shows the ML-KEM key exchange on the live SA.

## Quiet failures

- One end still on 5.x. A proposal that requires `ke1_mlkem768` then fails to establish. It only falls back to classical if the proposal also lists `ke1_none` `[inferred]`. Decide which you want before the change window.
- IKEv1 tunnels. They have no post-quantum path. Move them to IKEv2.

## Sources

- https://strongswan.org/blog/2024/12/03/strongswan-6.0.0-released.html
