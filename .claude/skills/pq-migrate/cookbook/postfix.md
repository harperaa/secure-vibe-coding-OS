# Postfix

As of: 2026-12-08
Bucket: key-exchange

Postfix 3.10 and earlier stay classical on every OpenSSL version, because Postfix sets its own curve list. Postfix 3.11 and later, built against OpenSSL 3.5 or later, default `tls_eecdh_auto_curves` to `?X25519MLKEM768:DEFAULT` and use the hybrid group. Debian 13 ships 3.10.13 and Ubuntu 26.04 ships 3.10.6, so both are classical out of the box.

## Detect

- `postconf`, `postfix`, `main.cf`, `master.cf`
- `tls_eecdh_auto_curves`, `tls_ffdhe_auto_groups`, `tls_config_file`, `smtpd_tls_security_level`
- MX records that point at hosts you run: `dig +short MX <domain>`

## Check

```bash
postconf -h mail_version                                    # 3.11 or later has the post-quantum default
postconf -d -h tls_eecdh_auto_curves                        # ?X25519MLKEM768:DEFAULT = built on OpenSSL 3.5+
postconf -n | grep -nE 'tls_eecdh_auto_curves|tls_ffdhe_auto_groups|tls_config_file|tls_config_name'   # local overrides
ldd "$(postconf -h daemon_directory)/smtpd" | grep -i ssl  # Linux: the OpenSSL smtpd links
grep -hoE 'key-exchange [^ ]+' /var/log/mail.log /var/log/maillog 2>/dev/null | sort | uniq -c   # what real sessions used
openssl s_client -starttls smtp -connect <mx>:25 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
```

| Result | Status |
| --- | --- |
| Probe prints `X25519MLKEM768` | `pq` for inbound mail to that MX |
| Probe prints `<NULL>`, no group line, or the connection resets | `classical`, owner `you` |
| Postfix 3.10 or earlier with no override, or an override without ML-KEM | `classical`, owner `you` |
| Port 25 times out from here | `unknown`. Many ISPs and clouds block outbound 25. Run the probe from the server or another network. |

Postfix logs `key-exchange <group>` for every TLS session. Counting them shows both inbound and outbound reality.

## Fix

1. `remote` Upgrade to Postfix 3.11 or later built against OpenSSL 3.5 or later, then `postfix reload`. No setting is needed after that.
2. `remote` If you must stay on 3.6.17, 3.7.13, 3.8.8, 3.9.2, 3.10 or a later patch of those, on OpenSSL 3.5: hand group selection to OpenSSL by emptying both parameters.
   ```bash
   # The engineer runs this after confirming; back up main.cf first (cp /etc/postfix/main.cf /etc/postfix/main.cf.bak-pq)
   sudo postconf -e 'tls_eecdh_auto_curves =' 'tls_ffdhe_auto_groups ='
   sudo postfix reload
   ```
   Rollback: `sudo postconf -X tls_eecdh_auto_curves tls_ffdhe_auto_groups && sudo postfix reload`.
3. `local` Config in the repo: remove a pinned `tls_eecdh_auto_curves` list copied from an old hardening guide. Show the diff.

## Verify

Rerun the probe against each MX you run. Then check that new log lines show `key-exchange X25519MLKEM768`.

## Quiet failures

- Fix 2 sends the full hybrid key share in every client hello. Postfix 3.11 delays it on purpose, because some receiving servers and middleboxes drop a client hello larger than one TCP segment. Watch the deferred queue after the change.
- Outbound mail is only `pq` when the receiving server supports it. Many do not. That part is owner `vendor` for each destination.
- Most SMTP between servers falls back to plain text when STARTTLS fails. Opportunistic TLS (`may`) gives no guarantee at all. See [dkim.md](dkim.md) for MTA-STS and DANE.
- Submission on 587 and 465 and IMAP on Dovecot are separate listeners. Probe each with the same command and its port.
- A relay or filter in front of Postfix (rspamd proxy, a cloud gateway) terminates TLS itself. Check that hop.
- Hosted mail has its own cookbooks: google-workspace.md, microsoft-365.md, amazon-ses.md, sendgrid.md, postmark.md, resend.md, mailgun.md.

## Sources

- https://github.com/vdukhovni/postfix/blob/postfix-3.11/postfix/src/global/mail_params.h
- https://github.com/vdukhovni/postfix/blob/postfix-3.10/postfix/src/global/mail_params.h
- https://github.com/vdukhovni/postfix/blob/postfix-3.11/postfix/RELEASE_NOTES
- https://github.com/vdukhovni/postfix/blob/master/postfix/proto/postconf.proto
- https://www.postfix.org/announcements/postfix-3.11.0.html
- https://sources.debian.org/src/postfix/
- https://launchpad.net/ubuntu/+source/postfix
