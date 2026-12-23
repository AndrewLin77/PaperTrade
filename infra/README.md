# PaperTrade on AWS (Terraform)

Everything PaperTrade needs in AWS, as code. It is sized for the AWS free tier: no NAT gateway, no
load balancer, no Secrets Manager, no interface endpoints.

```
Browser ──HTTPS──> CloudFront (https://<id>.cloudfront.net)
                    ├─ /api/*      -> EC2 t3.micro, the API container (port 80, CloudFront only)
                    ├─ /avatars/*  -> S3 media bucket (private, read through Origin Access Control)
                    └─ everything else -> S3 web bucket (the built client; client routes get index.html)
EC2 (public subnet) ──TLS──> RDS PostgreSQL 18, db.t4g.micro (private subnets)
EC2 ──> S3 media bucket (instance role; the browser PUTs avatars there with pre-signed URLs)
GitHub Actions ──OIDC──> deploy role: ECR push, SSM Run Command on the host, S3 sync, invalidation
CloudWatch Logs -> 5xx metric -> alarm -> SNS email; host auto-recovery; AWS Budget alert
```

| Folder | What it holds |
|---|---|
| `bootstrap/` | The Terraform state bucket and the GitHub OIDC provider. Run once per account; local state |
| `envs/prod/` | The production stack; wires the modules and holds the SSM parameters |
| `modules/network` | VPC, 2 public + 2 private subnets, S3 gateway endpoint, no NAT |
| `modules/database` | RDS PostgreSQL, its security group, the `DATABASE_URL` SecureString |
| `modules/storage` | The web and media buckets; 1-day expiry for `uploads/` and `exports/` |
| `modules/app` | ECR, the EC2 host, its role, security group and Elastic IP, the [deploy script](modules/app/deploy.sh) |
| `modules/edge` | CloudFront, the SPA routing function, security headers, bucket policies, media CORS |
| `modules/observability` | Alarms, the SNS email topic, the monthly budget |
| `modules/github_deploy` | The role GitHub Actions assumes to deploy |

## Cost

On an account in its free period, the free tier or the free plan's credits cover all of this: EC2 t3.micro, RDS db.t4g.micro with 20 GB,
the public IPv4 address, S3, ECR (under 500 MB) and CloudWatch within limits. CloudFront (1 TB a
month), SSM standard parameters, CloudFront Functions and three alarms are free with no time limit.
After the free period it costs roughly $25 a month (EC2 ~$8, RDS ~$13, IPv4 ~$4). The budget alert
emails you when the month's forecast passes `monthly_budget_usd` ($1 by default), and
`terraform destroy` takes it all down (see the last section).

## Before you start

- Terraform 1.10 or newer, the AWS CLI v2 signed in as an admin of the account (`aws sts get-caller-identity`),
  and the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
  for shell access and database port forwards.
- `gh` signed in to the GitHub repository, to set the one deploy variable.

## 1. Bootstrap (once)

```sh
cd infra/bootstrap
terraform init
terraform apply
terraform output -raw backend_hcl > ../envs/prod/backend.hcl
```

The state of this small stack stays in `infra/bootstrap/terraform.tfstate` (gitignored). If it is lost,
import the two resources again: `terraform import aws_s3_bucket.state papertrade-tfstate-<account id>` and
`terraform import aws_iam_openid_connect_provider.github <provider ARN>`.

## 2. Create the stack

```sh
cd infra/envs/prod
cp terraform.tfvars.example terraform.tfvars   # set alert_email
terraform init -backend-config=backend.hcl
terraform plan -out tfplan
terraform apply tfplan                          # about 15 minutes, mostly RDS and CloudFront
```

AWS emails `alert_email` a subscription confirmation for the alarms; click the link.

## 3. Deploy the app

```sh
terraform output -raw github_setup_command      # run the command it prints
gh workflow run deploy.yml                      # or wait for the next push to main
```

From then on, every push to `main` that passes CI deploys itself ([deploy.yml](../.github/workflows/deploy.yml)):

