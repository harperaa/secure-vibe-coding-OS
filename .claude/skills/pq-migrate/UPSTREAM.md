# Upstream

- Source: https://github.com/disler/post-quantum-cryptography-migrator
- Commit: `9236dc11456f13b3392793523f11b7da3cb77d6c` (2026-12-13)
- Vendored: 2026-12-15
- License: MIT (`LICENSE`, copied unchanged)

The first commit of this folder is the upstream files unmodified, so `git diff` against it shows every local change. To update, re-review the new upstream commit file by file before copying (see "Review" below), then re-apply these changes.

## Copied

From `.claude/skills/pq-migrate/`: `SKILL.md`, `signals.tsv`, `scripts/detect.sh`, `cookbook/` (197 files). From the repo root: `LICENSE`.

## Not copied, and why

| Path | Reason |
| --- | --- |
| `.claude/skills/pq-migrate/explainer/` | Marketing-style HTML page. Some claims (weaknesses in P-256 and X25519 found by AI labs) are not supported by primary sources; it also embeds third-party trademarks. `docs/security/POST-QUANTUM.md` replaces it. |
| `harness_engineering/` | Test harness that sends tool calls and repo content to OpenRouter (a third party). |
| `justfile`, `just/` | Task runner for the harness above. |
| `.claude/commands/prime.md`, `README.md`, `RESOURCES.md`, `images/`, `.gitignore`, `.env.sample` | Upstream project docs, images and an API-key template; not needed to run the skill. The skill is invoked as `/pq-migrate` without a command file. |

## Review

Six independent read-only reviews of every copied file (no file from the clone was executed; no `eval`; a `find` for odd file names returned nothing). Verdict: **not malicious**. No prompt injection, no hidden network calls, no download-and-run. The findings below were fixed here; "noted" items were left as-is.

### Fixed

| File | Change |
| --- | --- |
| `SKILL.md` | Adapted to this template: Scan mode (read-only) and Migrate mode (per-change confirmation, backup, re-measure); hard limits (no `ENGINEER-RUN`/`sudo`/password commands, never read secret files, `file:line`-only pattern output, network limited to handshakes and public metadata, no install/download/deploy, machine scope opt-in); site scope via `scripts/pq-check.mjs`; tracker step via `scripts/pq-status.mjs`; Explain summarizes `docs/security/POST-QUANTUM.md` instead of opening the explainer; reports go to `security_reports/pq/`; Automation contract for `/security-assessment`. |
| `scripts/detect.sh` | The machine block runs only with `--machine`, in a subshell with `cd /` and `GOTOOLCHAIN=local` (version probes cannot pick up a repo's toolchain file or download a Go toolchain). |
| `signals.tsv` | `python3 -I` (isolated: no planted `ssl.py` from the cwd); `php -i` output filtered to the OpenSSL lines; `systemctl show` output reduced to `GODEBUG=...` (Environment can hold secrets). |
| `cookbook/openssh.md` | `-o PreferredAuthentications=none` on host probes (no key offered, no login); `~/.ssh/config` fix: show, back up to `.bak-pq`, confirm, rollback; `sudo` lines marked `ENGINEER-RUN`. |
| `cookbook/github.md` | `~/.ssh/config` fix: back up, confirm, rollback. |
| `cookbook/curl-git-https.md` | Global git config change needs confirmation; rollback added. |
| `cookbook/openssl.md` | `tls.peet.ws` (third party) marked optional, ask first; link to os-defaults fix 3. |
| `cookbook/nginx.md` | Link to os-defaults fix 3. |
| `cookbook/mcp.md` | Server URLs printed with userinfo and query strings stripped. |
| `cookbook/heroku.md` | Output reduced with `sed -nE ...p` (no config values). |
| `cookbook/maven-central.md` | `./gradlew` (runs repo code, may download) replaced by `gradle --version`. |
| `cookbook/dns-dnssec.md` | Resolver change re-tagged `os`, with a backup. |
| `cookbook/postfix.md` | Back up `main.cf` first. |
| `cookbook/strongswan.md`, `cookbook/wireguard.md` | Back up and confirm; `sudo`/key lines `ENGINEER-RUN` (WireGuard: never without the `awk` filter that drops private keys). |
| `cookbook/docker.md` | Confirm before restarting the daemon. |
| `cookbook/private-pki-mtls.md` | Example key written outside the repo and encrypted (`-aes-256-cbc`). |
| `cookbook/vercel.md` | Step re-tagged `remote`, ask first. |
| `cookbook/buildkite.md` | Rollback added. |
| `cookbook/fivetran.md`, `gitlab.md`, `linkerd.md`, `cilium.md`, `elasticsearch.md` | `sudo`/password lines marked `ENGINEER-RUN`. |

### Noted, not changed

- Some cookbooks run authenticated, read-only cloud or `kubectl` calls; they only run in the `cloud accounts` scope the user picks.
- `cookbook/cursor.md` says "Cursor (now Grok Build)"; unverified.
- Cookbook Sources include third-party blogs alongside primary sources.
- Version probes of some CLIs (`flyctl`, `gcloud`, ...) may self-update or phone home.
- `cookbook/teleport.md:23` should also use `PreferredAuthentications=none`.
- Rust `cargo tree` should run with `--locked --offline`.
- `cookbook/dns-dnssec.md` uses `dnstest.dev`, a third-party test zone.
- `cookbook/llama-cpp.md` port claim not verified.
- A few Fix steps carry no change-class tag (`sigstore-cosign`, `webauthn-passkeys`, `symmetric`, `snowflake`); the SKILL rules treat untagged steps as report-only.
