# Keycloak

As of: 2026-12-08
Bucket: key-exchange

Keycloak is self-hosted, so you own every part of it. Its own TLS comes from the JDK, and the official image ships OpenJDK 21, which has no hybrid key exchange. No released version can sign with ML-DSA. The latest release is 26.8.2 (5 November 2026). ML-DSA keys, token signing and passkeys are being built for Keycloak 27.

## Detect

- Images and charts: `quay.io/keycloak/keycloak`, `bitnami/keycloak`, `keycloakx` Helm chart, operator `kind: Keycloak`
- npm `keycloak-js`, `keycloak-connect`, `@keycloak/keycloak-admin-client`. PyPI `python-keycloak`. Go `github.com/Nerzal/gocloak`. Java `org.keycloak:*`. .NET `Keycloak.AuthServices.Authentication`. Ruby `omniauth-keycloak`. PHP `stevenmaguire/oauth2-keycloak`
- Env var names: `KC_HOSTNAME`, `KC_HTTPS_CERTIFICATE_FILE`, `KC_HTTP_ENABLED`, `KC_PROXY_HEADERS`, `KC_DB_URL`. Paths: `/realms/<realm>/protocol/openid-connect/`
- Terraform: `keycloak_realm`, `keycloak_openid_client`, `keycloak_saml_client`, `keycloak_realm_keystore_rsa`

## Check

```bash
docker exec <container> /opt/keycloak/bin/kc.sh --version 2>/dev/null | head -3   # Keycloak and JVM version
docker exec <container> java -version 2>&1 | head -1                              # or `java -version` on the host for ZIP installs
openssl s_client -connect <kc-host>:443 -servername <kc-host> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'group: X25519MLKEM768'   # no output = classical
curl -s https://<kc-host>/realms/<realm>/.well-known/openid-configuration | grep -oE '"id_token_signing_alg_values_supported" *: *\[[^]]*\]'
curl -s https://<kc-host>/realms/<realm>/protocol/openid-connect/certs | grep -oE '"(kty|alg|use)" *: *"[^"]+"' | sort | uniq -c   # active realm keys
curl -s https://<kc-host>/realms/<realm>/protocol/saml/descriptor | tr -d '\n\r ' | grep -oE 'X509Certificate>[^<]+' | head -1 | cut -d'>' -f2 | base64 -d | openssl x509 -inform DER -noout -text | grep -E 'Public Key Algorithm|Public-Key'
```

Method: [openssl.md](openssl.md#check). Find out who terminates TLS first: Keycloak, an ingress, a proxy or a CDN.

- `pq` hop: the group line prints for the public host. Owner `you` either way.
- `classical`: no output. Keycloak itself on JDK 21, or on JDK 25 before 25.0.5, is classical. See [java.md](java.md).
- Realm keys: `RSA`, `EC` and `OKP` keys are `classical`. A key with `kty` `AKP` and `alg` `ML-DSA-*` is post-quantum. No release produces one yet.

## Fix

1. `remote` Terminate TLS at a proxy that offers the hybrid: [nginx.md](nginx.md), [haproxy.md](haproxy.md), [caddy.md](caddy.md), [traefik.md](traefik.md) or your Kubernetes ingress: [ingress-nginx.md](ingress-nginx.md), [nginx-ingress-controller.md](nginx-ingress-controller.md), [nginx-gateway-fabric.md](nginx-gateway-fabric.md), [envoy-gateway.md](envoy-gateway.md) or [istio.md](istio.md). Set `KC_PROXY_HEADERS` to match. Rollback: point DNS or the ingress back at Keycloak.
2. `remote` If Keycloak serves TLS itself, run it on OpenJDK 25.0.5.1 or later in a custom image. Keycloak supports 17, 21 and 25 and recommends 25. FIPS mode stays on 21 for now. Rollback: the previous image tag.
3. `key` Do not move realm keys from RSA to `ES256` or `EdDSA` for quantum reasons. Neither is post-quantum. If you rotate, add an `rsa-generated` key at 3072 bits next to the old one, make it active, set the old one passive, then remove it after tokens expire `[inferred]`.
   ```bash
   kcadm.sh create components -r <realm> -s name=rsa-3072 -s providerId=rsa-generated -s providerType=org.keycloak.keys.KeyProvider -s 'config.keySize=["3072"]' -s 'config.priority=["200"]'
   ```
   Rollback: set the new component's `active` to false.
4. `local` Make every client verify by `kid` from the realm JWKS with the `alg` list in config, ready for ML-DSA. See [jwt-jose.md](jwt-jose.md#fix).
5. `remote` When Keycloak 27 ships, upgrade, then add an ML-DSA realm key next to RSA and move clients one at a time. Rollback: restore the database backup taken before the upgrade and the previous image.

## Verify

Rerun the handshake against the public host and confirm the group line. Rerun the JWKS read after any key change.

## Quiet failures

- Hops behind the proxy are separate checks: Keycloak to the database ([postgresql.md](postgresql.md)), LDAP, and the Infinispan cluster.
- A third-party extension adds ML-DSA keys to 26.8.2 `[reported]`. It patches core, so treat it as a fork.

## Sources

- https://github.com/keycloak/keycloak/issues/43690
- https://github.com/keycloak/keycloak/issues/43691
- https://github.com/keycloak/keycloak/issues/50084
- https://www.keycloak.org/server/supported-configurations
- https://phasetwo.io/blog/keycloak-post-quantum-nsa-advisory/
- https://github.com/please-openit/post-quantum-keycloak
