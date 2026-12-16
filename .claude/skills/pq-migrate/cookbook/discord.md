# Discord

As of: 2026-12-08
Bucket: key-exchange

Discord's API, Gateway and CDN hosts negotiated `X25519MLKEM768` on 8 December 2026. The hop is `pq` when your bot's runtime offers the hybrid. One part stays classical: Discord signs requests to an Interactions Endpoint URL with Ed25519, an elliptic-curve signature. That is `auth-cert` with Discord as owner. No Discord statement on post-quantum was found.

## Detect

- SDKs: npm `discord.js`, `@discordjs/rest`, `discord-interactions`, PyPI `discord.py`, `py-cord`, `nextcord`, `hikari`, Go `github.com/bwmarrin/discordgo`, Java `net.dv8tion:JDA`, Rust `serenity`, `twilight-http`.
- Hosts: `discord.com/api`, `gateway.discord.gg`, `cdn.discordapp.com`, `discord.com/api/webhooks/`.
- Env var names: `DISCORD_TOKEN`, `DISCORD_BOT_TOKEN`, `DISCORD_PUBLIC_KEY`, `DISCORD_CLIENT_SECRET`, `DISCORD_WEBHOOK_URL`. Report names only. A webhook URL is a secret.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later:

```bash
grep -rnoE 'discord\.com/api|gateway\.discord\.gg|"discord\.js":|discord\.py|discordgo|net\.dv8tion|X-Signature-Ed25519' --exclude-dir=node_modules . | cut -d: -f1,3 | sort -u
for h in discord.com gateway.discord.gg cdn.discordapp.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

| Item | Status, 8 December 2026 |
| --- | --- |
| `discord.com`, `gateway.discord.gg`, `cdn.discordapp.com`, `discord.gg` | `pq`. |
| Interactions signatures (`X-Signature-Ed25519`) | `classical`, `auth-cert`. Ed25519. Owner `vendor`. |
| Your client | Decides the hop. Run your runtime's client check. |

## Fix

1. `local` Make sure the bot's runtime offers the hybrid. Node.js 24.5 or 22.20, Go 1.24, Python on OpenSSL 3.5, rustls 0.23.27 or later with `aws-lc-rs`. See [nodejs.md](nodejs.md), [go.md](go.md), [python.md](python.md), [rust.md](rust.md), [java.md](java.md).
2. Record interaction signing as `classical`, owner `vendor`, bucket `auth-cert`. Keep verifying every request. A forged signature needs a quantum computer at the time of the request, so this is low priority `[inferred]`.
3. `key` Reset the bot token if it crossed a classical client hop. Count files that hold it, never print it.

## Verify

Rerun the host loop, then your runtime's client check.

## Quiet failures

- Voice uses its own UDP encryption, not covered by this check.
- Requests to your Interactions Endpoint are a separate hop where Discord is the client and your server decides. See [nginx.md](nginx.md).

## Sources

- https://docs.discord.com/developers/interactions/overview
