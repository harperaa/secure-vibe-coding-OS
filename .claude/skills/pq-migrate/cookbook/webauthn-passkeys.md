# Passkeys, WebAuthn

As of: 2026-12-07
Bucket: auth-cert

Nearly all passkeys sign with ES256. ML-DSA has COSE identifiers through RFC 9964, and 1Password ships ML-DSA passkeys from 8.12.44. Platform support is thin: Apple Passwords in Safari 27 still returns ES256 when a site asks for ML-DSA only.

A passkey signature is checked at login time, so it is not exposed to recorded-traffic attacks. The work for a relying party is to accept the new algorithm so upgraded authenticators can use it.

## Detect

- `pubKeyCredParams`, `@simplewebauthn`, `webauthn` or `fido2` in code.

## Check

```bash
grep -rnE 'pubKeyCredParams|supportedAlgorithmIDs|alg: *-?[0-9]+' . -I | grep -vE 'node_modules|\.md:' | cut -d: -f1,2
```

- `classical`: the relying party lists only `-7` (ES256), `-8` (EdDSA) or `-257` (RS256).
- `pq`: it also lists `-48`, `-49` or `-50` (ML-DSA-44, ML-DSA-65, ML-DSA-87), and the server library can verify them.

## Fix

1. `local` Add the ML-DSA identifiers to `pubKeyCredParams`, ahead of ES256, and keep ES256 so existing authenticators still work. Show the diff.
2. `local` Confirm that the server-side WebAuthn library verifies ML-DSA attestations and assertions. Upgrade it if not.
3. Leave existing ES256 credentials in place. Offer users a new passkey when their authenticator supports ML-DSA.

## Verify

Register and sign in with an authenticator that supports ML-DSA, then check that the stored credential's algorithm is one of the ML-DSA identifiers. Sign in with an ES256 passkey to confirm nothing regressed.

## Quiet failures

- Requesting ML-DSA only. Most authenticators cannot comply and registration fails.
- A credential table with a column sized for a 64-byte signature or a 65-byte key. ML-DSA keys and signatures are kilobytes.

## Sources

- https://www.corbado.com/blog/are-passkeys-quantum-safe
- https://datatracker.ietf.org/doc/rfc9964/history/
