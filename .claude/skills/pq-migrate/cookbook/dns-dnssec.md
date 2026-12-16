# DNS: DNSSEC, DNS over TLS, HTTPS and QUIC

As of: 2026-12-08
Bucket: key-exchange

Two different things. Encrypted DNS (DoT, DoH, DoQ) is a TLS handshake, and most large public resolvers already negotiate `X25519MLKEM768`: your stub's TLS library and the resolver you pick decide it. DNSSEC is signatures (bucket `auth-cert`), and it is classical everywhere that matters: the root signs with RSA, and no major DNS host or registrar offers the post-quantum algorithm yet. Most DNSSEC findings are owner `vendor` or [watchlist.md](watchlist.md).

## Detect

- Stub config: `/etc/systemd/resolved.conf` (`DNSOverTLS=`), `unbound.conf` (`forward-tls-upstream`), `dnscrypt-proxy.toml`, macOS encrypted DNS profiles, browser secure DNS settings
- Servers: `named.conf` (`dnssec-policy`, `dnssec-validation`), `unbound.conf`, `knot.conf`, `pdns.conf`, `recursor.conf`
- Infrastructure code: `aws_route53_key_signing_key`, `aws_route53_hosted_zone_dnssec`, `google_dns_managed_zone` with `dnssec_config`, `cloudflare_zone_dnssec`

## Check

```bash
resolvectl status | grep -iE 'DNSOverTLS|Current DNS Server'   # Linux: which resolver, and is DoT on
scutil --dns | grep -m3 nameserver                               # macOS: which resolver
openssl s_client -connect <resolver-host>:853 -servername <resolver-host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # DoT
openssl s_client -connect <resolver-host>:443 -servername <resolver-host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # DoH
openssl s_client -quic -alpn doq -connect <resolver-host>:853 -groups X25519MLKEM768 -brief </dev/null 2>&1 | head -1   # DoQ: CONNECTION ESTABLISHED = pq
dig +short DS <domain> | awk '{print $2}' | sort -u           # your zone: 8 RSA, 13 P-256, 15 Ed25519, 18 ML-DSA-44
dig @<resolver-ip> valid.mldsa44.dnstest.dev A +dnssec | grep '^;; flags:'   # 'ad' = the resolver validates ML-DSA-44
delv <domain> A                                                # validation trace. macOS ships an old delv. Only BIND 9.21.28+ delv knows algorithm 18
```

- Encrypted DNS: `pq` when the group line says `X25519MLKEM768`. `classical` on `<NULL>`, no line or a handshake failure. Plain port 53 is not encrypted at all.
- DNSSEC: algorithm 8, 10, 13, 14, 15 or 16 is `classical`. Algorithm 18 is `pq`, and only if the parent DS and every resolver you care about accept it.

Live results on 2026-12-08 from one network: Cloudflare (`one.one.one.one` DoT, `cloudflare-dns.com` DoH and HTTP/3), Google (`dns.google` DoT and DoH), AdGuard (DoT, DoQ) and NextDNS (DoT, DoH, DoQ) negotiated `X25519MLKEM768`. Quad9 (`dns.quad9.net` DoT and DoH) refused it and used X25519. For DNSSEC algorithm 18, 1.1.1.1 set `ad`, while 8.8.8.8 and 9.9.9.9 answered without `ad`. The root zone signs with algorithm 8, `.com` and `.net` with 13.

## Fix

1. `os` Point your stub at a resolver that passed, over DoT, DoH or DoQ, and turn off plain fallback. systemd-resolved: `DNS=<ip>#<resolver-host>` and `DNSOverTLS=yes` in `/etc/systemd/resolved.conf`. The engineer runs this: back up the file, show the diff, apply after confirming. Rollback: restore the file and restart `systemd-resolved`.
2. `local` The stub's own TLS library must offer the hybrid. See [os-defaults.md](os-defaults.md) and [openssl.md](openssl.md).
3. `remote` DNSSEC zone with an RSA-1024 zone-signing key (the Google Cloud DNS default): move to algorithm 13. Cloud DNS changes algorithms only by turning DNSSEC off and on, so remove the DS at the registrar first and wait out its TTL `[inferred]`. Rollback: re-add the old DS.
4. Post-quantum DNSSEC: nothing to deploy for a public zone. Cloudflare, Route 53 and Cloud DNS sign with classical algorithms only. Record `classical`, owner `vendor`. For a lab zone, BIND 9.21.28 (development branch) and PowerDNS Authoritative 5.2.0-alpha2 can sign algorithm 18 on OpenSSL 3.5.
5. `remote` Resolvers you run: BIND 9.21.28 and PowerDNS Recursor 5.5.0-rc1 validate algorithm 18. Unbound, Knot Resolver and Knot DNS have announced nothing as of this date.

## Verify

Rerun the encrypted DNS probe against the resolver the stub now uses, and check `resolvectl status` or the browser's secure DNS page.

## Quiet failures

- `DNSOverTLS=opportunistic` and many apps silently fall back to plain port 53.
- Browsers run their own DoH, and VPN clients push their own resolvers. Each is a separate path.
- ML-DSA-44 signatures are 2,420 bytes. Answers exceed the 1,232-byte UDP size and need TCP. A firewall that blocks TCP 53 breaks validation.
- A resolver without algorithm 18 treats such a zone as unsigned, not as broken. No error appears.
- DANE for mail rides on DNSSEC. See [dkim.md](dkim.md). Cloud DNS hosts: [cloudflare.md](cloudflare.md), [aws.md](aws.md).

## Sources

- https://www.iana.org/assignments/dns-sec-alg-numbers/dns-sec-alg-numbers.xhtml
- https://datatracker.ietf.org/doc/draft-westerbaan-dnssec-mldsa/
- https://blog.cloudflare.com/post-quantum-dnssec-1111/
- https://downloads.isc.org/isc/bind9/9.21.28/doc/arm/html/notes.html
- https://gitlab.isc.org/isc-projects/bind9/-/merge_requests/12769
- https://blog.powerdns.com/preparing-for-post-quantum-dnssec-with-powerdns
- https://doc.powerdns.com/recursor/changelog/5.5.html
- https://doc.powerdns.com/authoritative/changelog/5.2.html
- https://github.com/NLnetLabs/unbound/blob/master/doc/Changelog
- https://docs.cloud.google.com/dns/docs/dnssec-advanced
- https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-configuring-dnssec-cmk-requirements.html
- https://developers.cloudflare.com/dns/dnssec/
