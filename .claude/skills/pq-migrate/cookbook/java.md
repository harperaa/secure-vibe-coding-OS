# Java

As of: 2026-12-07
Bucket: key-exchange

JSSE offers hybrid post-quantum key exchange by default from JDK 27 (JEP 527) and from JDK 25.0.5, which backported it in October 2026. JDK 21 has no post-quantum TLS. ML-KEM and ML-DSA primitives exist from JDK 24 (JEP 496, JEP 497).

## Detect

- `java -version`, a `pom.xml`, `build.gradle` or `build.gradle.kts`, or a JDK base image.

## Check

```bash
java -version 2>&1 | head -1
grep -rnE 'jdk\.tls\.namedGroups|setNamedGroups' --include='*.java' --include='*.kt' --include='*.properties' --include='*.gradle*' --include='Dockerfile*' .
grep -rnE 'bcjsse|bctls|org\.bouncycastle' pom.xml build.gradle* 2>/dev/null
```

- `pq`: JDK 27 or later, or JDK 25.0.5 or later, with no `jdk.tls.namedGroups` override. Also the BouncyCastle JSSE provider configured with a hybrid group.
- `classical`: JDK 21, JDK 25.0.4 or earlier, JDK 26, or a named-groups override without an ML-KEM group.
- The bundled JDK decides for Java servers such as Kafka, Elasticsearch and OpenSearch. Check the JDK inside the image, not the one on your laptop. See [kafka.md](kafka.md) and [elasticsearch.md](elasticsearch.md).

## Fix

1. `local` Move to JDK 25.0.5 or later, or JDK 27, in the build file, CI and base image.
2. `local` If you must stay on JDK 21, add the BouncyCastle JSSE provider and enable a hybrid group there.
3. `local` Remove `-Djdk.tls.namedGroups=...` or add the hybrid group first. Setting it replaces the default list.

## Verify

Server: the endpoint check in [openssl.md](openssl.md#check). Client: request `https://www.cloudflare.com/cdn-cgi/trace` with the app's HTTP client and confirm `kex=X25519MLKEM768`. Then run the [client check](openssl.md#client-check) with the same client. The first key share must be `X25519MLKEM768`.

## Quiet failures

- Standalone Conscrypt (`conscrypt-openjdk`, `conscrypt-android`) offers `X25519MLKEM768` by default from 2.7.0 (31 August 2026), on any JDK where it is installed as the first provider. See [android.md](android.md) for the platform copy.
- App servers and frameworks that ship their own TLS: Netty with `netty-tcnative` (BoringSSL), Conscrypt on Android.
- A `java.security` file in the image that overrides named groups.

## Sources

- https://github.com/google/conscrypt/releases/tag/2.7.0
- https://openjdk.org/jeps/527
- https://builds.shipilev.net/backports-monitor/release-notes-25.0.5.html
