# etcd

As of: 2026-12-08
Bucket: key-exchange

etcd holds every Kubernetes Secret, and its client and peer ports carry them. etcd uses Go's `crypto/tls` with no group list, so the `go` line of the release decides. 3.5.23 and later, 3.6.5 and later, and all of 3.7 declare Go 1.24 or later and offer `X25519MLKEM768`. 3.5.22, 3.6.4 and older declare `go 1.23.0`, which bakes in `tlsmlkem=0`. No etcd flag sets the groups yet.

## Detect

- `etcd --version`, `etcdctl version`, `/etc/kubernetes/manifests/etcd.yaml`, `/etc/kubernetes/pki/etcd/`.
- Images `registry.k8s.io/etcd`, `quay.io/coreos/etcd`, `gcr.io/etcd-development/etcd`. Flags or env `--listen-client-urls`, `--peer-cert-file`, `ETCD_CIPHER_SUITES`.
- Kubeadm `etcd.local.imageTag` or `etcd.external.endpoints` in a `ClusterConfiguration`.

## Check

```bash
etcd --version                                                     # 3.5.23+, 3.6.5+ or 3.7.x pass. Also prints the Go version
go version -m "$(command -v etcd)" | grep -c 'tlsmlkem=0'          # 0 passes
grep -nE 'image:|cipher-suites|tls-min-version|GODEBUG' /etc/kubernetes/manifests/etcd.yaml
openssl s_client -connect <member>:2379 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect <member>:2379 -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
openssl s_client -connect <member>:2380 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # peer port
```

- `pq`: both probes on 2379 and the probe on 2380 print `Negotiated TLS1.3 group: X25519MLKEM768`.
- `classical`: a version below the ones above, `tlsmlkem=0`, `<NULL>`, or `Peer Temp Key: X25519`. Owner `you`.
- `unknown`: the member is not reachable from here. On EKS, GKE and AKS etcd is run by the provider and cannot be probed. It gets no finding.
- etcd asks for a client certificate. A probe without one should still print the group before the server's alert `[inferred]`. If it does not, add `-cert` and `-key` from a client certificate such as `/etc/kubernetes/pki/etcd/healthcheck-client.crt`. Never print the key.

| Kubernetes (kubeadm, latest patch) | Default etcd |
| --- | --- |
| v1.33 | 3.5.24, passes |
| v1.34, v1.35, v1.36 | 3.6.5, 3.6.6, 3.6.8, pass |
| v1.37 | 3.7.0, passes |

A cluster installed on an older patch keeps its older etcd image until `kubeadm upgrade apply` runs. That command upgrades etcd by default.

## Fix

1. `remote` Upgrade each member to a passing release, one at a time. Current patches on 8 December 2026: 3.7.4, 3.6.17, 3.5.36. Run `etcdctl snapshot save` first. Rollback: the previous image within the same minor, or restore the snapshot.
2. `local` kubeadm clusters: set `etcd.local.imageTag` in the `ClusterConfiguration`, or let `kubeadm upgrade apply` pick it. Show the diff.
3. `local` Remove `GODEBUG=tlsmlkem=0` from the manifest or unit file.
4. `remote` To refuse classical peers there is no setting yet. `--curve-preferences` is proposed in issue 22586 and PR 22704. Recheck before advising.

## Verify

Rerun both probes on 2379 and the probe on 2380 for every member.

## Quiet failures

- A distro package built with a new Go still reads the release's `go 1.23.0` line and keeps `tlsmlkem=0` `[inferred]`.
- The API server is etcd's client. It must be v1.33+ too, see [kubernetes.md](kubernetes.md).
- Encryption at rest of Secrets (`EncryptionConfiguration` with `aesgcm`, `aescbc` or `kms`) is a separate, symmetric question. See [symmetric.md](symmetric.md).
- etcd's own client and peer certificates come from the kubeadm CA, RSA-2048 by default. That is bucket `auth-cert`.

## Sources

- https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.5.md
- https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.6.md
- https://github.com/etcd-io/etcd/blob/v3.5.22/go.mod
- https://github.com/etcd-io/etcd/blob/v3.5.23/go.mod
- https://github.com/etcd-io/etcd/blob/v3.6.4/go.mod
- https://github.com/etcd-io/etcd/blob/v3.6.5/go.mod
- https://github.com/etcd-io/etcd/blob/v3.7.0/go.mod
- https://github.com/etcd-io/etcd/releases
- https://github.com/etcd-io/etcd/issues/22586
- https://github.com/etcd-io/etcd/pull/22704
- https://github.com/kubernetes/kubernetes/blob/release-1.37/cmd/kubeadm/app/constants/constants.go
- https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-upgrade/
- https://go.dev/doc/godebug
