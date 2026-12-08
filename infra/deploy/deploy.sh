#!/usr/bin/env bash
# Deploy Snapbase from this Mac to a server prepared with server-setup.sh.
#   bash infra/deploy/deploy.sh root@SERVER_IP
# First run creates infra/deploy/.env.server ON THE SERVER with random
# passwords and hostnames based on the server IP (via sslip.io). Secrets never
# go into git; the Firebase values are taken from your local .env.
set -euo pipefail
TARGET=${1:?usage: deploy.sh root@SERVER_IP}
HOST_IP=${TARGET#*@}
REMOTE=/srv/snap5
cd "$(dirname "$0")/../.."

echo "==> Copying code to $TARGET:$REMOTE"
rsync -az --delete \
  --exclude node_modules --exclude '.next*' --exclude dist --exclude .turbo --exclude .data \
  --exclude .git --exclude '.env' --exclude 'infra/deploy/.env.server' \
  ./ "$TARGET:$REMOTE/"

if ! ssh "$TARGET" "test -f $REMOTE/infra/deploy/.env.server"; then
  echo "==> First deploy: creating server settings with fresh random secrets"
  get() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }
  rnd() { openssl rand -hex 24; }
  BASE="${HOST_IP//./-}.sslip.io"
  OWNER=$(rnd); APP=$(rnd); WORKER=$(rnd); REDIS=$(rnd); S3KEY=$(rnd)
  TMP=$(mktemp); chmod 600 "$TMP"
  cat > "$TMP" <<ENV
# Generated $(date -u) — server-only secrets. Do not copy into git.
NODE_ENV=production
DEPLOY_ENV=staging
APP_HOST=app.$BASE
API_HOST=api.$BASE
FILES_HOST=files.$BASE
WEB_ORIGIN=https://app.$BASE
API_PORT=4000
TRUST_PROXY_HOPS=1
OWNER_DB_PASSWORD=$OWNER
APP_DB_PASSWORD=$APP
WORKER_DB_PASSWORD=$WORKER
DATABASE_URL_OWNER=postgres://snap5_owner:$OWNER@postgres:5432/snap5
DATABASE_URL=postgres://snap5_app:$APP@postgres:5432/snap5
WORKER_DATABASE_URL=postgres://snap5_worker:$WORKER@postgres:5432/snap5
REDIS_PASSWORD=$REDIS
REDIS_URL=redis://:$REDIS@redis:6379
S3_ENDPOINT=https://files.$BASE
S3_REGION=us-east-1
S3_BUCKET=snap5
S3_ACCESS_KEY_ID=snap5admin
S3_SECRET_ACCESS_KEY=$S3KEY
SIGNED_URL_TTL_SECONDS=600
OUTBOX_FILE=/tmp/outbox.log
FIREBASE_PROJECT_ID=$(get FIREBASE_PROJECT_ID)
FIREBASE_SERVICE_ACCOUNT_JSON='$(get FIREBASE_SERVICE_ACCOUNT_JSON)'
NEXT_PUBLIC_FIREBASE_API_KEY=$(get NEXT_PUBLIC_FIREBASE_API_KEY)
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$(get NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN)
NEXT_PUBLIC_FIREBASE_PROJECT_ID=$(get NEXT_PUBLIC_FIREBASE_PROJECT_ID)
ENV
  scp -q "$TMP" "$TARGET:$REMOTE/infra/deploy/.env.server"
  ssh "$TARGET" "chmod 600 $REMOTE/infra/deploy/.env.server"
  rm -f "$TMP"
fi

echo "==> Building and starting (first build takes ~10 minutes)"
ssh "$TARGET" "cd $REMOTE && docker compose -f infra/deploy/docker-compose.yml --env-file infra/deploy/.env.server up -d --build --remove-orphans \
  && docker compose -f infra/deploy/docker-compose.yml --env-file infra/deploy/.env.server run --rm storage-setup"

APP_HOST=$(ssh "$TARGET" "grep ^APP_HOST= $REMOTE/infra/deploy/.env.server | cut -d= -f2")
echo
echo "Deployed. Open: https://$APP_HOST"
echo "Reminder: add '$APP_HOST' in Firebase → Authentication → Settings → Authorized domains."
