# Browsers: Chrome, Edge, Firefox, Safari

As of: 2026-12-08
Bucket: key-exchange

Current Chrome, Edge, Firefox and Safari are hybrid by default. An old version or a stale enterprise policy is what leaves a browser classical. Safari follows the OS, so its only fix is the OS update.

## Detect

- Chrome or Edge with a managed `PostQuantumKeyAgreementEnabled` or `PreferSlowKexAlgorithms` policy. Look at `chrome://policy` or `edge://policy`.
- Firefox enterprise policy `PostQuantumKeyAgreementEnabled`. See [os-defaults.md](os-defaults.md).
- Safari: the macOS or iOS version.

## Check

```bash
open https://www.cloudflare.com/cdn-cgi/trace                 # read kex= in each browser
sw_vers -productVersion                                       # Safari 26+ needs macOS Tahoe 26
```

- Open `https://www.cloudflare.com/cdn-cgi/trace` in each browser and read `kex=`. In Chrome or Edge, look for a stale policy at `chrome://policy` or `edge://policy`. The Firefox policy check is in [os-defaults.md](os-defaults.md#check).
- `pq`: `kex=X25519MLKEM768`. Expect it from Chrome and Edge 131+, Firefox 132+ on desktop and 145+ on Android, and Safari 26+ on macOS Tahoe 26 and iOS 26. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`. Expect it from Safari before 26, from Firefox with `PostQuantumKeyAgreementEnabled=false`, and from Chrome or Edge up to 146 with `PostQuantumKeyAgreementEnabled` turned off.
- Chrome and Edge: the `PostQuantumKeyAgreementEnabled` policy works only up to version 146. Edge 147 and later cannot turn it off.
- Chrome 146+ has `PreferSlowKexAlgorithms` (`cnsa2`), which reorders groups and does not disable the hybrid.
- Electron and Tauri webviews follow these engines. See [electron.md](electron.md) and [tauri.md](tauri.md).

## Fix

1. `local` Update Chrome or Edge to 131 or later, and Firefox to 132 or later on desktop or 145 or later on Android.
2. `remote` Chrome and Edge up to 146: remove the `PostQuantumKeyAgreementEnabled` policy that turns it off.
3. `remote` Firefox: remove the `PostQuantumKeyAgreementEnabled=false` policy. See [os-defaults.md](os-defaults.md#fix).
4. `local` Safari: update to macOS Tahoe 26 or iOS 26.

## Verify

Open `https://www.cloudflare.com/cdn-cgi/trace` in each browser and read `kex=`. Reload `chrome://policy` or `edge://policy` and confirm the policy is gone.

## Quiet failures

- `PostQuantumKeyAgreementEnabled=false` still turns the hybrid off in Firefox. In Chrome and Edge it stops working after 146, so a policy that looks set says nothing about newer versions.
- `PreferSlowKexAlgorithms` changes the group order only. It is not a way to turn the hybrid off.

## Sources

- https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/policy/resources/templates/policy_definitions/Miscellaneous/PostQuantumKeyAgreementEnabled.yaml
- https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/policy/resources/templates/policy_definitions/CryptographyCompliance/PreferSlowKexAlgorithms.yaml
- https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/postquantumkeyagreementenabled
- https://firefox-admin-docs.mozilla.org/reference/policies/postquantumkeyagreementenabled/
- https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/
- https://support.apple.com/en-us/122756
