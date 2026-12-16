# Envoy

As of: 2026-12-08
Bucket: key-exchange

Envoy terminates and originates TLS with BoringSSL. From v1.40.0 the default groups for downstream and upstream TLS are `X25519MLKEM768:X25519:P-256`, so an Envoy with no `ecdh_curves` offers the hybrid. Releases 1.33.0 to 1.39.x can use the hybrid only when `ecdh_curves` lists it, and 1.32 and older cannot. A pinned `ecdh_curves` without the hybrid, or the runtime flag `envoy.reloadable_features.pqc_default_ecdh_curves` set to `false`, keeps any version classical.

## Detect

- `envoy --version`, `envoy.yaml`, `FROM envoyproxy/envoy`, `image: envoyproxy/envoy`, `ecdh_curves`, `tls_params`, `compliance_policies`, `pqc_default_ecdh_curves`.
- Products that run Envoy for you decide its version and curves. See [envoy-gateway.md](envoy-gateway.md) and [istio.md](istio.md). For Contour, Emissary or Gloo, check the Envoy version their image ships.

## Check

```bash
envoy --version                                                          # 1.40.0+ = hybrid by default
grep -rnE 'ecdh_curves|pqc_default_ecdh_curves|compliance_policies' --include='*.yaml' --include='*.yml' --include='*.json' .
curl -s http://<admin>/server_info | grep -m1 '"version"'                # running build, e.g. .../1.40.2/Clean/RELEASE/BoringSSL
curl -s http://<admin>/config_dump | grep -n -A4 'ecdh_curves'           # nothing = the version's defaults
curl -s http://<admin>/runtime | grep -n pqc_default_ecdh_curves         # "false" = hybrid turned off
curl -s http://<admin>/stats | grep -E '\.ssl\.curves\.'                 # groups real connections used
```

`<admin>` is `admin.address` from the bootstrap, often loopback only, so run those lines on the host or in the pod. Then run both endpoint probes in [openssl.md](openssl.md#check) against each TLS listener.

- `pq`: both probes print `X25519MLKEM768`. For upstream TLS, `cluster.<name>.ssl.curves.X25519MLKEM768` is above zero and growing.
- `classical`: 1.39 or older with no `ecdh_curves`, a list without `X25519MLKEM768`, the runtime flag at `false`, or `compliance_policies: FIPS_202205`, which allows only P-256 and P-384. Counters only under `ssl.curves.X25519` or `ssl.curves.P-256`.
- `unknown`: admin address unreachable, host unreachable, or local `openssl` below 3.5.

| Version | Groups |
| --- | --- |
| 1.32 and older | BoringSSL knows only the obsolete `X25519Kyber768Draft00`. Classical |
| 1.33.0 to 1.39.x | `X25519MLKEM768` accepted in `ecdh_curves`. Default `X25519:P-256`. FIPS builds `P-256` |
| 1.40.0 and later | Default `X25519MLKEM768:X25519:P-256`, FIPS builds `X25519MLKEM768:P-256`, both directions |

## Fix

1. `remote` Upgrade to the latest 1.40 patch (v1.40.2 on 27 October 2026). The 1.37 to 1.39 lines still get patches but keep the classical default. Rollback: the previous image tag or binary.
2. `local` On 1.33 to 1.39, list the hybrid in every TLS context, under both `DownstreamTlsContext` and `UpstreamTlsContext`. Show the diff.
   ```yaml
   common_tls_context:
     tls_params:
       ecdh_curves: ["X25519MLKEM768", "X25519", "P-256"]
   ```
3. `local` Remove `pqc_default_ecdh_curves: false` from runtime layers and any `ecdh_curves` list without the hybrid.
4. `remote` Roll the config out with a hot restart or your xDS server. Rollback: push the previous config.

## Verify

Rerun both endpoint probes, then read `/stats` twice a minute apart. `ssl.curves.X25519MLKEM768` must grow on each listener and cluster that carries TLS.

## Quiet failures

- Each TLS context is separate. A list on one filter chain or cluster does not cover the others. A per-certificate `tls_params` overrides the context one.
- `compliance_policies` are applied last and override `ecdh_curves`. `CNSA2_202603` allows only pure ML-KEM-1024, which most clients cannot offer.
- On 1.32 and older the name `X25519MLKEM768` is unknown to BoringSSL and the TLS context fails to load `[inferred]`.
- Builds linked to OpenSSL, such as ppc64le, follow that OpenSSL. HTTP/3 listeners are a separate handshake, see the QUIC variant in [openssl.md](openssl.md#check).

## Sources

- https://github.com/envoyproxy/envoy/releases/tag/v1.40.0
- https://github.com/envoyproxy/envoy/pull/47225
- https://github.com/envoyproxy/envoy/blob/v1.40.0/source/common/tls/server_context_config_impl.cc
- https://github.com/envoyproxy/envoy/blob/v1.39.0/source/common/tls/server_context_config_impl.cc
- https://github.com/envoyproxy/envoy/blob/v1.33.0/bazel/repository_locations.bzl
- https://github.com/google/boringssl/blob/58f3bc83230d2958bb9710bc910972c4f5d382dc/ssl/ssl_key_share.cc
- https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/security/ssl
- https://www.envoyproxy.io/docs/envoy/latest/api-v3/extensions/transport_sockets/tls/v3/common.proto
- https://www.envoyproxy.io/docs/envoy/latest/configuration/listeners/stats
- https://github.com/envoyproxy/envoy/releases/tag/v1.40.2
