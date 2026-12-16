# DKIM, MTA-STS, DANE, S/MIME

As of: 2026-12-08
Bucket: auth-cert

Every DKIM key is classical today: RSA or Ed25519. DKIM1 has no post-quantum key type. The DKIM2 drafts define `mldsa44`, and only for DKIM2. A DKIM signature is checked at delivery, so it is not exposed to recorded-traffic attacks. The risk is forgery later, including of old mail kept as evidence.

## Detect

- DNS: `<selector>._domainkey.<domain>` TXT, `_mta-sts.<domain>` TXT, `_25._tcp.<mx>` TLSA
- Signers: `opendkim.conf`, `KeyTable`, `SigningTable`, rspamd `dkim_signing.conf`, Exim `dkim_private_key`, `dkim_selector`
- Mail headers: `DKIM-Signature:` gives the selector in `s=` and the domain in `d=`

## Check

```bash
dig +short TXT <selector>._domainkey.<domain> | tr -d '" ' | grep -oE 'k=[a-z0-9]+'   # no k= means rsa
dig +short TXT <selector>._domainkey.<domain> | tr -d '" ' | sed -n 's/.*p=\([^;]*\).*/\1/p' \
  | base64 -d 2>/dev/null | openssl pkey -pubin -inform DER -noout -text 2>/dev/null | head -1   # RSA size, public key only
dig +short TXT _mta-sts.<domain>                              # MTA-STS published?
curl -s https://mta-sts.<domain>/.well-known/mta-sts.txt | grep -E '^mode:'   # enforce, testing or none
dig +short TLSA _25._tcp.<mx>                                 # DANE published?
```

| Finding | Status |
| --- | --- |
| `k=rsa` (or no `k=`) below 2048 bits | `classical`, owner `you`. Weak even without a quantum computer. |
| `k=rsa` at 2048 or more, or `k=ed25519` | `classical`, owner `vendor` (the IETF). Proof: draft-ietf-dkim-dkim2-dns-03 marks `mldsa44` as not defined for DKIM1. |
| MTA-STS missing or `mode: testing` | Not a quantum finding. Senders may skip TLS, so a hybrid MX protects nothing on those paths `[inferred]`. |
| TLSA records present | They ride on DNSSEC, which is classical. See [dns-dnssec.md](dns-dnssec.md). |

## Fix

1. `key` RSA below 2048: create a 2048-bit key under a new selector, publish its TXT record, switch the signer, then remove the old record after a few days. The signer's own docs give the key command. Never print the private key.
2. `key` Optional: dual-sign with Ed25519 (RFC 8463) next to RSA. It is not post-quantum. It proves your pipeline can carry two signatures, which the ML-DSA draft for DKIM1 expects `[inferred]`.
3. `remote` MTA-STS: move to `mode: enforce` once TLS reports are clean, and run the endpoint check in [openssl.md](openssl.md#check) on `mta-sts.<domain>`. Rollback: set `mode: testing` and bump the `id=` in the TXT record.
4. `remote` DANE: before any MX certificate or key change, publish the new TLSA record next to the old one, then switch. Rollback: keep the old record until the old key is gone.
5. Nothing to deploy for post-quantum DKIM. Track DKIM2 and draft-buck-dkim-pq-dkim1.

## Verify

Send a test message to a mailbox you control and read `Authentication-Results:`. It must show `dkim=pass` for the new selector. Rerun the `k=` check.

## Quiet failures

- Third parties signing as your domain (newsletters, CRM, ticketing) each hold their own selector. List every `_domainkey` record you publish.
- Long RSA keys split across several TXT strings. The `tr -d` above joins them.
- S/MIME: RFC 9936 (ML-KEM) and RFC 9882 (ML-DSA) define post-quantum CMS, and the CA/Browser Forum S/MIME rules allow ML-DSA and ML-KEM certificates since ballot SMC013. I could not confirm a mainstream mail client that sends post-quantum S/MIME yet. Encrypted mail is exposed to recorded-traffic attacks. Treat it as [watchlist.md](watchlist.md).
- PGP mail: see [gpg.md](gpg.md).
- Transport: [postfix.md](postfix.md), [exim.md](exim.md), [opensmtpd.md](opensmtpd.md). Hosted mail: google-workspace.md, microsoft-365.md, amazon-ses.md, sendgrid.md, postmark.md, resend.md, mailgun.md.

## Sources

- https://datatracker.ietf.org/doc/draft-ietf-dkim-dkim2-dns/
- https://datatracker.ietf.org/doc/draft-ietf-dkim-dkim2-spec/
- https://datatracker.ietf.org/doc/draft-buck-dkim-pq-dkim1/
- https://www.rfc-editor.org/rfc/rfc8301
- https://www.rfc-editor.org/rfc/rfc8463
- https://www.rfc-editor.org/rfc/rfc8461
- https://www.rfc-editor.org/rfc/rfc7672
- https://www.rfc-editor.org/rfc/rfc9936
- https://www.rfc-editor.org/rfc/rfc9882
- https://cabforum.org/2025/07/02/ballot-smc-013/
