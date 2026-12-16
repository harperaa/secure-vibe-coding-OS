#!/usr/bin/env bash
# pq-migrate detect. Read-only. Prints one JSON line per signal found.
# usage: detect.sh [--device] [--machine] [--repo DIR]...   default: --machine --repo "$PWD"
#   --device   print only the device line (OS, shell, support level) and exit
#
# What it does, in order:
#   1. Device line: which OS and shell this is, and whether this script covers the whole device.
#   2. Machine pass: for each program listed in ../signals.tsv, is it on PATH, and what version is it?
#      Plus a few checks that need more than that (SSH key exchange order, every openssl on PATH, ...).
#   3. Repo pass: for each file name and text pattern in ../signals.tsv, where does it appear?
# What it never does: write, install, change a setting, or print the contents of a file.
# Evidence is a version string or file:line. Key material is reported by location only.
# It opens no network connection itself. A program asked for its version may check for updates on its own.

MACHINE=0
DEVICE_ONLY=0
REPOS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --device) DEVICE_ONLY=1 ;;
    --machine) MACHINE=1 ;;
    --repo)
      [ -n "$2" ] && [ "${2#--}" = "$2" ] || { echo "--repo needs a directory" >&2; exit 2; }
      shift
      REPOS+=("$1") ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done
if [ "$MACHINE" = 0 ] && [ "${#REPOS[@]}" = 0 ]; then MACHINE=1; REPOS=("$PWD"); fi

have() { command -v "$1" >/dev/null 2>&1; }
esc() {
  printf '%s' "$1" | LC_ALL=C tr '\000-\037' ' ' | sed 's/\\/\\\\/g; s/"/\\"/g'
}
emit() {
  local evidence="${3#"${3%%[![:space:]]*}"}"
  evidence="${evidence%"${evidence##*[![:space:]]}"}"
  [ -n "$evidence" ] || return 0
  printf '{"technology":"%s","source":"%s","evidence":"%s"}\n' "$1" "$2" "$(esc "${evidence:0:260}")"
}

# ---------- device ----------
# support=full     this script covers the device
# support=partial  it runs, but part of the device is out of its reach. The line says which part.
KERNEL=$(uname -s 2>/dev/null)
case "$KERNEL" in
  Darwin) OS="macOS $(sw_vers -productVersion 2>/dev/null) $(uname -m)"; SUPPORT="full" ;;
  Linux)
    OS="Linux $( . /etc/os-release 2>/dev/null; printf '%s' "${PRETTY_NAME:-}" ) $(uname -m)"
    if grep -qi microsoft /proc/version 2>/dev/null; then SUPPORT="partial: WSL, the Windows side is not covered"; else SUPPORT="full"; fi ;;
  MINGW*|MSYS*|CYGWIN*) OS="Windows under $KERNEL"; SUPPORT="partial: Git Bash on Windows, Windows system settings are not covered" ;;
  *) OS="${KERNEL:-unknown}"; SUPPORT="partial: untested operating system" ;;
esac
# The repo pass needs these grep options. Some minimal greps lack them and would find nothing without an error.
GREP_OK=1
grep -rInHE --null -m1 --exclude-dir=.git --exclude='*.lock' -e 'pq-migrate' "$0" >/dev/null 2>&1 || GREP_OK=0
[ "$GREP_OK" = 0 ] && [ "$SUPPORT" = full ] && SUPPORT="partial: this grep lacks options the repo pattern search needs, repo patterns are not covered"
emit device machine "os=$OS; shell=bash ${BASH_VERSION%%(*}; support=$SUPPORT"
[ "$DEVICE_ONLY" = 1 ] && exit 0

# ---------- signals ----------
SKILL_DIR=$(cd "$(dirname "$0")/.." && pwd)
SIGNALS="$SKILL_DIR/signals.tsv"
[ -r "$SIGNALS" ] || { echo "signals file not found: $SIGNALS" >&2; exit 3; }
US=$(printf '\037')
rows() { # rows KIND -> technology, value, args, note joined by the unit separator, so empty fields survive
  awk -F'\t' -v k="$1" -v s="$US" '$0 !~ /^#/ && NF >= 3 && $2 == k { print $1 s $3 s $4 s $5 }' "$SIGNALS"
}

