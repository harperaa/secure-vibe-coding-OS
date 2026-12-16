# Splunk: Enterprise, Universal Forwarder, Splunk Cloud Platform, Observability Cloud

As of: 2026-12-13
Bucket: key-exchange

Splunk Enterprise and the Universal Forwarder bundle their own OpenSSL, so the system library decides nothing. TLS 1.3 and the hybrid groups arrive in 10.4, but the shipped `groups` default is classical, so every self-hosted version stays `classical` with owner `you` until `server.conf` lists `X25519MLKEM768`. Splunk Observability Cloud refused a hybrid-only offer in every realm on 13 December 2026 and is `classical` with Splunk as owner. A Splunk Cloud Platform stack is `unknown` until the wire check runs on your stack.

## Detect

- Self-hosted: `splunk` on `PATH` or under `$SPLUNK_HOME` (often `/opt/splunk` or `/opt/splunkforwarder`), `server.conf`, `inputs.conf`, `outputs.conf`, `web.conf`, the `splunk/splunk` and `splunk/universalforwarder` images.
- Senders: HEC clients posting to `/services/collector`, PyPI `splunk-sdk`, npm `splunk-logging`, Java `splunk-library-javalogging`, Docker `--log-driver=splunk`, `splunk-otel-collector`, npm `@splunk/otel`, PyPI `splunk-opentelemetry`.
- Hosts: `<stack>.splunkcloud.com`, `http-inputs-<stack>.splunkcloud.com`, `*.<realm>.signalfx.com`, `*.<realm>.observability.splunkcloud.com`.
- Env var names: `SPLUNK_HEC_TOKEN`, `SPLUNK_HEC_URL`, `SPLUNK_ACCESS_TOKEN`, `SPLUNK_REALM`. Report names only.

## Check

