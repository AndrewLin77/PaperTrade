# Database: RDS PostgreSQL in the private subnets, reachable only from the security groups passed in.
#
# The password is generated here and published only as an SSM SecureString (DATABASE_URL), which the
# API host reads at deploy time. It is in Terraform state, which lives in the private, encrypted state
# bucket. Secrets Manager would rotate it, but costs $0.40 a month per secret.

resource "random_password" "db" {
  length = 32
  # Letters and digits only, so it can go into a URL without escaping.
  special = false
}

resource "aws_db_subnet_group" "this" {
  name       = var.name
  subnet_ids = var.subnet_ids
}

resource "aws_security_group" "db" {
  name        = "${var.name}-db"
  description = "PostgreSQL, from the app and jobs only"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-db" }
}

resource "aws_vpc_security_group_ingress_rule" "db" {
  for_each                     = var.client_security_group_ids
  security_group_id            = aws_security_group.db.id
  description                  = "PostgreSQL from ${each.key}"
  referenced_security_group_id = each.value
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_db_instance" "this" {
  identifier     = var.name
  engine         = "postgres"
  engine_version = var.engine_version
  instance_class = var.instance_class

  allocated_storage     = 20
  max_allocated_storage = 0 # no autoscaling past the free 20 GB
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = var.database_name
  username = var.username
  password = random_password.db.result
  port     = 5432

  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  multi_az               = false

  # PostgreSQL 15+ on RDS already sets rds.force_ssl = 1, so clients must use TLS.
  ca_cert_identifier = "rds-ca-rsa2048-g1"

  backup_retention_period    = var.backup_retention_days
  backup_window              = "08:00-08:30" # UTC, after the US evening price import
  maintenance_window         = "sun:09:00-sun:10:00"
  auto_minor_version_upgrade = true
  copy_tags_to_snapshot      = true

  enabled_cloudwatch_logs_exports = ["postgresql"]

  deletion_protection       = var.deletion_protection
  skip_final_snapshot       = !var.final_snapshot
  final_snapshot_identifier = var.final_snapshot ? "${var.name}-final" : null

  tags = { Name = var.name }

  # Create the log group first, or RDS creates it without a retention period.
  depends_on = [aws_cloudwatch_log_group.postgresql]
}

# Log group for the exported PostgreSQL log, created here so it gets a retention period.
resource "aws_cloudwatch_log_group" "postgresql" {
  name              = "/aws/rds/instance/${var.name}/postgresql"
  retention_in_days = var.log_retention_days
}

locals {
  # verify-full checks the server certificate against the RDS CA bundle, which the API host downloads
  # to this path and mounts into the container read-only.
  database_url = format(
    "postgres://%s:%s@%s:%d/%s?sslmode=verify-full&sslrootcert=%s",
    var.username, random_password.db.result, aws_db_instance.this.address, aws_db_instance.this.port,
    var.database_name, var.ca_bundle_path,
  )
}

resource "aws_ssm_parameter" "database_url" {
  name        = "${var.parameter_prefix}/env/DATABASE_URL"
  description = "PostgreSQL connection string for the API"
  type        = "SecureString"
  value       = local.database_url
}
