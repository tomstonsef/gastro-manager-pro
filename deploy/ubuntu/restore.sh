#!/usr/bin/env bash
# Provjereni restore: zaustavi aplikaciju, vrati bazu (PostgreSQL 17) i dokumente, ponovno pokreni.
# Upotreba:
#   sudo bash deploy/ubuntu/restore.sh /srv/zap/backups/zap-YYYYMMDD-HHMMSS.tar.gz
#   sudo bash deploy/ubuntu/restore.sh /srv/zap/backups/zap-YYYYMMDD-HHMMSS.tar.gz.gpg
set -euo pipefail

if [[ "${#}" -ne 1 ]]; then
  echo "Upotreba: $0 /srv/zap/backups/zap-YYYYMMDD-HHMMSS.tar.gz[.gpg]" >&2
  exit 1
fi

ARCHIVE="$1"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${ROOT_DIR}/docker-compose.ubuntu.yml"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env}"
DOCUMENTS_DIR="${DOCUMENTS_DIR:-/srv/zap/documents}"
WORKDIR="$(mktemp -d /tmp/zap-restore.XXXXXX)"

cleanup() {
  rm -rf "${WORKDIR}"
}
trap cleanup EXIT

if [[ ! -f "${ARCHIVE}" ]]; then
  echo "Backup datoteka ne postoji: ${ARCHIVE}" >&2
  exit 1
fi

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "${ENV_FILE}"
  set +a
fi

PLAIN="${WORKDIR}/backup.tar.gz"
if [[ "${ARCHIVE}" == *.gpg ]]; then
  if [[ -z "${BACKUP_GPG_PASSPHRASE:-}" ]]; then
    echo "BACKUP_GPG_PASSPHRASE nije postavljen." >&2
    exit 1
  fi
  gpg --batch --yes --pinentry-mode loopback --passphrase "${BACKUP_GPG_PASSPHRASE}" \
    --decrypt -o "${PLAIN}" "${ARCHIVE}"
else
  cp "${ARCHIVE}" "${PLAIN}"
fi

tar -tzf "${PLAIN}" >/dev/null
tar -C "${WORKDIR}" -xzf "${PLAIN}"

DUMP="$(find "${WORKDIR}" -name 'zap.dump' | head -n 1)"
DOCS="$(find "${WORKDIR}" -name 'documents.tar.gz' | head -n 1)"
if [[ -z "${DUMP}" || -z "${DOCS}" ]]; then
  echo "Backup nije potpun: nedostaje zap.dump ili documents.tar.gz." >&2
  exit 1
fi

echo "Zaustavljam aplikaciju..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" stop app

echo "Vraćam PostgreSQL 17..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
  pg_restore -U "${POSTGRES_USER:-zap}" -d "${POSTGRES_DB:-zap}" --clean --if-exists --no-owner \
  < "${DUMP}"

echo "Vraćam dokumente..."
mkdir -p "${DOCUMENTS_DIR}"
tar -C "$(dirname "${DOCUMENTS_DIR}")" -xzf "${DOCS}"
chown -R 1001:1001 "${DOCUMENTS_DIR}"
chmod 750 "${DOCUMENTS_DIR}"

echo "Pokrećem aplikaciju..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" start app

echo "Restore je završen."
echo "Ako je uključen docker-compose.local.yml: curl -fsS http://127.0.0.1:3000/api/health"
echo "Inače: docker compose -f docker-compose.ubuntu.yml exec app node -e \"fetch('http://127.0.0.1:3000/api/health').then(r=>r.text()).then(console.log)\""
