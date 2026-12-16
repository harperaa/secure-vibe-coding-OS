# Exim

As of: 2026-12-08
Bucket: key-exchange

Exim follows its TLS library. Built on OpenSSL 3.5 or later with `tls_eccurve` left at `auto`, it uses the library's default groups, which put `X25519MLKEM768` first. Built on GnuTLS, as the Debian and Ubuntu `exim4` packages are, it is classical: GnuTLS leaves ML-KEM out of its default priority and needs a build with leancrypto to offer it at all.

## Detect

- `exim`, `exim4`, `exim.conf`, `exim4.conf`, `exim4.conf.template`, `/etc/exim4/conf.d/`
- `tls_eccurve`, `tls_require_ciphers`, `tls_advertise_hosts`

## Check

```bash
exim -bV | grep -iE '^Exim version|OpenSSL|GnuTLS'          # version and which TLS library, compile and runtime
exim -bP tls_eccurve tls_require_ciphers                     # auto and unset are the defaults
openssl version                                              # OpenSSL builds: 3.5 or later is needed
gnutls-cli --list 2>/dev/null | grep -iE 'MLKEM'             # GnuTLS builds: empty means this GnuTLS cannot offer ML-KEM
openssl s_client -starttls smtp -connect <mx>:25 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Result | Status |
| --- | --- |
| Probe prints `X25519MLKEM768` | `pq` for inbound mail to that MX |
| Probe prints `<NULL>`, no group line, or a reset | `classical`, owner `you` |
| GnuTLS build and `gnutls-cli --list` shows no MLKEM group | `classical`, owner `you`. The fix is a different build, not a setting. |
| `tls_eccurve` set to a list of named curves | `classical`, owner `you` |
| Port 25 times out from here | `unknown`. Run the probe from the server or another network. |

## Fix

1. `remote` OpenSSL builds: move the host or image to OpenSSL 3.5 or later and restart Exim. A running daemon keeps the old library.
2. `local` Remove a pinned `tls_eccurve` list from the config in the repo, so it falls back to `auto`. Show the diff. Do not add `X25519MLKEM768` to the list. Exim looks names up as OpenSSL curve identifiers and the hybrid group has none, so Exim rejects it `[inferred]`.
3. `remote` GnuTLS builds: switch to an Exim build linked against OpenSSL 3.5 or later (for example `exim` from a distribution that uses OpenSSL, or your own build with `USE_OPENSSL=yes`) `[inferred]`. Rollback: reinstall the previous package and restart.
4. `remote` GnuTLS that lists `GROUP-X25519-MLKEM768` in `gnutls-cli --list`: put it first in `tls_require_ciphers`, for example `NORMAL:-GROUP-ALL:+GROUP-X25519-MLKEM768:+GROUP-X25519:+GROUP-SECP256R1`. Rollback: restore the previous string and restart.

## Verify

Rerun the probe against each MX you run, after the restart.

## Quiet failures

- `tls_eccurve` applies to the Exim server only. Outbound deliveries from the `smtp` transport use the library default, so a pin there hides nothing on the client side.
- Exim's log `X=` field names the protocol and cipher, not the group. Logs cannot prove `pq`. The probe can.
- Outbound mail is only `pq` when the receiving server supports it. That part is owner `vendor` for each destination.
- Submission ports 587 and 465 are separate listeners. Probe each.
- MTA-STS, DANE and DKIM are in [dkim.md](dkim.md). Hosted mail: google-workspace.md, microsoft-365.md, amazon-ses.md, sendgrid.md, postmark.md, resend.md, mailgun.md.

## Sources

- https://github.com/Exim/exim/blob/master/src/src/tls-openssl.c
- https://github.com/Exim/exim/blob/master/doc/doc-docbook/spec.xfpt
- https://github.com/Exim/exim/blob/master/doc/doc-txt/NewStuff
- https://gitlab.com/gnutls/gnutls/-/blob/master/lib/priority.c
- https://gitlab.com/gnutls/gnutls/-/blob/master/NEWS
- https://sources.debian.org/src/exim4/
