# npm registry: npm, pnpm, Yarn, Corepack, .npmrc mirrors

As of: 2026-12-13
Bucket: key-exchange

The public npm registry hosts negotiated `X25519MLKEM768` on 13 December 2026, so the package manager decides the hop. npm, Yarn, Corepack and pnpm 11 and older run on Node and send what Node's bundled OpenSSL sends. pnpm 12, Bun and Deno carry their own TLS. A `registry=` line in `.npmrc` moves the hop to a mirror with its own TLS. What a recorded session exposes is the auth token and private packages. No npm or GitHub statement on post-quantum for the registry was found.

## Detect

- `npm`, `pnpm`, `yarn`, `corepack`, `bun`, `deno` on `PATH`. `"packageManager":` in `package.json`.
- Lockfiles: `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock`.
- `.npmrc` in the repo and the home directory: `registry=`, `@<scope>:registry=`, `https-proxy=`, `strict-ssl=`. Also `npmRegistryServer` in `.yarnrc.yml` and `[install] registry` in `bunfig.toml`.
- Env var names: `NPM_CONFIG_REGISTRY`, `COREPACK_NPM_REGISTRY`, `NPM_TOKEN`, `NODE_AUTH_TOKEN`. Report names only. Report `_authToken` lines by file and line.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later, for every registry host found.

```bash
npm version | grep -E "npm:|node:|openssl:"                       # the Node that runs npm. openssl 3.5+ = sends the hybrid
node -p "process.execPath + ' ' + process.versions.openssl"       # same rule for Yarn, Corepack, and pnpm 11 and older from npm
pnpm --version; yarn --version; bun --version; deno --version     # compare with the client table
sed -nE 's#^(@[^:]+:)?registry *= *https?://([^/@]*@)?([^/:]+).*#\3#p' .npmrc ~/.npmrc 2>/dev/null | sort -u   # registry hosts only, no tokens
grep -oE '"resolved": "https://[^/"]+' package-lock.json 2>/dev/null | sort | uniq -c                           # hosts the lockfile really fetches from
grep -nE 'npmRegistryServer|"packageManager"|FROM node:|node-version' .yarnrc.yml package.json Dockerfile* .github/workflows/*.yml 2>/dev/null | cut -d: -f1,2
```

| Host, both probes, 13 December 2026 | Status |
| --- | --- |
| `registry.npmjs.org`, `registry.npmjs.com`, `registry.yarnpkg.com`, `replicate.npmjs.com`, `www.npmjs.com`, `docs.npmjs.com` | `pq`. Recent: a third party saw the registry refuse the hybrid on 6 December 2026 and accept it on 8 December `[reported]`. |
| `npm.jsr.io`, `jsr.io`, `nodejs.org`, `cdn.jsdelivr.net`, `unpkg.com`, `esm.sh`, `us-npm.pkg.dev`, `npm.cloudsmith.io`, `gitlab.com` | `pq`. |
| `repo.yarnpkg.com` (Corepack downloads Yarn 2 and later from here) | `classical`. TLS 1.2 only, X25519. Owner `vendor`. |
| `npm.pkg.github.com` (GitHub Packages) | `classical`. Hybrid-only offer refused, X25519. Owner GitHub, see [github.md](github.md). |
| `pkgs.dev.azure.com` (Azure Artifacts) | `classical`. Hybrid-only offer refused, secp521r1. Owner Microsoft. |
| `registry.npmmirror.com` | `classical`. Hybrid-only offer refused, X25519. Owner the mirror operator. |
| Your Artifactory, Nexus, Verdaccio or CodeArtifact host | `unknown` until the wire check runs on your host. |

