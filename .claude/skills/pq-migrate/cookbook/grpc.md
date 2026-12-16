# gRPC

As of: 2026-12-07
Bucket: key-exchange

Most gRPC builds bundle BoringSSL and ignore the system OpenSSL, so the OpenSSL, Python and Node checks miss them. `X25519MLKEM768` is the default from gRPC 1.83.0 (22 July 2026). Earlier versions are classical.

## Detect

- Python: `grpcio` in lockfiles. Java: `io.grpc`. Rust: `tonic`. Any `*.proto` files.

## Check

```bash
python3 -c "import grpc; print(grpc.__version__)"            # 1.83.0+ passes
pip show grpcio | grep -i '^version'
grep -rnE 'io\.grpc:grpc-[a-z-]+:[0-9.]+' --include='*.gradle*' --include='pom.xml' --include='*.toml' .
openssl s_client -connect <host>:<port> -alpn h2 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"   # servers
```

- `pq`: client 1.83.0 or later and the server endpoint check names `X25519MLKEM768`.
- `classical`: below 1.83.0, or the server check fails.
- Rust `tonic` uses rustls or native TLS. Classify it with [rust.md](rust.md).
- grpc-java 1.83.0 and later get the hybrid through `grpc-netty-shaded` on any JDK `[reported]`. With plain `grpc-netty`, the JDK decides. See [java.md](java.md).
- gRPC builds linked against the system OpenSSL follow OpenSSL 3.5 or later. See [openssl.md](openssl.md).

## Fix

1. `local` Raise the pin to 1.83.0 or later in `requirements*.txt`, `pyproject.toml`, `pom.xml` or `build.gradle`. Show the diff.
2. `remote` Redeploy every service and client that links it. Both ends of a call must offer the hybrid.

## Verify

Rerun the version check in the deployed environment, then the server endpoint check with `-alpn h2`.

## Quiet failures

- A transitive pin. Another package caps `grpcio` below 1.83.0. Check the resolved version in the lockfile, not the direct requirement.
- Plain-text channels (`insecure_channel`, `usePlaintext()`) inside a service mesh. The mesh decides. See [istio.md](istio.md), [linkerd.md](linkerd.md) or [cilium.md](cilium.md).
- Load balancers in front of gRPC terminate TLS. Their cookbook decides the outer hop.

## Sources

- https://github.com/grpc/grpc/pull/42560
- https://github.com/grpc/grpc/releases/tag/v1.83.0
