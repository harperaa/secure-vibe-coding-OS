# Amazon Cognito

As of: 2026-12-08
Bucket: key-exchange

Cognito is split by host. The user pools API and the `amazoncognito.com` prefix domain negotiated classical X25519 on 8 December 2026. A custom domain runs on CloudFront, which AWS documents as post-quantum ready. Tokens are signed `RS256` with RSA 2048 and AWS has announced no ML-DSA option. Moving sign-in to a custom domain is yours to do. The rest belongs to AWS.

## Detect

- npm: `@aws-sdk/client-cognito-identity-provider`, `amazon-cognito-identity-js`, `aws-amplify`, `@aws-amplify/auth`, `aws-jwt-verify`
- PyPI `pycognito`, or `boto3` with a `cognito-idp` client. Go `github.com/aws/aws-sdk-go-v2/service/cognitoidentityprovider`. Ruby `aws-sdk-cognitoidentityprovider`. Java `software.amazon.awssdk:cognitoidentityprovider`. .NET `AWSSDK.CognitoIdentityProvider`, `Amazon.Extensions.CognitoAuthentication`
- Env var names: `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_DOMAIN`. Hosts: `cognito-idp.<region>.amazonaws.com`, `<prefix>.auth.<region>.amazoncognito.com`, `cognito-identity.<region>.amazonaws.com`
- Terraform: `aws_cognito_user_pool`, `aws_cognito_user_pool_domain`, `aws_cognito_user_pool_client`, `aws_cognito_identity_pool`. CloudFormation `AWS::Cognito::*`

## Check

```bash
for h in cognito-idp.<region>.amazonaws.com <prefix>.auth.<region>.amazoncognito.com <custom-domain>   # prints 1 = pq, 0 = classical
do printf '%s ' "$h" && openssl s_client -connect $h:443 -servername $h -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep -c 'group: X25519MLKEM768'
done
aws cognito-idp describe-user-pool-domain --domain <domain> --query 'DomainDescription.[CloudFrontDistribution,CustomDomainConfig]'
curl -s https://cognito-idp.<region>.amazonaws.com/<user-pool-id>/.well-known/jwks.json | grep -oE '"(kty|alg)" *: *"[^"]+"' | sort | uniq -c
```

Always pass `-tls1_3`. Without it the regional API falls back to TLS 1.2 and looks like success. Method: [openssl.md](openssl.md#check).

| Host | Serves | Measured 8 December 2026 |
| --- | --- | --- |
| `cognito-idp.<region>.amazonaws.com` | `InitiateAuth`, SRP, `GetUser`, JWKS, discovery | `classical`, X25519. Same in us-east-1, us-west-2, eu-west-1, eu-central-1, ap-southeast-2. FIPS endpoint P-256 |
| `<prefix>.auth.<region>.amazoncognito.com` | Managed login, `/oauth2/token` | `classical`, X25519 |
| Custom domain (CloudFront) | Managed login, `/oauth2/token` | `pq` per AWS. CloudFront offers the hybrid on every security policy. Run the check |
| `cognito-identity.<region>.amazonaws.com` | Identity pools | `pq` |

- `classical` on the regional API or prefix domain: owner `vendor`. A custom domain should pass. If it fails, open an AWS case with the output.
- Tokens: `RS256` from RSA 2048 keys, `classical`, owner `vendor`. See [jwt-jose.md](jwt-jose.md).

## Fix

1. `remote` Move managed login and the token endpoint to a custom domain with a post-quantum-ready policy. The ACM certificate must be in us-east-1.
   ```bash
   aws cognito-idp create-user-pool-domain --user-pool-id <pool-id> --domain auth.<your-domain> --managed-login-version 2 --custom-domain-config CertificateArn=<acm-arn>,SecurityPolicy=TLS_V1_2_2021
   ```
   Then point apps and the Amplify `oauth.domain` at it. Rollback: point apps back at the prefix domain, which keeps working.
2. `local` Apps that call `InitiateAuth` directly (Amplify, `amazon-cognito-identity-js`, SDK clients) send passwords and get refresh tokens over the classical regional API. Prefer the hosted OAuth flow on the custom domain where you can `[inferred]`. Show the diff.
3. `remote` Shorten token validity. `update-user-pool-client` resets every field you leave out, so start from the `describe-user-pool-client` output and change only `--access-token-validity`, `--id-token-validity` and `--refresh-token-validity`. Rollback: reapply the saved output.
4. `remote` Record the regional API, prefix domain and token signing as `classical` with AWS as owner, with the handshake output as evidence.

## Verify

Rerun the loop. The custom domain must print 1. Then sign in once through it.

## Quiet failures

- SDK clients must offer the hybrid too, or the custom domain passing does not help them. See [aws.md](aws.md).

## Sources

- https://aws.amazon.com/security/post-quantum-cryptography/aws-pq-readiness-confidentiality/
- https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-add-custom-domain.html
- https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-verifying-a-jwt.html
