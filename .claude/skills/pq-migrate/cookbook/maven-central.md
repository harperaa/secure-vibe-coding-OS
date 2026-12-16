# Maven Central and Gradle: Maven, Gradle, sbt, Ivy, settings.xml mirrors, Plugin Portal

As of: 2026-12-13
Bucket: key-exchange

Maven Central and Sonatype's Central Portal negotiated `X25519MLKEM768` on 13 December 2026. Every Gradle host answered TLS 1.2 only, so the wrapper download and the Plugin Portal are `classical` with Gradle as owner. For the rest the client decides: Maven, Gradle, sbt and Ivy do TLS through the JDK that runs the build tool, and [java.md](java.md) has the version rule. A mirror in `settings.xml` re-originates TLS with its own stack. No Sonatype or Gradle statement on post-quantum transport was found.

## Detect

- `mvn`, `gradle`, `sbt` on `PATH`. `pom.xml`, `build.gradle`, `build.gradle.kts`, `settings.gradle`, `settings.gradle.kts`, `build.sbt`, `ivysettings.xml`.
- Wrappers: `distributionUrl` in `gradle/wrapper/gradle-wrapper.properties` and `.mvn/wrapper/maven-wrapper.properties`.
- What picks the build JVM: `JAVA_HOME`, `gradle/gradle-daemon-jvm.properties`, `org.gradle.java.home`, `.mvn/jvm.config`, `MAVEN_OPTS`, `.sbtopts`, `.jvmopts`, `.sdkmanrc`.
- Mirrors and extra repositories: `<mirror>`, `<mirrorOf>` and `<proxy>` in `~/.m2/settings.xml`, `repositories { maven { url ... } }`, `pluginManagement`, `init.gradle`, `~/.sbt/repositories`.
- Publishing: `maven-gpg-plugin`, the Gradle `signing` plugin, `central-publishing-maven-plugin`. Report `<server>` ids and `ORG_GRADLE_PROJECT_*` names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later, for every repository and mirror host found.

```bash
mvn -v | grep -E 'Apache Maven|Java version'               # the JDK that runs Maven. 25.0.5+ or 27+ = sends the hybrid
gradle --version 2>/dev/null | grep -E 'Gradle|JVM'       # never ./gradlew in Check: it runs a repo script and may download a distribution
java -version 2>&1 | head -1                               # sbt and Ivy use the java from JAVA_HOME or PATH
grep -nE 'toolchainVersion|distributionUrl' gradle/gradle-daemon-jvm.properties gradle/wrapper/gradle-wrapper.properties .mvn/wrapper/maven-wrapper.properties 2>/dev/null
grep -rnE 'jdk\.tls\.namedGroups|https\.protocols|jdk\.tls\.client\.protocols' .mvn gradle.properties ~/.gradle/gradle.properties .sbtopts .jvmopts 2>/dev/null
grep -oE '<url>https?://[^<]+' ~/.m2/settings.xml .mvn/settings.xml 2>/dev/null | sed -E 's#//[^/@]*@#//#; s#(https?://[^/]+).*#\1#' | sort -u   # mirror hosts only
grep -rnE 'url.*https?://|gradlePluginPortal\(\)|jitpack\.io' --include='*.gradle' --include='*.gradle.kts' . | cut -d: -f1,2
```

Run `./gradlew --version` only when the distribution is already in `~/.gradle/wrapper/dists`. Otherwise it downloads it. Use `gradle --version` or read the properties file.

| Host, both probes, 13 December 2026 | Status |
| --- | --- |
| `repo1.maven.org`, `repo.maven.apache.org`, `maven-central.storage-download.googleapis.com` | `pq`. |
| `central.sonatype.com`, `ossrh-staging-api.central.sonatype.com`, `s01.oss.sonatype.org`, `oss.sonatype.org`, `search.maven.org` | `pq`. |
| `services.gradle.org`, `downloads.gradle.org`, `plugins.gradle.org`, `plugins-artifacts.gradle.org`, `repo.gradle.org` | `classical`. TLS 1.2 only, X25519. A TLS 1.3 offer gets a protocol version alert. Owner Gradle. |
| `github.com` (wrapper downloads redirect here from `services.gradle.org`), `maven.pkg.github.com` | `classical`. Owner GitHub, see [github.md](github.md). The last hop, `release-assets.githubusercontent.com`, is `pq`. |
| `maven.google.com`, `dl.google.com`, `repo.scala-sbt.org`, `repo.typesafe.com`, `repo.clojars.org`, `packages.confluent.io`, `us-maven.pkg.dev`, `api.foojay.io`, `dlcdn.apache.org` | `pq`. |
| `jitpack.io`, `repo.spring.io`, `repo.jenkins-ci.org`, `maven.aliyun.com` | `classical`. TLS 1.2 only. Owner the operator. |
| `repository.apache.org`, `archive.apache.org`, `downloads.apache.org`, `pkgs.dev.azure.com` | `classical`. TLS 1.3, hybrid-only offer refused. Owner the operator. |
| Your Nexus or Artifactory host | `unknown` until the wire check runs on your host. |

