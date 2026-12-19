#!/usr/bin/env bash
# Idempotentna priprema Ubuntu Server 24.04 / 26.04 LTS za ZAP Manager.
# Upotreba:
#   sudo bash deploy/ubuntu/setup-ubuntu.sh
#   sudo bash deploy/ubuntu/setup-ubuntu.sh --admin ime.prezime
#   sudo bash deploy/ubuntu/setup-ubuntu.sh --admin ime.prezime --open-http --laptop
set -euo pipefail

ADMIN_USERS=()
OPEN_HTTP=0
LAPTOP=0
DOCKER_SUITE=""

usage() {
  cat <<'EOF'
Upotreba: sudo bash deploy/ubuntu/setup-ubuntu.sh [opcije]

  --admin ime.prezime   Stvori sudo + docker korisnika (može se ponoviti)
  --open-http           Otvori UFW 80/tcp i 443/tcp za Caddy
  --laptop              Isključi suspend pri zatvaranju poklopca
  -h, --help            Prikaži ovu pomoć
EOF
}

while [[ "${#}" -gt 0 ]]; do
  case "$1" in
    --admin)
      [[ "${#}" -ge 2 ]] || { echo "Nedostaje korisničko ime nakon --admin." >&2; exit 1; }
      ADMIN_USERS+=("$2")
      shift 2
      ;;
    --open-http)
      OPEN_HTTP=1
      shift
      ;;
    --laptop)
      LAPTOP=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Nepoznata opcija: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ "${EUID}" -ne 0 ]]; then
  echo "Pokrenite kao root: sudo bash deploy/ubuntu/setup-ubuntu.sh" >&2
  exit 1
fi

if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  if [[ "${ID:-}" != "ubuntu" ]]; then
    echo "Očekivan je Ubuntu, pronađeno: ${PRETTY_NAME:-nepoznato}" >&2
    exit 1
  fi
  case "${VERSION_ID:-}" in
    24.04|26.04)
      ;;
    *)
      echo "Upozorenje: očekivan je Ubuntu 24.04 ili 26.04 LTS, pronađeno: ${PRETTY_NAME:-nepoznato}." >&2
      echo "Nastavljam s Docker APT fallbackom na noble ako trenutni repo nije dostupan." >&2
      ;;
  esac
fi

if [[ -t 0 && "${#ADMIN_USERS[@]}" -eq 0 ]]; then
  echo "Korisnička imena administratora (ime.prezime), odvojena razmakom. Prazno za preskok:"
  read -r -a ADMIN_USERS || true
fi

if [[ -t 0 && "${OPEN_HTTP}" -eq 0 ]]; then
  echo "Otvoriti UFW portove 80/443 za Caddy? [d/N]"
  read -r OPEN_HTTP_ANSWER || true
  case "${OPEN_HTTP_ANSWER}" in
    d|D|da|DA|y|Y|yes|YES) OPEN_HTTP=1 ;;
  esac
fi

if [[ -t 0 && "${LAPTOP}" -eq 0 ]]; then
  echo "Ovo je laptop koji treba ostati budan sa zatvorenim poklopcem? [d/N]"
  read -r LAPTOP_ANSWER || true
  case "${LAPTOP_ANSWER}" in
    d|D|da|DA|y|Y|yes|YES) LAPTOP=1 ;;
  esac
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
  gzip \
  python3

docker_suite_available() {
  local suite="$1"
  curl -fsSL -o /dev/null "https://download.docker.com/linux/ubuntu/dists/${suite}/Release"
}

install_docker_repo() {
  local suite="$1"
  install -m 0755 -d /etc/apt/keyrings
  if [[ ! -f /etc/apt/keyrings/docker.asc ]]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
  fi
  cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${suite}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  rm -f /etc/apt/sources.list.d/docker.list
}