Run the first three on each Splunk instance. The probes use OpenSSL 3.5 or later, see [openssl.md](openssl.md#check).

```bash
grep VERSION "$SPLUNK_HOME/etc/splunk.version"; "$SPLUNK_HOME/bin/splunk" cmd openssl version   # needs 10.4+ and OpenSSL 3.5
"$SPLUNK_HOME/bin/splunk" cmd btool server list tls1.3 --debug                                  # groups, and the file that sets them. Empty before 10.4
"$SPLUNK_HOME/bin/splunk" cmd btool server list sslConfig | grep -E '^(sslVersions|sslVersionsForClient|ecdhCurves) '
for p in 8089 8088 9997 8000; do printf '%s ' $p; openssl s_client -connect <host>:$p -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -m1 -E 'Negotiated TLS1.3 group|alert|error|reset'; done
for h in ingest.<realm>.signalfx.com api.<realm>.signalfx.com ingest.<realm>.observability.splunkcloud.com; do printf '%s ' $h; openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768:X25519 -brief </dev/null 2>&1 | grep -q 'Negotiated TLS1.3 group: X25519MLKEM768' && echo pq || echo classical; done
```

Ports: 8089 management, 8088 HEC, 9997 forwarding when the input is `splunktcp-ssl`, 8000 Splunk Web. A closed port is not a finding.

| Item | Status, 13 December 2026 |
| --- | --- |
| Enterprise and Universal Forwarder 10.4 to 10.6 | Bundle OpenSSL 3.5, at 3.5.8 in 10.4.5 and 10.6.1. `classical` until `[tls1.3]` `groups` lists a hybrid. The default is `prime256v1, secp384r1, secp521r1`. Owner `you`. |
| 10.0 to 10.2 | Bundle OpenSSL 3.0. No TLS 1.3. `classical`. Upgrade first. |
| 9.4 | Bundles OpenSSL 1.0.2. `classical`. Upgrade first. |
| KV Store, the `splunk` CLI, FIPS mode | No hybrid, per Splunk's 10.4 support table. Golang sidecars take `X25519MLKEM768` only. |
| Splunk Cloud Platform: `<stack>.splunkcloud.com` 443 and 8089, `http-inputs-<stack>.splunkcloud.com:443`, forwarder inputs on 9997 | `unknown` until the wire check runs on your stack. TLS 1.3 starts at 10.4.2604.0. No Splunk statement on post-quantum for Splunk Cloud Platform was found. |
| Observability Cloud: `ingest`, `api`, `app`, `stream`, `rum-ingest` under `<realm>.signalfx.com` and `<realm>.observability.splunkcloud.com`. Realms us0, us1, us2, eu0, eu1, eu2, au0, jp0, sg0 | `classical`. TLS 1.3 with X25519. Hybrid-only offer refused with alert 40. Owner `vendor`. |
| `api.splunk.com`, `quickdraw.splunk.com`, `docs.splunk.com` | `classical`. TLS 1.2 only. Owner `vendor`. |
| `admin.splunk.com` (ACS), `splunkbase.splunk.com`, `download.splunk.com`, `login.splunk.com`, `appinspect.splunk.com`, Splunk On-Call (`api.victorops.com`, `alert.victorops.com`) | `pq`. |

## Fix

1. `remote` Upgrade indexers, search heads and forwarders to 10.4.5, 10.6.1 or later. Back up `$SPLUNK_HOME/etc` first. Rollback: reinstall the previous package and restore that backup `[inferred]`.
2. `remote` Add the hybrid groups in `server.conf`, in `system/local` or an app you deploy to every instance:
   ```ini
   [sslConfig]
   sslVersions = tls1.2,tls1.3

   [tls1.3]
   groups = X25519MLKEM768, SecP256r1MLKEM768, X25519, prime256v1
   ```
   The stanza exists only in `server.conf` and has global scope. HEC, forwarding, management and Splunk Web listeners can be reloaded. Client paths need a restart. Rollback: remove the `groups` line and restart.
3. `local` HEC and REST clients you write use their runtime's TLS. See [python.md](python.md), [nodejs.md](nodejs.md), [go.md](go.md), [java.md](java.md). Show the diff.
4. Observability Cloud: record each host as `classical`, owner `vendor`, with the refused probe as evidence. The Splunk OpenTelemetry Collector is a Go program and cannot change it. Scrub secrets and personal data in the Collector with the `attributes` and `transform` processors before export `[inferred]`.
5. Splunk Cloud Platform: run the probes against your stack. If the hybrid-only offer is refused, record `classical`, owner `vendor`, and ask Splunk Support for a date. Mask secrets before they leave with `SEDCMD` in `props.conf` on a heavy forwarder, or with an Edge Processor.

## Verify

Rerun the port loop against every instance after the reload or restart. `pq` needs `Negotiated TLS1.3 group: X25519MLKEM768` on each port in use. Then run the hybrid-only probe from a forwarder host to the indexer's forwarding port.

## Quiet failures

- Upgrading the system OpenSSL does nothing. Splunk loads the copy under `$SPLUNK_HOME`.
- `ecdhCurves` applies to TLS 1.2 only. Editing it never gives a hybrid. An old `sslVersions = tls1.2` line from a hardening guide keeps the instance classical after the upgrade.
- Splunk's own example list has no group in common with the shipped default. Keep `prime256v1` in `groups` until every peer has the new stanza, or 10.4 peers on defaults fail the TLS 1.3 handshake `[inferred]`.
- Universal forwarders only parse structured data, so `SEDCMD` on one does not mask ordinary logs.
- KV Store replication and CLI calls to the management port stay classical on 10.4 and later.
- 10.3 and 10.4 also carry OpenSSL 1.0.2 under `$SPLUNK_HOME/opt/openssl1`.
- A load balancer in front of HEC or Splunk Web decides that hop. See [nginx.md](nginx.md), [haproxy.md](haproxy.md) and [aws.md](aws.md).
- Logs are the payload. Tokens, session IDs and personal data in events sit in a recorded classical session for as long as the recording is kept.

## Sources

- https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.6/secure-splunk-platform-communications-with-transport-layer-security-certificates/post-quantum-cryptography-support-in-splunk-enterprise-10.4
- https://help.splunk.com/en/splunk-enterprise/administer/manage-users-and-security/10.4/secure-splunk-platform-communications-with-transport-layer-security-certificates/configure-tls-protocol-version-support-for-secure-connections-between-splunk-platform-instances
- https://help.splunk.com/en/data-management/splunk-enterprise-admin-manual/10.6/configuration-file-reference/10.6.0-configuration-file-reference/server.conf
- https://advisory.splunk.com/advisories/SVD-2026-1104
- https://advisory.splunk.com/advisories/SVD-2026-1105
- https://help.splunk.com/en/splunk-observability-cloud/reference/splunk-observability-cloud-domain-transition-guide
- https://help.splunk.com/en/splunk-cloud-platform/get-started/get-data-in/10.5.2605/configure-event-processing/anonymize-data
- https://www.cisco.com/c/en/us/support/docs/observability/splunk-platform/splunk-cloud/0/SPLK044683-hec-endpoint-and-test-hec.html
