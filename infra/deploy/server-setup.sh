#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 24.04 server (run as root ON the server).
#   ssh root@SERVER 'bash -s' < infra/deploy/server-setup.sh
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

echo "==> System updates"
apt-get update -qq && apt-get upgrade -y -qq
apt-get install -y -qq ca-certificates curl ufw unattended-upgrades rsync
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "==> Docker"
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh; fi
systemctl enable --now docker

echo "==> Firewall: only SSH, HTTP, HTTPS"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "==> 2 GB swap (the web build needs headroom on a 4 GB server)"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> App and backup folders"
mkdir -p /srv/snap5 /srv/snap5-backups
chmod 700 /srv/snap5-backups

echo "==> Nightly database backup (02:30 IST = 21:00 UTC), keep 14 days"
cat > /etc/cron.d/snap5-backup <<'CRON'
0 21 * * * root cd /srv/snap5 && bash infra/deploy/backup.sh >> /var/log/snap5-backup.log 2>&1
CRON

echo "Server ready."