1. It builds the image and pushes it to ECR, tagged with the commit.
2. It records the tag in SSM and runs [deploy.sh](modules/app/deploy.sh) on the host through SSM Run Command.
   The script refreshes the environment from SSM, applies migrations, replaces the container and
   waits for `/api/health`. If the new container is not healthy within a minute, it starts the previous
   image again and the workflow fails.
3. It copies the client out of the same image to the web bucket and invalidates CloudFront.

Open the `site_url` output. The first deploy applies the schema, but the database has no market data
or users yet. Load them as in the next section.

## 4. Load data into the database

RDS is private. Reach it from your machine through a Session Manager port forward via the API host:

```sh
cd infra/envs/prod
aws ssm start-session --target "$(terraform output -raw api_instance_id)" \
  --document-name AWS-StartPortForwardingSessionToRemoteHost \
  --parameters "host=$(terraform output -raw database_address),portNumber=5432,localPortNumber=5434"
```

In a second terminal, get the database password from SSM and point the import scripts at the tunnel. The
tunnel connects to `localhost`, which the RDS certificate does not name. So use `sslmode=no-verify`
here: the connection is still encrypted, and so is the tunnel.

```sh
aws ssm get-parameter --name /papertrade/prod/env/DATABASE_URL --with-decryption --query Parameter.Value --output text
# postgres://papertrade:<password>@<host>:5432/papertrade?...  ->  use the password below

export DATABASE_URL='postgres://papertrade:<password>@localhost:5434/papertrade?sslmode=no-verify'
npm run import:universe
npm run import:prices        # about 55 minutes for a year; -- --days 14 for a quick start
npm run import:fundamentals
npm run seed                 # sample users, lists, comments and trades
```

(PowerShell: `$env:DATABASE_URL = '...'`.) To add new trading days, rerun `npm run import:prices`
the same way; it fetches only the days that are missing. Check the Massive plan's terms before making
price data public.

## Operating it

| Task | How |
|---|---|
| API logs | `aws logs tail /papertrade-prod/api --follow` |
| A shell on the host | `aws ssm start-session --target <api_instance_id>` (no SSH, no open port) |
| Redeploy the current release | `sudo /opt/papertrade/deploy.sh` on the host, or re-run the Deploy workflow |
| Roll back | Re-run the Deploy workflow of an earlier commit (Actions → Deploy → Re-run) |
| Change configuration | Change Terraform (`envs/prod/parameters.tf`), apply, then redeploy |
| Replace the host | `terraform apply -replace=module.app.aws_instance.api`. It rebuilds itself from SSM and ECR |

## Security notes

- Only CloudFront can reach the host: its security group admits port 80 from the CloudFront
  origin-facing prefix list, nothing else. Administration goes through Session Manager.
- Between CloudFront and the host, traffic is plain HTTP on AWS's network. Viewers always use HTTPS, but
  an EC2 hostname cannot get a public certificate. With a custom domain, add a certificate to the host
  (for example Caddy with Let's Encrypt on `origin.<domain>`) and set the API origin to `https-only`.
- Secrets (`DATABASE_URL`, `SESSION_SECRET`) are SSM SecureStrings. Terraform generates them, and they
  are also in the Terraform state, which is in the private, encrypted, versioned state bucket.
- The API verifies the database's certificate (`sslmode=verify-full` against the RDS CA bundle).
- The host requires IMDSv2. Its role can read only this app's parameters, pull only its image, and
  write only to the media bucket.
- CI runs `terraform fmt`, `validate`, tflint and a Trivy scan. The findings accepted to stay free (a
  customer-managed KMS key, WAF, egress to AWS APIs) are listed with reasons in
  [.trivyignore.yaml](.trivyignore.yaml).

## Taking it down

```sh
cd infra/envs/prod
terraform apply -var db_deletion_protection=false   # deletion protection off first
terraform destroy -var db_deletion_protection=false
```

This deletes the database without a final snapshot, unless `final_snapshot` is turned on in the
database module. The bootstrap stack stays: the empty state bucket costs nothing.