| Client | TLS it uses | Sends the hybrid first |
| --- | --- | --- |
| Maven 3.9 and 4, Maven Wrapper | JSSE in the JDK that `mvn -v` prints | JDK 25.0.5+ or JDK 27+, see [java.md](java.md). JDK 21, JDK 26 and 25.0.4 or earlier are classical. |
| Gradle | JSSE in the daemon JVM. The wrapper download runs on the launcher JVM | The same JDK rule. Gradle runs on JDK 25 from 9.1.0 and on JDK 27 from 9.8.0, so Gradle 9.0 and older cannot reach a hybrid JDK. |
| sbt, Ivy, Coursier on the JVM | JSSE in the `java` they start with | The same JDK rule. |
| Native launchers built with GraalVM, such as Coursier `cs` | A TLS stack compiled into the binary `[inferred]` | `unknown`. The installed JDK does not decide it. |

- `pq`: the build JVM passes the rule, no named-groups or protocol override is set, and every repository host in use passes the endpoint check. Prove the JDK with the client check in [java.md](java.md#verify).
- `classical`: an older build JVM, an override without the hybrid, or a host that refuses it.
- Maven and Gradle cannot print an echo page. Use the JDK rule.

## Fix

1. `local` Run the build tool on JDK 25.0.5 or later, or JDK 27: the CI `java-version`, the build image, `.sdkmanrc`. The compile target can stay lower with `--release` or a toolchain. Show the diff.
2. `local` Gradle: raise the wrapper to 9.1.0 or later, then set `toolchainVersion=25` in `gradle/gradle-daemon-jvm.properties`, which the `updateDaemonJvm` task writes. The JDK 25 it finds must be 25.0.5 or later. Show the diff.
3. `local` Remove `-Djdk.tls.namedGroups=...`, `-Dhttps.protocols=TLSv1.2` and `-Djdk.tls.client.protocols=TLSv1.2` from `MAVEN_OPTS`, `.mvn/jvm.config`, `gradle.properties` and `.sbtopts`. They pin a classical list or TLS 1.2 `[inferred]`.
4. Gradle hosts: record as `classical`, owner `vendor`, with the protocol version alert as evidence. `local` workaround: point `distributionUrl` at a mirror you run that passes the endpoint check and keep `distributionSha256Sum`. List your mirror or `mavenCentral()` before `gradlePluginPortal()` under `pluginManagement { repositories { ... } }` `[inferred]`. Publishing to the Plugin Portal has no workaround.
5. `remote` A Nexus or Artifactory you run that refuses the hybrid: fix the TLS front it sits behind, see [nginx.md](nginx.md) or [haproxy.md](haproxy.md). Rollback: the previous proxy config. A hosted repository is the vendor's to fix.
6. Signing is not this bucket. Central requires an OpenPGP signature for published files. That is signing, not transport. See [gpg.md](gpg.md) fix 3 and [watchlist.md](watchlist.md).

## Verify

Rerun the `mvn -v` and `--version` lines in CI and inside the build image. Rerun the endpoint check for each repository and mirror host. Stop old daemons first with `./gradlew --stop`.

## Quiet failures

- The compile toolchain is not the build JVM. `languageVersion = 27` changes what compiles the code, not what downloads it.
- IDEs run Gradle and Maven on the JDK set in the IDE, often a bundled runtime `[inferred]`.
- A running Gradle daemon keeps its old JVM until it stops.
- `<mirrorOf>*</mirrorOf>` sends every request to the mirror. Central's result no longer applies.
- Parent POMs and plugins declare repositories you did not list. Each one is a host to check.
- `maven:*-21` and `gradle:jdk21` images stay classical while the laptop passes.
- Gradle's JDK auto-provisioning asks `api.foojay.io` and then downloads from a JDK vendor's host. Check that host too.
- Central's key servers `keyserver.ubuntu.com` and `pgp.mit.edu` refuse the hybrid. `keys.openpgp.org` accepts it. They carry public keys only.

## Sources

- https://docs.gradle.org/current/userguide/compatibility.html
- https://docs.gradle.org/current/userguide/gradle_daemon.html
- https://docs.gradle.org/current/userguide/gradle_wrapper.html
- https://docs.gradle.org/current/userguide/command_line_interface.html
- https://services.gradle.org/versions/current
- https://maven.apache.org/guides/mini/guide-resolver-transport.html
- https://central.sonatype.org/publish/requirements/gpg/
