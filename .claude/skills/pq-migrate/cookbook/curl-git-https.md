# curl, libcurl, Git over HTTPS

As of: 2026-12-09
Bucket: key-exchange

curl's TLS backend decides the key exchange, and so does everything built on libcurl: Git over HTTPS, Homebrew, cargo, PHP-curl and shell scripts. Tokens and source code travel over these connections. On a fully patched macOS 26 machine, `/usr/bin/curl` and Apple Git are classical because they link LibreSSL 3.3.6.

## Detect

- `curl --version` for each `curl` on `PATH`. The first line names the TLS backend.
- Use the detector’s HTTPS remote evidence for each repo. Show only the remote name and host.
- `--curves` pins in scripts and CI.

## Check

```bash
curl -s https://www.cloudflare.com/cdn-cgi/trace | grep kex=                       # pass: kex=X25519MLKEM768
for c in $(which -a curl); do echo "$c: $("$c" --version | head -1)"; done           # LibreSSL or GnuTLS = classical
otool -L "$(git --exec-path)/git-remote-https" | grep -i curl                       # macOS: which libcurl Git uses
ldd "$(git --exec-path)/git-remote-https" | grep -iE 'curl|gnutls|ssl'               # Linux
openssl s_client -connect <git-host>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"   # the server side
```

