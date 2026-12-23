#!/bin/bash
# Deploys the image tag stored in SSM (<prefix>/image-tag) on the API host:
#   1. write the container environment from SSM parameters under <prefix>/env/ (decrypted)
#   2. pull the image from ECR and apply database migrations with it
#   3. replace the running container, and roll back to the previous image if the new one does not
#      pass /api/health within a minute
# Runs once from user data on first boot, then from the deploy workflow through SSM Run Command.
set -euo pipefail

# shellcheck source=/dev/null
source /etc/papertrade/deploy.conf
export AWS_DEFAULT_REGION="$REGION"

TAG=$(aws ssm get-parameter --name "$PARAMETER_PREFIX/image-tag" --query Parameter.Value --output text)
if [ "$TAG" = "none" ]; then
  echo "No image has been deployed yet; nothing to run."
  exit 0
fi
IMAGE="$REPOSITORY_URL:$TAG"
PREVIOUS=$(cat /etc/papertrade/current-image 2>/dev/null || true)

umask 077
aws ssm get-parameters-by-path --path "$PARAMETER_PREFIX/env/" --with-decryption \
  --query 'Parameters[].[Name,Value]' --output text \
  | awk -F'\t' '{ n = split($1, part, "/"); print part[n] "=" $2 }' > /etc/papertrade/app.env.new
mv /etc/papertrade/app.env.new /etc/papertrade/app.env

aws ecr get-login-password | docker login --username AWS --password-stdin "${REPOSITORY_URL%%/*}"
docker pull --quiet "$IMAGE"

RUN_ARGS=(--env-file /etc/papertrade/app.env -v "$CA_BUNDLE:$CA_BUNDLE:ro")

echo "Applying migrations with $IMAGE"
docker run --rm "${RUN_ARGS[@]}" "$IMAGE" node server/dist/applySchema.js

start() {
  docker run -d --name papertrade --restart unless-stopped -p 80:4000 "${RUN_ARGS[@]}" \
    --log-driver awslogs --log-opt awslogs-region="$REGION" --log-opt awslogs-group="$LOG_GROUP" \
    --log-opt tag="api-{{.ID}}" "$1" > /dev/null
}

healthy() {
  for _ in $(seq 30); do
    if curl -fsS --max-time 2 http://127.0.0.1/api/health > /dev/null; then return 0; fi
    sleep 2
  done
  return 1
}

docker rm -f papertrade > /dev/null 2>&1 || true
start "$IMAGE"

if healthy; then
  echo "$IMAGE" > /etc/papertrade/current-image
  docker image prune -af > /dev/null
  echo "Deployed $IMAGE"
  exit 0
fi

echo "The new container did not become healthy. Its last log lines:"
docker logs --tail 40 papertrade 2>&1 || true
docker rm -f papertrade > /dev/null
if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "$IMAGE" ]; then
  start "$PREVIOUS"
  if healthy; then echo "Rolled back to $PREVIOUS"; else echo "The previous image is not healthy either."; fi
fi
exit 1
