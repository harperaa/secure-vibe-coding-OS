# HAProxy

As of: 2026-12-07
Bucket: key-exchange

HAProxy supports hybrid post-quantum key exchange when it is built against a TLS library that has ML-KEM: AWS-LC, or OpenSSL 3.5 and later. The library decides more than the HAProxy version. Community 3.3 and Enterprise 3.2 bundle a capable library, and older HAProxy linked against OpenSSL 3.5 has been seen to negotiate the hybrid too `[reported]`. It needs one config line.

## Detect

- `haproxy -v`, or `ssl-default-bind-*` and `bind ... ssl` lines in `haproxy.cfg`.

## Check

```bash
haproxy -vv | grep -iE '^HAProxy version|OpenSSL|AWS-LC'
grep -nE 'ssl-default-bind-curves|ssl-default-server-curves|curves ' /etc/haproxy/haproxy.cfg
```

- `classical`: the `haproxy -vv` library line shows OpenSSL below 3.5 or another library without ML-KEM, or the curves list has no ML-KEM group.
- Then run the endpoint check in [openssl.md](openssl.md#check).

## Fix

1. `remote` Upgrade HAProxy and its TLS library.
2. `local` In the `global` section:
   ```
   ssl-default-bind-curves X25519MLKEM768:X25519:P-256
   ```
3. `local` For TLS to backends, set `ssl-default-server-curves` the same way.
4. `remote` Validate with `haproxy -c -f <file>`, then reload.

## Verify

```bash
openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"
```

## Quiet failures

- The frontend is post-quantum and the backend connection is not. `server ... ssl` lines are a second TLS hop.
- A per-`bind` `curves` option that overrides the global default.

## Sources

- https://cdn.haproxy.com/blog/how-to-enable-post-quantum-cryptography-and-tls-termination-with-haproxy
