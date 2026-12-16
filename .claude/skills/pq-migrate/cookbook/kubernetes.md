# Kubernetes: API server, kubelet, kubectl, client-go, EKS, GKE, AKS

As of: 2026-12-08
Bucket: key-exchange

Every Secret crosses the API server connection. The API server, kubelet, kubectl and client-go use Go's `crypto/tls` with no group list set, so they offer `X25519MLKEM768` from v1.33. v1.32 is classical even on its later Go 1.24 builds, because its `go.mod` says `godebug default=go1.23`, which sets `tlsmlkem=0`. etcd is in [etcd.md](etcd.md).

## Detect

- `kubectl` on `PATH`, `~/.kube/config`, `client-certificate-data`, `/etc/kubernetes/manifests`, `/etc/kubernetes/pki`, `/var/lib/kubelet/config.yaml`, `kind: ClusterConfiguration`, `kind: KubeletConfiguration`, `--tls-curve-preferences`, `tlsCurvePreferences`, `k8s.io/client-go` in `go.mod`.
- Managed: `aws_eks_cluster`, `google_container_cluster`, `azurerm_kubernetes_cluster`, `*.eks.amazonaws.com`, `*.azmk8s.io`.

## Check

```bash
kubectl version -o json | grep -E '"gitVersion"|"goVersion"'          # client and server v1.33+ pass
go version -m "$(command -v kubectl)" | grep -c 'tlsmlkem=0'          # 0 passes
openssl s_client -connect <apiserver>:<port> -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'   # host from kubectl config view --minify
openssl s_client -connect <apiserver>:<port> -tls1_3 -groups X25519MLKEM768:X25519 </dev/null 2>&1 | grep -E 'Negotiated TLS1.3 group|Peer Temp Key'
grep -rnE 'tls-curve-preferences|tlsCurvePreferences|tlsmlkem' /etc/kubernetes/manifests /var/lib/kubelet/config.yaml 2>/dev/null
openssl x509 -in /etc/kubernetes/pki/ca.crt -noout -text | grep -E 'Public Key Algorithm|Not After'
```

- `pq`: both probes print `Negotiated TLS1.3 group: X25519MLKEM768`, and the client is v1.33+ with no `tlsmlkem=0`.
- `classical`: v1.32 or older on either end, `tlsmlkem=0`, `<NULL>`, `Peer Temp Key: X25519`, or a curve list without 4588. Owner `you`, or `vendor` on a managed control plane that refuses the hybrid-only probe.
- `unknown`: endpoint private and unreachable from here, or local `openssl` below 3.5, see [openssl.md](openssl.md#check).

| Component | Post-quantum when |
| --- | --- |
| API server, scheduler, controller-manager, kubelet | v1.33+. From v1.36 `--tls-curve-preferences` and kubelet `tlsCurvePreferences` take numeric Go IDs: 4588 `X25519MLKEM768`, 29 `X25519`, 23 `P-256`. Order is ignored. Probe each kubelet on port 10250 the same way |
| kubectl | v1.33+, and only against a v1.33+ server. Early v1.32 builds on Go 1.23 offered only the draft `X25519Kyber768Draft00`, which current peers refuse |
| client-go in your code | Your binary's own `go.mod` decides. See [go.md](go.md) |
| `registry.k8s.io`, `dl.k8s.io`, `pkgs.k8s.io` | `pq`, both probes, 8 December 2026. Redirect targets `cdn.registry.k8s.io`, `us-east5-docker.pkg.dev` and `prod-cdn.packages.k8s.io` too |
| EKS | No AWS statement for the cluster endpoint, so probe it. `eks.us-east-1.amazonaws.com` (the EKS API) refused the hybrid on 8 December 2026, owner `vendor`. ECR: [aws.md](aws.md) |
| GKE | No Google statement for the cluster endpoint, so probe it. `container.googleapis.com` passed both probes on 8 December 2026. Artifact Registry: [gcp.md](gcp.md) |
| AKS | Microsoft says the AKS API server supports the hybrid. kubelet, containerd and add-ons offer it from 30 April 2027, or from Kubernetes 1.38 on AKS. ACR: [azure.md](azure.md) |

Certificates and tokens (bucket `auth-cert`): kubeadm's cluster CA defaults to RSA-2048 and allows only RSA and ECDSA through v1.37. Kubelet certificate requests default to ECDSA P-256. v1.38 (release set for 16 December 2026, rc.0 out 4 December) adds beta gates `ServiceAccountTokenMLDSA` and `CertificateSigningRequestMLDSA`, and kubeadm `encryptionAlgorithm: ML-DSA-65` for new clusters only. kubeadm warns the API server and etcd may not support it yet.

## Fix

1. `local` kubectl v1.33 or later, within one minor of the server. Show the diff where it is pinned (Dockerfile, CI, tool versions file).
2. `remote` Self-managed: `kubeadm upgrade apply v1.33.x` or later, one minor at a time, after `etcdctl snapshot save`. kubeadm rolls back a failed upgrade from `/etc/kubernetes/tmp`. After a finished upgrade the rollback is restoring that snapshot on the old version.
3. `remote` Managed: `aws eks update-cluster-version --name <c> --kubernetes-version 1.33`, `gcloud container clusters upgrade <c> --master --cluster-version <v>`, `az aks upgrade -g <rg> -n <c> --kubernetes-version <v>`. No rollback: managed control planes cannot be downgraded. Upgrade node pools after.
4. `local` Remove `GODEBUG=tlsmlkem=0` from static Pod manifests and Deployments. To refuse classical clients on v1.36+, add `--tls-min-version=VersionTLS13 --tls-curve-preferences=4588` and kubelet `tlsCurvePreferences: [4588]`. Rollback: delete the lines and the static Pods restart.
5. `key` Cluster CA and ServiceAccount signing key: no ML-DSA before v1.38. Pilot it on a throwaway cluster only `[inferred]`.

## Verify

Rerun both probes on the API server and each kubelet, and the `tlsmlkem=0` count on every upgraded binary.

## Quiet failures

- Operators in Java, Python or .NET, and exec credential plugins (`aws eks get-token`, `gke-gcloud-auth-plugin`, `kubelogin`), are their own TLS clients. Check them with their own cookbook.
- AKS: firewalls and TLS-inspecting proxies that reset the larger ClientHello break node joins and image pulls once the hybrid turns on.
- ServiceAccount tokens federated into cloud IAM carry the cluster's classical signing key.
- The ingress, mesh and image-pull hops are separate. See [ingress-nginx.md](ingress-nginx.md), [envoy.md](envoy.md), [istio.md](istio.md), [linkerd.md](linkerd.md), [containerd.md](containerd.md), [docker.md](docker.md). ghcr.io is in [github.md](github.md).

## Sources

- https://kubernetes.io/blog/2025/07/18/pqc-in-k8s/
- https://github.com/kubernetes/kubernetes/blob/release-1.32/go.mod
- https://go.dev/doc/godebug
- https://github.com/kubernetes/kubernetes/blob/master/CHANGELOG/CHANGELOG-1.36.md
- https://github.com/kubernetes/kubernetes/blob/master/CHANGELOG/CHANGELOG-1.38.md
- https://github.com/kubernetes/kubernetes/blob/release-1.38/pkg/features/kube_features.go
- https://github.com/kubernetes/kubernetes/blob/release-1.37/cmd/kubeadm/app/apis/kubeadm/v1beta4/types.go
- https://github.com/kubernetes/sig-release/blob/master/releases/release-1.38/README.md
- https://github.com/Azure/AKS/issues/6087
- https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-upgrade/
