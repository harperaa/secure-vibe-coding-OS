# OpenSMTPD

As of: 2026-12-08
Bucket: key-exchange

OpenSMTPD has no group setting in `smtpd.conf`. It takes the default curve list of libtls. On OpenBSD 8.0, libtls prefers `X25519MLKEM768`. The portable release linked against OpenSSL carries its own copy of libtls, and that copy drops the hybrid group, so it is classical on every OpenSSL version `[inferred]`.

## Detect

- `smtpd`, `smtpctl`, `smtpd.conf`
- `listen on ... tls`, `listen on ... smtps`, `pki <name> cert`

## Check

```bash
uname -sr                                                    # OpenBSD 8.0 or later ships the libtls that prefers the hybrid
dpkg -s opensmtpd 2>/dev/null | grep '^Version' || rpm -q opensmtpd   # portable package version
ldd "$(command -v smtpd)" 2>/dev/null | grep -iE 'ssl|crypto|tls'               # Linux: LibreSSL or OpenSSL
openssl s_client -starttls smtp -connect <mx>:25 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Result | Status |
| --- | --- |
| Probe prints `X25519MLKEM768` | `pq` for inbound mail to that MX |
| Probe prints `<NULL>`, no group line, or a reset | `classical`, owner `you` |
| Portable build linked against OpenSSL | `classical` until the probe says otherwise |
| Port 25 times out from here | `unknown`. Run the probe from the server or another network. |

Why the portable build is classical: its libtls default list is `X25519MLKEM768,X25519,P-256,P-384`. It resolves each name to an OpenSSL curve identifier and silently skips names it cannot resolve. `X25519MLKEM768` has no such identifier in OpenSSL 3.5 or 4.1 (tested on 2026-12-08), so the list becomes X25519, P-256 and P-384.

## Fix

1. `remote` OpenBSD: upgrade to 8.0 or later and restart `smtpd`. Rollback is the previous release from backup or snapshot.
2. `remote` Linux and other systems: no config line can add the group today. Options, in order:
   - Build OpenSMTPD portable against LibreSSL 4.4 or later and run the probe `[inferred]`.
   - Put a TLS-terminating relay that negotiates the hybrid, such as [postfix.md](postfix.md) 3.11, in front for inbound mail `[inferred]`.
   - Record it as `classical` with the OpenSMTPD project as owner and track its releases.
3. `local` Nothing to remove in `smtpd.conf`. The `ciphers` and `protocols` options do not choose the group.

## Verify

Rerun the probe against each MX you run, after the restart.

## Quiet failures

- Outbound deliveries use the same libtls defaults. They are only `pq` when the receiving server supports it, which is owner `vendor` for each destination.
- Submission on 587 and 465 are separate `listen` lines. Probe each.
- MTA-STS, DANE and DKIM are in [dkim.md](dkim.md). Hosted mail: google-workspace.md, microsoft-365.md, amazon-ses.md, sendgrid.md, postmark.md, resend.md, mailgun.md.

## Sources

- https://man.openbsd.org/smtpd.conf.5
- https://man.openbsd.org/tls_config_set_protocols.3
- https://www.openbsd.org/80.html
- https://github.com/libressl/portable/blob/master/ChangeLog
- https://github.com/OpenSMTPD/OpenSMTPD/blob/master/openbsd-compat/libtls/tls_config.c
- https://github.com/OpenSMTPD/OpenSMTPD/blob/master/openbsd-compat/libtls/tls_internal.h
- https://github.com/OpenSMTPD/OpenSMTPD/blob/master/CHANGES.md
