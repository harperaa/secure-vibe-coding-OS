# nginx

As of: 2026-12-07
Bucket: key-exchange

nginx negotiates `X25519MLKEM768` by default once it is linked against OpenSSL 3.5 or later. No directive is needed unless a curve list is pinned.

## Detect

- `nginx -v`, or `ssl_protocols`, `ssl_ecdh_curve` or `ssl_certificate_key` in config files.

## Check

```bash
nginx -V 2>&1 | grep -iE 'built with OpenSSL|running with OpenSSL'   # the linked library, not the system one
nginx -T 2>/dev/null | grep -nE 'ssl_protocols|ssl_ecdh_curve'
```

- `classical`: linked OpenSSL below 3.5, or `ssl_protocols` without `TLSv1.3`, or `ssl_ecdh_curve` without an ML-KEM group.
- Then run the endpoint check in [openssl.md](openssl.md#check).

## Fix

1. `remote` Upgrade to an nginx package or image built against OpenSSL 3.5 or later, then restart.
2. `local` Config in the repo. Remove a pinned `ssl_ecdh_curve`, or set the order explicitly:
   ```nginx
   ssl_protocols TLSv1.2 TLSv1.3;          # keep 1.2 only if old clients need it
   ssl_ecdh_curve X25519MLKEM768:X25519;
   ```
3. `remote` Test with `nginx -t`, then reload.

## Verify

```bash
openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"
```

## Quiet failures

- nginx inside Kubernetes is packaged by a controller that picks the OpenSSL. See [ingress-nginx.md](ingress-nginx.md), [nginx-ingress-controller.md](nginx-ingress-controller.md) and [nginx-gateway-fabric.md](nginx-gateway-fabric.md).
- `nginx -V` shows two lines when the build library and the runtime library differ. The runtime one decides.
- A pinned `ssl_ecdh_curve X25519:P-256` copied from an old hardening guide.
- System crypto policy. On RHEL 9 and its clones nginx stays classical until `sudo update-crypto-policies --set DEFAULT:PQ` (an `os` change the engineer runs, with confirmation and rollback: [os-defaults.md](os-defaults.md) fix 3). On Amazon Linux 2023 set `ssl_ecdh_curve` explicitly.
- The hop behind nginx. `proxy_pass https://...` to a backend is a separate TLS connection. Check it too.

## Sources

- https://blog.nginx.org/blog/pqc-nginx
