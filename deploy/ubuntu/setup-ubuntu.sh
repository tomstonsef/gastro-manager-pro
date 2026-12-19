#!/usr/bin/env bash
# Idempotentna priprema Ubuntu Server 24.04 LTS za ZAP Manager.
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Pokrenite kao root: sudo bash deploy/ubuntu/setup-ubuntu.sh" >&2
  exit 1
fi

if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  if [[ "${ID:-}" != "ubuntu" || "${VERSION_ID:-}" != "24.04" ]]; then
    echo "Očekivan je Ubuntu Server 24.04 LTS, pronađeno: ${PRETTY_NAME:-nepoznato}" >&2
    exit 1
  fi
fi

export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  gnupg \
  ufw \
  fail2ban \
  unattended-upgrades \
  apt-listchanges \
  openssl \
  tar \
  gzip

if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  if [[ ! -f /etc/apt/keyrings/docker.asc ]]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
  fi
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

systemctl enable --now docker
systemctl enable --now fail2ban

if [[ ! -f /etc/fail2ban/jail.d/sshd.local ]]; then
  cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
bantime = 1h
findtime = 10m
EOF
fi
systemctl restart fail2ban

if [[ ! -f /etc/apt/apt.conf.d/20auto-upgrades ]]; then
  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
fi
dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null || true

mkdir -p /srv/zap/postgres /srv/zap/documents /srv/zap/backups
# postgres:16-alpine radi kao UID 70. nextjs u aplikacijskom imageu je UID 1001.
chown -R 70:70 /srv/zap/postgres
chown -R 1001:1001 /srv/zap/documents
chmod 750 /srv/zap/postgres /srv/zap/documents
chmod 750 /srv/zap/backups

ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw --force enable

echo "Poslužitelj je spreman."
echo "Direktoriji: /srv/zap/postgres, /srv/zap/documents, /srv/zap/backups"
echo "Za Caddy HTTPS naknadno otvorite: ufw allow 80/tcp && ufw allow 443/tcp"
echo "Cloudflare Tunnel ne treba otvorene portove 80/443."