| Client | TLS it uses | Sends the hybrid first |
| --- | --- | --- |
| npm, Yarn 1 and 2+, Corepack, pnpm 11 and older installed from npm | The OpenSSL bundled in the Node that runs them | Node 22.20.0+ or 24.5.0+, see [nodejs.md](nodejs.md). npm 12 requires Node 22.22.2+, 24.15.0+ or 26+, which are all above the rule. Observed: npm 11.11.0 on Node 24.14.1 sent `X25519MLKEM768` then `X25519`. |
| pnpm 10 and 11 standalone executable | A Node embedded in the binary. The system Node does not count | pnpm 11 embeds Node 26. pnpm 10 embedded Node 20, which is classical, until a change merged on 22 October 2026 moved it to Node 24. |
| pnpm 12 (a Rust binary, stable since 26 August 2026) | rustls with `aws-lc-rs`. No Node involved | 12.27.0 (4 December 2026) and later, which lock rustls 0.23.48. 12.0.0 to 12.26.0 lock rustls 0.23.39 to 0.23.46 with default features off, the range that lists the hybrid last `[inferred]`. See [rust.md](rust.md). |
| Bun (`bun install`) | Bundled BoringSSL | 1.4.1+, see [bun.md](bun.md). |
| Deno (`deno install`, `npm:` imports) | rustls | See [deno.md](deno.md). 2.5.0 to 2.9.8 list the hybrid last. |

- `pq`: the client row passes and every registry host in use passes the endpoint check. Confirm Node clients with the [client check](openssl.md#client-check), run with the same `node`.
- `classical`: a Node below the rule, pnpm 12.0.0 to 12.26.0, or a registry host that refuses the hybrid.
- npm, pnpm and Yarn cannot print an echo page. Use the Node client check for Node clients and the version rule for pnpm 12.

## Fix

1. `local` Raise Node everywhere installs and publishes run: `.nvmrc`, `engines`, the CI `node-version` and the Dockerfile `FROM node:` line, to 24.5 or later, or 22.20 or later. Show the diff. See [nodejs.md](nodejs.md).
2. `local` pnpm 12: raise `"packageManager": "pnpm@<version>"` to 12.27.0 or later, and the version in CI. Show the diff. For Bun and Deno follow [bun.md](bun.md) and [deno.md](deno.md).
3. `remote` A mirror or proxy you run that refuses the hybrid: fix the TLS front it sits behind, see [nginx.md](nginx.md), [haproxy.md](haproxy.md) or [traefik.md](traefik.md). Rollback: the previous proxy config. A hosted mirror is the vendor's to fix.
4. `repo.yarnpkg.com`, GitHub Packages and Azure Artifacts: record as `classical`, owner `vendor`, with the refused probe as evidence. For Yarn, commit the release file and point `yarnPath` in `.yarnrc.yml` at it, so installs skip the download `[inferred]`. For the two registries, keep tokens short-lived and narrowly scoped `[inferred]`.
5. Signing is not this bucket. Registry signatures are ECDSA P-256 and provenance is Sigstore. Both are classical with npm as owner. See [watchlist.md](watchlist.md) and [sigstore-cosign.md](sigstore-cosign.md).

## Verify

Rerun the `npm version` line in CI and inside the image, not only on the laptop. Rerun the endpoint check for each registry host. Then run the [client check](openssl.md#client-check) with the deployed `node`.

## Quiet failures

- A scoped `@<scope>:registry=` line sends only that scope to another host. Project, user and global `.npmrc` files and `NPM_CONFIG_REGISTRY` all apply. Check every host.
- The lockfile's `resolved` URLs name the host tarballs come from. It can differ from `registry=`.
- `https-proxy=`, `HTTPS_PROXY` and TLS-inspecting proxies re-originate TLS. The proxy's stack decides the outer hop.
- The standalone pnpm ignores the Node on `PATH`. A good `node -v` proves nothing about it.
- `node:20` images and `node-version: 20` in CI stay classical while the laptop passes.
- `strict-ssl=false` and `registry=http://` remove certificate checks or TLS. Report them first.
- Git dependencies (`git+ssh://`, `github:`) go through Git. See [openssh.md](openssh.md) and [curl-git-https.md](curl-git-https.md).

## Sources

- https://nodejs.org/dist/index.json
- https://registry.npmjs.org/npm/latest
- https://raw.githubusercontent.com/nodejs/corepack/main/config.json
- https://pnpm.io/installation
- https://pnpm.io/blog/releases/12.0
- https://raw.githubusercontent.com/pnpm/pnpm/v12.27.0/Cargo.lock
- https://raw.githubusercontent.com/pnpm/pnpm/v12.26.0/Cargo.toml
- https://github.com/pnpm/pnpm/pull/17228
- https://github.com/pnpm/pnpm/pull/17229
- https://docs.npmjs.com/about-registry-signatures
- https://registry.npmjs.org/-/npm/v1/keys
- https://github.com/bug-ops/deps-lsp/issues/2364