- `pq`: the client returns `kex=X25519MLKEM768`, sends `X25519MLKEM768` as its first key share in the [client check](openssl.md#client-check), and the Git host passes the endpoint check.
- `classical`: `kex=X25519`, or a LibreSSL or GnuTLS backend, or the Git host refuses the hybrid.
- Git hosts, 8 December 2026: gitlab.com and bitbucket.org accept the hybrid over HTTPS. GitLab Pages (`*.gitlab.io`) refuses it. github.com, api.github.com, codeload.github.com, ghcr.io and token.actions.githubusercontent.com refuse it, while raw, objects, release-assets and pkg-containers on githubusercontent.com accept it. Azure DevOps is classical on HTTPS and SSH. All three major hosts offer `mlkem768x25519-sha256` over SSH. See [github.md](github.md), [gitlab.md](gitlab.md) and [bitbucket.md](bitbucket.md).

## Fix

1. `local` macOS: `brew install curl`, and put `$(brew --prefix curl)/bin` before `/usr/bin` on `PATH` (the formula is keg-only). Do not edit shell profile files yourself. Print the line for the user to add. This fixes `curl`, not Git. Homebrew's `git` formula declares `uses_from_macos "curl"`, so its `git-remote-https` links Apple's `/usr/lib/libcurl.4.dylib` (LibreSSL) like Apple Git does. Confirm with the `otool` line in Check. For Git, use step 1b when the host accepts the hybrid over HTTPS, or SSH remotes (step 2) when it does not.
1b. `local` macOS, Git host accepts the hybrid over HTTPS: build Git against Homebrew curl. This is the only Git over HTTPS fix on macOS, and the only fix for hosts that serve no Git over SSH (for example a self-hosted Forgejo or Gitea with `DISABLE_SSH = true`). Git's `Makefile` reads `CURL_CONFIG` to find libcurl. Install under a prefix the user owns, never over `/usr/bin` or Homebrew's `git`.
   ```bash
   # from https://mirrors.edge.kernel.org/pub/software/scm/git/ : git-<version>.tar.xz and sha256sums.asc
   shasum -a 256 git-<version>.tar.xz          # must match the line for it in sha256sums.asc
   tar xf git-<version>.tar.xz && cd git-<version>
   make prefix="$HOME/.local/git-pq" CURL_CONFIG="$(brew --prefix curl)/bin/curl-config" \
        NO_GETTEXT=1 NO_TCLTK=1 NO_PYTHON=1 NO_PERL=1 all install
   make -C contrib/credential/osxkeychain       # only if git uses credential.helper=osxkeychain
   cp contrib/credential/osxkeychain/git-credential-osxkeychain "$HOME/.local/git-pq/libexec/git-core/"
   otool -L "$HOME/.local/git-pq/libexec/git-core/git-remote-https" | grep curl   # pass: Homebrew's libcurl, not /usr/lib
   ```
   Write the make variables out as separate words. zsh does not split an unquoted variable, so `make $FLAGS` passes them as one word and the build fails at `GIT-PERL-HEADER`. `NO_PERL=1` leaves out the Perl commands (`git svn`, `git send-email`), which HTTPS does not need. Print the line for the user to add: `export PATH="$HOME/.local/git-pq/bin:$PATH"`, placed after every other `PATH` line. This covers the key exchange only. The host's certificate signature stays classical, and no public CA issues post-quantum certificates yet. Rollback: delete the prefix and the `PATH` line.
2. `local` Repos on hosts that refuse the hybrid over HTTPS (GitHub today): switch to SSH remotes after [openssh.md](openssh.md) passes.
   ```bash
   git config --global url."git@github.com:".insteadOf https://github.com/
   ```
   This changes global git config: show the command and add it only after the user confirms. Per repo instead: `git remote set-url origin git@github.com:<owner>/<repo>.git`. Rollback: `git config --global --unset url.git@github.com:.insteadOf`.
3. `local` Debian 13: its `git` links `libcurl3t64-gnutls`, and GnuTLS has no ML-KEM group in its default `NORMAL` priority on any version. Debian's build is `[inferred]` to have none either. Use SSH remotes.
4. `local` Remove `--curves` pins that list only classical groups. `--curves` works only on OpenSSL and wolfSSL builds.
5. `local` cargo links the system libcurl for HTTPS and libssh2 for SSH Git dependencies. libssh2 has no released ML-KEM. Set `[net] git-fetch-with-cli = true` in `~/.cargo/config.toml` so cargo uses the `git` and `ssh` you just fixed.

## Verify

Rerun the `kex=` check with the `curl` now first on `PATH`, then `git ls-remote <remote>` to confirm the remote still works.

For Git over HTTPS, print the handshake libcurl actually made:

```bash
GIT_CURL_VERBOSE=1 git ls-remote <remote> 2>&1 | grep 'SSL connection using'   # pass: ... / X25519MLKEM768 / ...
```

A pass looks like `SSL connection using TLSv1.3 / TLS_AES_128_GCM_SHA256 / X25519MLKEM768 / id-ecPublicKey`. Run it in a fresh shell, so the `PATH` change applies.

Apple's libcurl (LibreSSL or Secure Transport) prints `[blank] / UNDEF` in the group field. Count that as `classical`, never as a pass.

## Quiet failures

- `PATH` order. Homebrew curl installed but `/usr/bin` first means scripts still get LibreSSL.
- Scripts and cron jobs that call `/usr/bin/curl` by full path.
- Git by full path. `/usr/bin/git` and Homebrew's `git` still link Apple's libcurl after step 1b, and shells opened before the `PATH` change still find them first.
- Windows `curl.exe` uses Schannel. See [os-defaults.md](os-defaults.md).
- The `insteadOf` rewrite moves Git traffic to SSH, so SSH must negotiate a post-quantum key exchange first. On stock macOS it does not.

## Sources

- https://gitlab.com/gnutls/gnutls/-/blob/master/lib/priority.c
- https://curl.se/libcurl/c/CURLOPT_SSL_EC_CURVES.html
- https://support.apple.com/en-us/122756
- https://packages.debian.org/trixie/git
- https://github.com/rust-lang/cargo/issues/17864
- https://blog.github.com/changelog/2026-09-22-security-improvements-for-ssh/
- https://github.com/Homebrew/homebrew-core/blob/HEAD/Formula/g/git.rb
- https://github.com/git/git/blob/master/Makefile
- https://mirrors.edge.kernel.org/pub/software/scm/git/
- https://zsh.sourceforge.io/Doc/Release/Options.html#index-SH_005fWORD_005fSPLIT