if ! command -v docker >/dev/null 2>&1; then
  # shellcheck disable=SC1091
  . /etc/os-release
  DOCKER_SUITE="${UBUNTU_CODENAME:-${VERSION_CODENAME:-noble}}"
  if ! docker_suite_available "${DOCKER_SUITE}"; then
    echo "Docker APT repo za '${DOCKER_SUITE}' nije dostupan. Koristim noble." >&2
    DOCKER_SUITE="noble"
  fi
  install_docker_repo "${DOCKER_SUITE}"
  if ! apt-get update; then
    if [[ "${DOCKER_SUITE}" != "noble" ]]; then
      echo "apt update nije uspio za '${DOCKER_SUITE}'. Prelazim na noble." >&2
      DOCKER_SUITE="noble"
      install_docker_repo "${DOCKER_SUITE}"
      apt-get update
    else
      echo "Ne mogu osvježiti Docker APT repozitorij." >&2
      exit 1
    fi
  fi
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
# postgres:17-alpine radi kao UID 70. nextjs u aplikacijskom imageu je UID 1001.
chown -R 70:70 /srv/zap/postgres
chown -R 1001:1001 /srv/zap/documents
chmod 750 /srv/zap/postgres /srv/zap/documents
chmod 750 /srv/zap/backups

create_admin_user() {
  local username="$1"
  if [[ ! "${username}" =~ ^[a-z][a-z0-9._-]{1,31}$ ]]; then
    echo "Neispravno korisničko ime: ${username}. Koristite oblik ime.prezime." >&2
    return 1
  fi
  if id "${username}" >/dev/null 2>&1; then
    echo "Korisnik ${username} već postoji; dodajem ga u sudo i docker."
  else
    adduser --disabled-password --gecos "${username}" "${username}"
    echo "Stvoren korisnik ${username}. Postavite lozinku ili SSH ključ prije prve prijave."
  fi
  usermod -aG sudo,docker "${username}"
  if [[ -t 0 ]]; then
    echo "SSH javni ključ za ${username} (prazan redak za preskok):"
    local pubkey=""
    read -r pubkey || true
    if [[ -n "${pubkey}" ]]; then
      local home
      home="$(getent passwd "${username}" | cut -d: -f6)"
      install -d -m 0700 -o "${username}" -g "${username}" "${home}/.ssh"
      touch "${home}/.ssh/authorized_keys"
      chown "${username}:${username}" "${home}/.ssh/authorized_keys"
      chmod 600 "${home}/.ssh/authorized_keys"
      if ! grep -Fqx "${pubkey}" "${home}/.ssh/authorized_keys"; then
        printf '%s\n' "${pubkey}" >> "${home}/.ssh/authorized_keys"
      fi
    fi
  fi
}

for admin in "${ADMIN_USERS[@]+"${ADMIN_USERS[@]}"}"; do
  [[ -n "${admin}" ]] || continue
  create_admin_user "${admin}"
done

if [[ "${LAPTOP}" -eq 1 ]]; then
  mkdir -p /etc/systemd/logind.conf.d
  cat > /etc/systemd/logind.conf.d/server-lid.conf <<'EOF'
[Login]
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
HandleLidSwitchDocked=ignore
EOF
  systemctl kill -s HUP systemd-logind || true
  echo "Zatvaranje poklopca više ne šalje laptop u suspend."
fi

ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
if [[ "${OPEN_HTTP}" -eq 1 ]]; then
  ufw allow 80/tcp
  ufw allow 443/tcp
fi
ufw --force enable

echo "Poslužitelj je spreman."
echo "Direktoriji: /srv/zap/postgres, /srv/zap/documents, /srv/zap/backups"
echo "Docker APT suite: ${DOCKER_SUITE:-već instaliran}"
if [[ "${OPEN_HTTP}" -eq 1 ]]; then
  echo "UFW: otvoreni 22/tcp, 80/tcp i 443/tcp."
else
  echo "UFW: otvoren samo 22/tcp. Za Caddy ponovno pokrenite s --open-http."
fi
echo "Cloudflare Tunnel, Tailscale i SSH tunel ne trebaju otvorene portove 80/443."
echo "Dalje: cp .env.ubuntu.example .env && uredite tajne, zatim docker compose."
