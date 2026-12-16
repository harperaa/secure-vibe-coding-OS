# Amazon SES: SMTP endpoints and API per region

As of: 2026-12-08
Bucket: key-exchange

On 8 December 2026 the SES API host `email.<region>.amazonaws.com` negotiated `X25519MLKEM768` in every region tested. The SMTP hosts are mixed. Most regions pass, but `us-east-1`, `eu-west-2`, `us-gov-west-1` and FIPS `us-east-1` refused the hybrid. Where SMTP is classical the API is a workaround, so the owner is `you`.

## Detect

- Hosts: `email-smtp.<region>.amazonaws.com`, `email-smtp-fips.<region>.amazonaws.com`, `email.<region>.amazonaws.com`, MX `inbound-smtp.<region>.amazonaws.com`.
- SDKs: `@aws-sdk/client-sesv2`, `@aws-sdk/client-ses`, boto3 `client("sesv2")` or `client("ses")`, `aws-sdk-go-v2/service/sesv2`, `software.amazon.awssdk:sesv2`. Terraform `aws_ses_*`, `aws_sesv2_*`.
- DNS: three `_domainkey` CNAMEs ending in `dkim.amazonses.com`.
- Env names such as `AWS_REGION`, `SES_*`, `SMTP_HOST`. Report names only.

## Check

```bash
openssl s_client -connect email.<region>.amazonaws.com:443 -servername email.<region>.amazonaws.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -starttls smtp -connect email-smtp.<region>.amazonaws.com:587 -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
openssl s_client -connect email-smtp.<region>.amazonaws.com:465 -servername email-smtp.<region>.amazonaws.com -tls1_3 -groups X25519MLKEM768 </dev/null 2>&1 | grep 'Negotiated TLS1.3 group'
aws sesv2 get-email-identity --email-identity <domain> --query 'DkimAttributes.[SigningAttributesOrigin,CurrentSigningKeyLength]'
```

| Host or hop | Status, probed 2026-12-08 |
| --- | --- |
| API `email.<region>` 443, 23 regions incl. GovCloud and FIPS | `pq` |
| SMTP 587 and 465: `us-east-2`, `us-west-1`, `us-west-2`, `ca-central-1`, `sa-east-1`, `eu-west-1`, `eu-west-3`, `eu-central-1`, `eu-north-1`, `ap-south-1`, `ap-northeast-1`, `-2`, `-3`, `ap-southeast-1`, `-2`, FIPS `us-west-2` | `pq` |
| SMTP `us-east-1` on 587, 2587, 465, 2465 (all 3 addresses), `eu-west-2`, `us-gov-west-1`, FIPS `us-east-1` | `classical`. Owner `you` while the API workaround fits. |
| MX `inbound-smtp.<region>` port 25, and SES delivering to recipients | `unknown`. Port 25 is blocked here and no study names SES. |
| SNS notifications | Signed with an SNS certificate. Use `SignatureVersion` 2. Signature only. |
| DKIM | Easy DKIM RSA 1024 or 2048 (2048 default). BYODKIM RSA 1024 to 2048. No Ed25519. |

## Fix

1. `local` Make the SDK offer the hybrid. It follows the runtime: [aws.md](aws.md), [nodejs.md](nodejs.md), [python.md](python.md), [java.md](java.md).
2. `local` App on a classical SMTP region: send through the SESv2 `SendEmail` API instead. `Raw` content keeps your MIME as is. Show the diff `[inferred]`.
3. `remote` SMTP you cannot replace (an MTA relayhost, a SaaS form): record AWS as owner with the probe output. Moving regions also works, but needs new identities and new SMTP credentials per region `[inferred]`.
4. `key` Easy DKIM still at 1024 (rotates the key): `aws sesv2 put-email-identity-dkim-signing-attributes --email-identity <domain> --signing-attributes-origin AWS_SES --signing-attributes NextSigningKeyLength=RSA_2048_BIT`. Rollback: the same with `RSA_1024_BIT`. One change per 24 hours. BYODKIM: generate a 2048-bit key and follow [dkim.md](dkim.md).
5. `remote` Refuse plaintext delivery to recipients: `aws sesv2 put-configuration-set-delivery-options --configuration-set-name <set> --tls-policy REQUIRE`. Rollback: `--tls-policy OPTIONAL`. This stops plaintext. It does not pick a key exchange group.

## Verify

Rerun the probes for each region you use. DKIM: `CurrentSigningKeyLength` reads `RSA_2048_BIT` after the next rotation.

## Quiet failures

- SMTP credentials are per region. A region move with old credentials fails auth, and someone may fall back to another path.
- AWS is rolling ML-KEM out to all endpoints. Recheck the classical SMTP regions at each sweep.

## Sources

- https://aws.amazon.com/security/post-quantum-cryptography/
- https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html
- https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dkim.html
- https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dkim-bring-your-own.html
- https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_DkimSigningAttributes.html
- https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_DeliveryOptions.html
- https://docs.aws.amazon.com/ses/latest/dg/receiving-email-mx-record.html
- https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html
