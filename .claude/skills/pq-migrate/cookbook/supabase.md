# Supabase

As of: 2026-12-08
Bucket: key-exchange

Supabase's project APIs (Data API, Auth, Storage, Realtime, Edge Functions) negotiate `X25519MLKEM768` by default on TLS 1.3. Every Postgres path refused it on 8 December 2026: direct connections, the dedicated pooler and the shared Supavisor pooler. Supabase says hybrid key exchange for Postgres is "under evaluation", with no date. Supabase owns those hops and the Edge Functions runtime, so there is no fix today. You own the client settings and which path your code takes.

## Detect

- `supabase` on `PATH`. A `supabase/config.toml`, `@supabase/supabase-js` or `supabase` in dependencies, `SUPABASE_URL`.
- Terraform: `supabase_project`, `supabase_settings`. Hosts: `<ref>.supabase.co`, `db.<ref>.supabase.co`, `aws-0-<region>.pooler.supabase.com`, `aws-1-<region>.pooler.supabase.com`, `api.supabase.com`.

## Check

Take host and port from the dashboard's Connect panel. Do not print the connection string, it holds the password.

```bash
openssl s_client -connect <ref>.supabase.co:443 -servername <ref>.supabase.co -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls postgres -connect <pooler-or-db-host>:<5432|6543> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
supabase ssl-enforcement get --project-ref <ref> --experimental   # is TLS required at all
```

| Host, measured 8 December 2026 | Status |
| --- | --- |
| `<ref>.supabase.co`, `<ref>.storage.supabase.co`, `api.supabase.com`, `supabase.com` | `pq` |
| `db.<ref>.supabase.co:5432` direct Postgres | `classical`, handshake failure |
| `db.<ref>.supabase.co:6543` dedicated pooler | `classical`, handshake failure |
| `aws-0-` and `aws-1-<region>.pooler.supabase.com`, 5432 session and 6543 transaction | `classical`, `insufficient security` alert |
| Edge Functions outbound | `classical` on 3 December. A fix was committed upstream, release not confirmed. |

## Fix

1. Postgres and poolers: no customer setting exists. Record them as `classical` with Supabase as owner. Supabase will announce a migration window before changing existing projects.
2. `remote` Make sure TLS is at least required, so nothing travels in clear text:
   ```bash
   supabase ssl-enforcement update --project-ref <ref> --enable-db-ssl-enforcement --experimental
   ```
   Rollback: the same command with `--disable-db-ssl-enforcement`. Turn off database token access first, or disabling fails.
3. `local` Clients: use `sslmode=verify-full` with the Supabase CA certificate. Prefer the HTTPS Data API over a direct Postgres connection for data that must stay secret for years `[inferred]`.

## Verify

Rerun the checks. For Edge Functions, deploy a temporary function that returns the `kex=` line from `fetch('https://www.cloudflare.com/cdn-cgi/trace')`. `kex=X25519MLKEM768` is `pq`. Delete it after.

## Quiet failures

- The API hop passing says nothing about Postgres. Server-side code that uses the connection string takes the classical path.
- JWT signing defaults to ES256. That is the `auth-cert` bucket. See [supabase-auth.md](supabase-auth.md).

## Sources

- https://supabase.com/blog/post-quantum-cryptography-and-your-supabase-project
- https://supabase.com/docs/guides/platform/ssl-enforcement
- https://supabase.com/docs/reference/cli/supabase-ssl-enforcement-update
- https://github.com/supabase/edge-runtime/issues/791
- https://supabase.com/docs/guides/deployment/terraform/reference