# ---------- machine ----------
if [ "$MACHINE" = 1 ]; then (
  # Run version probes from / so a repo's rust-toolchain.toml, go.mod toolchain line or
  # .mvn/jvm.config cannot make cargo, go or mvn download or run anything; no Go toolchain switch.
  cd / || exit 3
  export GOTOOLCHAIN=local
  # Programs on PATH and their versions. The first output line with a digit is the version line.
  while IFS="$US" read -r tech bin args note; do
    have "$bin" || continue
    out=$( set -f; "$bin" ${args:---version} 2>&1 </dev/null | grep -m1 '[0-9]' )
    emit "$tech" machine "$bin: ${out:-present}${note:+. $note}"
  done < <(rows bin)

  # The checks below match the `check` rows in signals.tsv.

  # SSH: the effective client key exchange order after every Include. Catches pins a file scan cannot see.
  if have ssh; then
    first=$(ssh -G pq-migrate.invalid 2>/dev/null | awk 'tolower($1)=="kexalgorithms"{split($2,a,","); print a[1]}')
    case "$first" in ""|mlkem*|sntrup*) ;; *) emit pins machine "effective SSH KexAlgorithms starts with $first (classical). Run: ssh -G <host> | grep -i kexalgorithms" ;; esac
  fi
  for f in "$HOME/.ssh/config" /etc/ssh/ssh_config /etc/ssh/ssh_config.d/* /etc/ssh/crypto/*.conf /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*; do
    [ -r "$f" ] || continue
    n=$(grep -inE '^[[:space:]]*KexAlgorithms' "$f" 2>/dev/null | cut -d: -f1 | head -3 | tr '\n' ',')
    [ -n "$n" ] && emit pins machine "KexAlgorithms in $f line ${n%,}"
  done

  # Every openssl on PATH, in PATH order. The first one is what scripts get. Each real file once: /bin often links to /usr/bin.
  seen=""
  OLDIFS=$IFS; IFS=:
  for d in $PATH; do
    IFS=$OLDIFS
    [ -x "$d/openssl" ] || continue
    rd=$(cd -P "$d" 2>/dev/null && pwd); case " $seen " in *" $rd/openssl "*) continue ;; esac
    seen="$seen $rd/openssl"
    emit openssl machine "$d/openssl: $("$d/openssl" version 2>&1 | head -1)"
  done
  IFS=$OLDIFS

  # Runtimes that carry their own TLS library.
  have node && emit nodejs machine "node $(node -v 2>&1), bundled openssl $(node -p process.versions.openssl 2>/dev/null)"
  have python3 && emit python machine "$(python3 -I -c 'import ssl,sys;print("python",sys.version.split()[0],"links",ssl.OPENSSL_VERSION)' 2>&1 | head -1)"
  if have java; then j=$(java -version 2>&1 | head -1); case "$j" in *version*) emit java machine "$j" ;; esac; fi

  # Tailscale installed as a macOS app, WireGuard config directories.
  if ! have tailscale && [ -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]; then
    emit tailscale machine "Tailscale.app $(/Applications/Tailscale.app/Contents/MacOS/Tailscale version 2>&1 | head -1)"
  fi
  for d in /etc/wireguard /opt/homebrew/etc/wireguard /usr/local/etc/wireguard; do
    [ -d "$d" ] && emit wireguard machine "config directory $d"
  done

  # curl and Git over HTTPS: the first curl on PATH and the system one. The version line names the TLS library.
  have curl && emit curl-git-https machine "$(command -v curl): $(curl --version 2>&1 | head -1)"
  [ -x /usr/bin/curl ] && [ "$(cd -P "$(dirname "$(command -v curl)")" 2>/dev/null && pwd)" != /usr/bin ] && emit curl-git-https machine "/usr/bin/curl: $(/usr/bin/curl --version 2>&1 | head -1)"
  have git && emit curl-git-https machine "$(command -v git): $(git --version 2>&1 | head -1)"

  # Operating system defaults.
  if [ "$KERNEL" = Darwin ]; then
    emit os-defaults machine "macOS $(sw_vers -productVersion 2>/dev/null), /usr/bin/python3 links $(/usr/bin/python3 -I -c 'import ssl;print(ssl.OPENSSL_VERSION)' 2>/dev/null)"
  fi
  [ -d /etc/crypto-policies ] && emit os-defaults machine "crypto-policy $(update-crypto-policies --show 2>/dev/null)"

  # Agent config files: count plain http:// URLs to other machines. The count only, never the file.
  for pair in "claude-code:$HOME/.claude.json" "codex-cli:$HOME/.codex/config.toml" "pi:$HOME/.pi/agent/models.json"; do
    tech=${pair%%:*}; f=${pair#*:}
    [ -r "$f" ] || continue
    n=$(grep -oE 'http://[^/"]+' "$f" 2>/dev/null | grep -vcE 'localhost|127\.0\.0\.1|\[::1\]')
    [ "${n:-0}" -gt 0 ] && emit "$tech" machine "$f has $n non-loopback http:// URL(s)"
  done

  # Browsers: name and version only. Versions come from the app bundle or the program, no browser is started on macOS.
  if [ "$KERNEL" = Darwin ]; then
    for app in "Google Chrome" "Microsoft Edge" "Firefox" "Safari" "Brave Browser" "Arc" "Chromium"; do
      for base in /Applications "$HOME/Applications"; do
        [ -r "$base/$app.app/Contents/Info.plist" ] || continue
        v=$(/usr/bin/defaults read "$base/$app.app/Contents/Info" CFBundleShortVersionString 2>/dev/null)
        emit browsers machine "$app ${v:-version unknown}"
        break
      done
    done
  else
    for b in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge firefox brave-browser; do
      have "$b" && emit browsers machine "$b: $("$b" --version 2>/dev/null </dev/null | head -1)"
    done
  fi

  # Git commit signing: configured or not, and the format. Never the key.
  if have git; then
    fmt=$(git config --global --get gpg.format 2>/dev/null); sk=$(git config --global --get user.signingkey 2>/dev/null)
    [ -n "$fmt$sk" ] && emit watchlist machine "git signing configured, gpg.format=${fmt:-openpgp}"
  fi
) fi

# ---------- repos ----------
# pq-migrate is pruned so a repo that carries this skill does not match the skill's own pattern list.
PRUNE='node_modules .git vendor target dist build .venv venv .next .terraform pq-migrate'
ff() { # ff DIR name... -> up to 3 matching files
  local dir="$1"; shift
  local expr="" p
  for p in "$@"; do expr="$expr -o -name $p"; done
  expr="${expr# -o }"
  local prune="" x
  for x in $PRUNE; do prune="$prune -o -name $x"; done
  prune="${prune# -o }"
  # shellcheck disable=SC2086
  ( set -f; find "$dir" -maxdepth 6 \( $prune \) -prune -o -type f \( $expr \) -print 2>/dev/null </dev/null ) | head -3 | sed 's|^\./||' | tr '\n' ' '
}
gg() { # gg DIR regex -> up to 3 file:line hits, no content
  local file match count=0
  grep -rInHE --null -m1 --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=vendor --exclude-dir=target --exclude-dir=dist \
    --exclude-dir=build --exclude-dir=venv --exclude-dir=.next --exclude-dir=.venv --exclude-dir=.terraform --exclude-dir=pq-migrate --exclude='*.lock' --exclude='*.min.js' \
    --exclude='*.map' --exclude='*.md' --exclude='*.html' --exclude='*.svg' -e "$2" "$1" 2>/dev/null </dev/null \
    | while IFS= read -r -d '' file && IFS= read -r match; do
        printf '%s:%s ' "${file#./}" "${match%%:*}"
        count=$((count + 1))
        [ "$count" -lt 3 ] || break
      done
}

result=0
for R in "${REPOS[@]}"; do
  # Search relative to the root so paths never become regular expressions or options.
  S=$(esc "repo:$R")
  (
    [ -d "$R" ] || { echo "not a directory: $R" >&2; exit 2; }
    if [ "$R" = "-" ]; then R=./-; fi
    CDPATH='' cd -- "$R" || exit 2
    while IFS="$US" read -r tech names _ note; do
      hit=$( set -f; ff . $names )
      [ -n "${hit// /}" ] && emit "$tech" "$S" "$hit${note:+ ($note)}"
    done < <(rows file)
    if [ "$GREP_OK" = 1 ]; then
      while IFS="$US" read -r tech regex _ note; do
        emit "$tech" "$S" "$(gg . "$regex")"
      done < <(rows pattern)
    fi
    # A git remote over https. Host only, never the userinfo part of the URL, which can hold a token.
    emit curl-git-https "$S" "$(git remote -v 2>/dev/null | awk '$2 ~ /^https:\/\// {u=$2; sub(/^https:\/\//,"",u); sub(/[\/?#].*$/,"",u); sub(/^.*@/,"",u); print "git remote " $1 " over https to " u; exit}')"
  ) || result=$?
done
exit "$result"
