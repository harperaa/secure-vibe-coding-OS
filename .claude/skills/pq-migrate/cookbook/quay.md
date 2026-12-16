# Quay: quay.io and self-hosted Quay

As of: 2026-12-08
Bucket: key-exchange

quay.io's registry host refused a hybrid-only offer on 8 December 2026, and its layer CDN hosts were mixed. Owner Red Hat. Self-hosted Quay terminates TLS in nginx on a UBI 9 image. UBI 9's default crypto policy leaves ML-KEM out, so Quay stays classical until `SSL_ECDH_CURVES` lists the hybrid. That setting exists from Quay v5.0.0.

## Detect

- `quay.io/` in `image:` and `FROM` lines, `registry.redhat.io/`, `registry.access.redhat.com/`.
- Self-hosted: `quay.io/projectquay/quay`, `registry.redhat.io/quay/quay-rhel9`, `kind: QuayRegistry`, a Quay `config.yaml` with `SERVER_HOSTNAME` or `SSL_PROTOCOLS`.

## Check

```bash
openssl s_client -connect quay.io:443 -servername quay.io -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
grep -nE 'SSL_ECDH_CURVES|SSL_PROTOCOLS|SSL_CIPHERS|SERVER_HOSTNAME' config.yaml
podman exec <quay-container> nginx -V 2>&1 | grep -i openssl          # 3.5+ is needed for the hybrid
podman exec <quay-container> update-crypto-policies --show             # DEFAULT on UBI 9 = no ML-KEM
kubectl get quayregistry -A -o yaml | grep -nB1 -A1 'kind: tls'        # Operator: managed TLS ends at the route
```

Run both endpoint probes in [openssl.md](openssl.md#check) against your Quay host on 443 and each layer host its blobs redirect to.

- `pq`: both probes print `X25519MLKEM768`.
- `classical`: probe 1 prints `<NULL>`, Quay older than v5.0.0, or `SSL_ECDH_CURVES` unset or without an ML-KEM group.
- `unknown`: host unreachable, or the local `openssl` is below 3.5.

| Host, 8 December 2026 | Result |
| --- | --- |
| `quay.io` (registry API) | `classical`, X25519. Owner Red Hat |
| `cdn.quay.io`, `cdn01.quay.io`, `cdn02.quay.io` | `pq` |
| `cdn03.quay.io` | `classical`, X25519 |
| `registry.redhat.io`, `registry.access.redhat.com` | `classical`, X25519. Owner Red Hat |

Every quay.io pull starts at `quay.io`, so pulls from quay.io are classical whatever layer host follows.

## Fix

1. `remote` Upgrade self-hosted Quay to v5.0.0 or later. Rollback: the previous image tag, after a database backup.
2. `local` In Quay's `config.yaml`, show the diff, then restart Quay:
   ```yaml
   SSL_ECDH_CURVES:
     - X25519MLKEM768
     - X25519
     - prime256v1
   ```
   Rollback: delete the key and restart.
3. `remote` Before v5.0.0, terminate TLS in front of Quay with a proxy that passes, see [nginx.md](nginx.md) or [haproxy.md](haproxy.md) `[inferred]`. Rollback: point DNS back at Quay.
4. `remote` quay.io and registry.redhat.io: owner Red Hat. Mirror images you pull often into a registry that passes `[inferred]`.

## Verify

Rerun both endpoint probes against the Quay host after the restart.

## Quiet failures

- On OpenShift with managed TLS, the router terminates TLS. The router decides, not `SSL_ECDH_CURVES` `[inferred]`.
- A group name the image's OpenSSL does not know stops nginx at startup `[inferred]`.
- Quay's own outbound calls (mirroring, Clair, storage) follow the image's crypto policy and stay classical on DEFAULT `[inferred]`. See [os-defaults.md](os-defaults.md).

## Sources

- https://github.com/quay/quay/pull/6554
- https://github.com/quay/quay/blob/v5.0.0/util/config/schema.py
- https://github.com/quay/quay/blob/v3.18.4/util/config/schema.py
- https://github.com/quay/quay/blob/master/conf/nginx/nginx.conf.jnj
- https://github.com/quay/quay/blob/master/Dockerfile
- https://github.com/quay/quay/releases/tag/v5.0.0
- https://access.redhat.com/security/pqc/rhel
