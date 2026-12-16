# AWS: ALB, NLB, CloudFront, SDKs, KMS

As of: 2026-12-07
Bucket: key-exchange

Every change here is `remote` unless it is an edit to infrastructure code in the repo.

| Service | Post-quantum key exchange |
| --- | --- |
| ALB, NLB | Opt-in. The listener needs a `PQ` security policy. |
| CloudFront | On by default between the viewer and the edge. CloudFront does not offer ML-KEM to origins yet, so that hop stays classical. |
| KMS, Secrets Manager, ACM, Payment Cryptography, S3 endpoints | Accept hybrid ML-KEM. Your SDK must offer it. |
| API Gateway | Opt-in for REST APIs and custom domains, with a `PQ` security policy. HTTP and WebSocket APIs have none `[reported]`. |
| RDS and Aurora | Opt-in through the `ssl_groups` parameter on PostgreSQL 18 or later `[reported]`. |
| Cognito | User pools API (`cognito-idp`) and the prefix domain are classical, no setting. Custom domains run on CloudFront. See [aws-cognito.md](aws-cognito.md). |
| SES API (`email.<region>.amazonaws.com`) | Accepts hybrid ML-KEM in the 23 regions tested on 8 December 2026. Your SDK must offer it. |
| SES SMTP (`email-smtp.<region>.amazonaws.com`) | Mixed. Classical in `us-east-1`, `eu-west-2`, `us-gov-west-1` and FIPS `us-east-1` on 8 December 2026. See [amazon-ses.md](amazon-ses.md). |
| SNS | Accepted hybrid ML-KEM in the one region tested (`us-east-1`). |
| ECR (private and public) | Hybrid on the API, registry and layer hosts, measured 8 December 2026. |
| Bedrock (`bedrock-runtime`, `bedrock-agent-runtime`, `bedrock`, `bedrock-mantle`) | Hybrid on both probes on 8 December 2026 in us-east-1, us-west-2, eu-central-1 and the FIPS runtime. Your SDK must offer it. See [aws-bedrock.md](aws-bedrock.md). |
| EKS API (`eks.<region>.amazonaws.com`) | Classical, measured in `us-east-1`, owner AWS. The cluster endpoint is your kube-apiserver. See [kubernetes.md](kubernetes.md). |

## Detect

- `aws --version`, or `aws_lb_listener`, `ssl_policy`, `aws_cloudfront_distribution` in Terraform, CloudFormation or CDK.

## Check

```bash
aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerArn' --output text
aws elbv2 describe-listeners --load-balancer-arn <arn> --query 'Listeners[].[Port,Protocol,SslPolicy]' --output table
grep -rnE 'ssl_policy|SslPolicy' --include='*.tf' --include='*.yaml' --include='*.yml' --include='*.json' --include='*.ts' .
```

- `pq`: `SslPolicy` contains `PQ`.
- `classical`: any other policy on an HTTPS or TLS listener.
- `unknown`: no credentials. Say so and fall back to the infrastructure code.

## Fix

1. `local` Infrastructure code: set `ssl_policy = "ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09"`, or the `FIPS-PQ` variant. Show the diff. The user applies it.
2. `remote` Without infrastructure code:
   ```bash
   aws elbv2 modify-listener --listener-arn <arn> --ssl-policy ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09
   ```
   Rollback is the same command with the previous policy name. Record it first.
3. `remote` CloudFront: nothing for the viewer side. The connection from CloudFront to your origin stays classical until AWS adds ML-KEM there. Record it as `classical` with AWS as the owner.
4. `local` SDK clients: Rust needs the `prefer-post-quantum` feature. Python needs OpenSSL 3.5 or later under boto3, see [python.md](python.md). Java SDK v2 does not follow the JDK: it needs the AWS CRT HTTP client with `.postQuantumTlsEnabled(true)`. Other SDKs follow their runtime's TLS.
5. `key` Signing: KMS has `ML_DSA_44`, `ML_DSA_65` and `ML_DSA_87` key specs, and AWS Private CA issues ML-DSA chains. Use them for new internal signing keys.

## Verify

```bash
aws elbv2 describe-listeners --load-balancer-arn <arn> --query 'Listeners[].SslPolicy'
openssl s_client -connect <alb-dns-name>:443 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep "Negotiated TLS1.3 group"
```

## Quiet failures

- The connection from the load balancer to its targets. HTTPS target groups are a second TLS hop.
- API Gateway, App Runner, Amplify and other managed front doors each have their own policy. Check each one you use `[inferred]`.
- A listener created by the AWS Load Balancer Controller in Kubernetes. The policy lives in the `alb.ingress.kubernetes.io/ssl-policy` annotation, not in Terraform, and its default is a classical policy.

## Sources

- https://docs.aws.amazon.com/elasticloadbalancing/latest/application/describe-ssl-policies.html
- https://aws.amazon.com/security/post-quantum-cryptography/migrating-to-post-quantum-cryptography/
- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
- https://builder.aws.com/content/3DejKUc7QSvuXlC13C1rbtoMZNY
- https://aws.amazon.com/de/blogs/security/how-to-create-post-quantum-signatures-using-aws-kms-and-ml-dsa/
