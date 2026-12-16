# Hetzner: Cloud API, Robot, Object Storage, Storage Box, load balancers

As of: 2026-12-13
Bucket: key-exchange

The Cloud API, the Cloud Console and `api.hetzner.com` negotiated `X25519MLKEM768` on 13 December 2026. The Robot API, the Robot panel, the account login host and all three Object Storage locations refused a hybrid-only offer and negotiate X25519, so they are `classical` with Hetzner as owner, and no setting changes that. You control the servers themselves, TCP services on load balancers, the runtime behind `hcloud` and SDK calls, and what you encrypt before upload. No Hetzner statement on post-quantum was found.

## Detect

- `hcloud` on `PATH`. Terraform `hcloud_*` resources. Kubernetes: `hcloud-cloud-controller-manager`, the Hetzner CSI driver.
- Hosts: `api.hetzner.cloud`, `api.hetzner.com`, `robot-ws.your-server.de`, `*.your-objectstorage.com`, `*.your-storagebox.de`.
- SDKs: Go `github.com/hetznercloud/hcloud-go`, PyPI `hcloud`. Any S3 client or backup tool with its endpoint set to an Object Storage host.
- Env var names: `HCLOUD_TOKEN`. Report names only.

## Check

Uses the endpoint check from [openssl.md](openssl.md#check), with OpenSSL 3.5 or later, and the SSH check from [openssh.md](openssh.md#check).

```bash
grep -rnoE '[a-z0-9-]+\.your-objectstorage\.com|[a-z0-9-]+\.your-storagebox\.de|robot-ws\.your-server\.de|api\.hetzner\.(cloud|com)|hcloud_[a-z_]+' --exclude-dir=node_modules --exclude-dir=.terraform . | cut -d: -f1,3 | sort -u
hcloud version                                           # 1.72.1 has go 1.26.10 in its go.mod
go version -m "$(command -v hcloud)" | head -1           # toolchain of the installed binary, see go.md
openssl s_client -connect <location>.your-objectstorage.com:443 -servername <location>.your-objectstorage.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
openssl s_client -connect <lb-domain>:443 -servername <lb-domain> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|alert'
ssh -v -p 23 -o BatchMode=yes -o ConnectTimeout=5 <user>@<user>.your-storagebox.de exit 2>&1 | grep 'kex: algorithm'   # your own Storage Box
```

| Host or service, 13 December 2026 | Status |
| --- | --- |
| `api.hetzner.cloud`, `console.hetzner.cloud`, `api.hetzner.com`, `dns.hetzner.com` | `pq` |
| `robot-ws.your-server.de` (Robot API), `robot.hetzner.com`, `konsoleh.hetzner.com` | `classical`. Hybrid-only offer refused with a handshake failure alert. X25519. Owner Hetzner. |
| `accounts.hetzner.com` (login for every console) | `classical`, same refusal. Owner Hetzner. |
| Object Storage: `fsn1`, `nbg1` and `hel1` `.your-objectstorage.com` | `classical`, same refusal. Owner Hetzner. |
| `download.hetzner.com` | `pq` |
| `mirror.hetzner.com` | `unknown`. Not reachable from outside Hetzner's network. Run the check from a server. |
| Storage Box, `<user>.your-storagebox.de`: SFTP on 22, SSH on 23, WebDAV on 443 | `unknown` until the check runs on your box. Hosts are per customer. One third-party report says the box runs OpenSSH 9.6 and negotiates sntrup761, with no ML-KEM `[reported]`. |
| Storage Box over SMB (445) or FTP (21) | Neither check covers these. Prefer SSH on port 23 `[inferred]`. |
| Load balancers, `https` service | `unknown` until the wire check runs on your load balancer. The docs name no TLS versions and no key exchange groups. |
| Load balancers, `tcp` service | Decided by the TLS on your targets. |
| Cloud and dedicated servers | Your OS and packages. See [openssl.md](openssl.md) and [openssh.md](openssh.md). |
| `hcloud` | Go binary. 1.72.1 (3 December 2026) has `go 1.26.10` in its `go.mod`, which offers the hybrid. See [go.md](go.md). |

## Fix

1. `local` Object Storage has no fix. Record it as `classical`, owner `vendor`, with the refused probe as evidence. Encrypt sensitive objects before upload with [age.md](age.md) or [symmetric.md](symmetric.md). Backup tools that encrypt on the client, such as restic and BorgBackup with encryption on, already do this.
2. `key` The Robot API has no fix. It uses HTTP Basic Auth, so the webservice password crosses a classical handshake on every call. Record it as `classical`, owner `vendor`. Give the webservice user its own password and rotate it on a schedule `[inferred]`.
3. `remote` A load balancer that fails the check: change the service from `https` to `tcp` and terminate TLS on the targets with OpenSSL 3.5 or later. Certificates then live on the targets. Turn on proxy protocol only when every target supports it. Rollback: change the service back to `https`.
4. `os` Storage Box over SSH. The server side is Hetzner's. For the client, the engineer applies [openssh.md](openssh.md) fixes 1 to 3. A client with sntrup761 still gets a hybrid if the report above holds.
5. `os` Servers. The engineer runs this: [openssl.md](openssl.md) fixes 2 and 4, [openssh.md](openssh.md) fix 4.
6. `local` API calls from your own code use the runtime's TLS, not `hcloud`. See [go.md](go.md), [python.md](python.md), [nodejs.md](nodejs.md), [curl-git-https.md](curl-git-https.md).

## Verify

Rerun the endpoint check for each host and the `kex: algorithm` line for each Storage Box. A Storage Box passes on `mlkem768x25519-sha256` or `sntrup761x25519-sha512`.

## Quiet failures

- `api.hetzner.cloud` passing says nothing about Robot or Object Storage. A setup with cloud and dedicated servers uses both APIs.
- The Cloud Console is hybrid, but its login goes through `accounts.hetzner.com`, which is classical.
- Terraform state and backups in Object Storage cross the classical endpoint. State files hold secrets.
- An `https` load balancer service talks plain HTTP to its targets. Keep the targets on a private Network.
- Storage Box ports 22 and 23 need different public key formats, which suggests different SSH servers `[inferred]`. Check the port you use.
- Storage Box SSH keys are RSA, ECDSA and Ed25519. No post-quantum key type is listed.

## Sources

- https://docs.hetzner.cloud/reference/hetzner
- https://robot.hetzner.com/doc/webservice/en.html
- https://docs.hetzner.com/storage/object-storage/overview/
- https://docs.hetzner.com/storage/storage-box/access/access-overview/
- https://docs.hetzner.com/storage/storage-box/general/
- https://docs.hetzner.com/cloud/load-balancers/faq/
- https://docs.hetzner.com/cloud/load-balancers/overview/
- https://github.com/hetznercloud/cli/releases/tag/v1.72.1
- https://github.com/hetznercloud/cli/blob/v1.72.1/go.mod
- https://github.com/hazelnusse/infra/issues/175
