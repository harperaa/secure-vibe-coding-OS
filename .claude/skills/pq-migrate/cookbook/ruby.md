# Ruby

As of: 2026-12-08
Bucket: key-exchange

Ruby has no TLS of its own. The `openssl` extension uses the OpenSSL that Ruby was compiled against, and Net::HTTP, Faraday's default adapter, Puma and most gems inherit it. Ruby sets no group list by default, so OpenSSL 3.5 or later under the interpreter means post-quantum TLS.

## Detect

- `ruby -v`, `Gemfile`, `Gemfile.lock`, `.ruby-version`, `*.gemspec`, `config.ru`.
- `FROM ruby:` lines. The tag suffix names the distro: `-trixie`, `-bookworm`, `-alpine3.24`.
- `.groups =` or `.ecdh_curves =` on an `SSLContext`, `max_version` or `ssl_version` pins.
- rbenv, asdf or mise managed Rubies under `~/.rbenv/versions`, `~/.asdf/installs/ruby`, `~/.local/share/mise/installs/ruby`.

## Check

```bash
ruby -v
ruby -ropenssl -e 'puts OpenSSL::OPENSSL_LIBRARY_VERSION, OpenSSL::VERSION'   # library 3.5+ = capable. gem 4.0+ adds groups= and SSLSocket#group
ruby -rnet/http -e 'puts Net::HTTP.get(URI("https://www.cloudflare.com/cdn-cgi/trace"))[/kex=.*/]'
bundle exec ruby -rpuma -rpuma/minissl -e 'puts Puma::MiniSSL::OPENSSL_LIBRARY_VERSION'   # the OpenSSL Puma's TLS listener loaded
grep -rnE '\.(groups|ecdh_curves)[[:space:]]*=|max_version[[:space:]]*[:=]|ssl_version[[:space:]]*[:=]' --include='*.rb' . | grep -v /vendor/
grep -rnE '^FROM .*ruby:' --include='Dockerfile*' .
```

- `pq`: the Net::HTTP one-liner prints `kex=X25519MLKEM768`. Confirm with the [client check](openssl.md#client-check): the first key share must be `X25519MLKEM768`.
- `classical`: `kex=X25519`, a library below OpenSSL 3.5 or LibreSSL, a `groups=` list without an ML-KEM group, or `max_version` capped at TLS 1.2.
- Run the checks with the Ruby that runs the app: `bundle exec` in the project, the container, the CI image.
- Official `ruby:` images build against the distro's OpenSSL. Untagged and `-trixie` tags use Debian 13 (OpenSSL 3.5). `-bookworm` tags use OpenSSL 3.0 and are classical. `-alpine3.24` and `-alpine3.25` ship OpenSSL 3.5.

## Fix

1. `local` Move `FROM ruby:*-bookworm` to the same version on `-trixie` or a current `-alpine`. Show the diff. The Rails 8 generated Dockerfile uses `ruby:<version>-slim`, which is Debian 13 for every Ruby line still published.
2. `local` rbenv and asdf build Ruby with ruby-build. It links the system OpenSSL whenever that version is in range, so Ubuntu 24.04 gives OpenSSL 3.0. Rebuild against a newer one, then reinstall gems with native extensions:
   ```bash
   RUBY_CONFIGURE_OPTS="--with-openssl-dir=<openssl-3.5-prefix>" rbenv install <version>
   RUBY_BUILD_VENDOR_OPENSSL=1 rbenv install <version>      # or let ruby-build compile its own OpenSSL
   ```
3. `local` macOS: `/usr/bin/ruby` links LibreSSL 3.3.6 and is classical. ruby-build skips LibreSSL and uses Homebrew OpenSSL or its own. Put an rbenv, asdf or Homebrew Ruby first on `PATH`. See [os-defaults.md](os-defaults.md).
4. `local` Remove `ctx.groups =` and `ctx.ecdh_curves =` lists, or start them with `X25519MLKEM768`. `groups=` is in the openssl gem 4.0.0 (Ruby 4.0). `ecdh_curves=` is the older name for the same call.
5. `remote` Servers. Puma terminates TLS with its own C extension and sets no groups on OpenSSL 1.1 or later. Thruster and kamal-proxy, used by Rails 8 and Kamal, are Go. See [go.md](go.md). Behind nginx, the server hop is nginx's. See [nginx.md](nginx.md).

## Verify

Rerun the `kex=` one-liner inside the deployed environment. For a Puma, Thruster or nginx endpoint, run `openssl s_client -connect <host>:443 -servername <host> -tls1_3 -groups X25519MLKEM768 -brief </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'`.

## Quiet failures

- Upgrading the `openssl` gem does not change the library. The gem compiles against whatever OpenSSL it finds at install time.
- A Ruby built last year keeps the OpenSSL it was built with after the system library changes.
- Gems with their own TLS ignore Ruby's OpenSSL: `typhoeus` and `ethon` use libcurl (see [curl-git-https.md](curl-git-https.md)), and `grpc` uses BoringSSL (see [grpc.md](grpc.md)).
- `pg`, `mysql2` and `redis-client` connections are separate TLS hops. See [postgresql.md](postgresql.md), [mysql.md](mysql.md) and [redis.md](redis.md).
- JRuby uses the JVM's TLS. See [java.md](java.md).

## Sources

- https://github.com/ruby/openssl/blob/master/History.md
- https://github.com/ruby/openssl/blob/master/lib/openssl/ssl.rb
- https://github.com/ruby/ruby/blob/v4.0.0/NEWS.md
- https://github.com/ruby/net-http/blob/master/lib/net/http.rb
- https://github.com/puma/puma/blob/master/ext/puma_http11/mini_ssl.c
- https://github.com/rbenv/ruby-build/blob/master/bin/ruby-build
- https://github.com/rbenv/ruby-build#custom-build-configuration
- https://github.com/asdf-vm/asdf-ruby
- https://github.com/docker-library/official-images/blob/master/library/ruby
- https://github.com/rails/rails/blob/main/railties/lib/rails/generators/rails/app/templates/Dockerfile.tt
- https://github.com/basecamp/thruster
- https://sources.debian.org/src/openssl/
- https://pkgs.alpinelinux.org/packages?name=openssl&branch=v3.24
