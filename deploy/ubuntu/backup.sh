#!/usr/bin/env bash
# Dnevni backup baze (PostgreSQL 17) i dokumenata.
# Pokrenite iz korijena repozitorija ili cronom.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${ROOT_DIR}/docker-compose.ubuntu.yml"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env}"
BACKUP_ROOT="${BACKUP_ROOT:-/srv/zap/backups}"
DOCUMENTS_DIR="${DOCUMENTS_DIR:-/srv/zap/documents}"
STAMP="$(date +%Y%m%d-%H%M%S)"
WORKDIR="${BACKUP_ROOT}/${STAMP}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "${ENV_FILE}"
  set +a
fi

if ! docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
  pg_isready -U "${POSTGRES_USER:-zap}" -d "${POSTGRES_DB:-zap}" >/dev/null; then
  echo "Spremnik baze nije spreman. Pokrenite docker compose stack prije backupa." >&2
  exit 1
fi

mkdir -p "${WORKDIR}"
chmod 750 "${BACKUP_ROOT}" "${WORKDIR}"

echo "Spremam PostgreSQL 17 dump iz spremnika db..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
  pg_dump -U "${POSTGRES_USER:-zap}" -d "${POSTGRES_DB:-zap}" -Fc \
  > "${WORKDIR}/zap.dump"

if [[ ! -s "${WORKDIR}/zap.dump" ]]; then
  echo "pg_dump nije proizveo podatke." >&2
  rm -rf "${WORKDIR}"
  exit 1
fi

echo "Spremam dokumente..."
tar -C "$(dirname "${DOCUMENTS_DIR}")" -czf "${WORKDIR}/documents.tar.gz" "$(basename "${DOCUMENTS_DIR}")"

ARCHIVE="${BACKUP_ROOT}/zap-${STAMP}.tar.gz"
tar -C "${BACKUP_ROOT}" -czf "${ARCHIVE}" "${STAMP}"
rm -rf "${WORKDIR}"

if [[ -n "${BACKUP_GPG_PASSPHRASE:-}" ]]; then
  echo "Šifriram backup GPG-om..."
  gpg --batch --yes --pinentry-mode loopback --passphrase "${BACKUP_GPG_PASSPHRASE}" \
    --symmetric --cipher-algo AES256 -o "${ARCHIVE}.gpg" "${ARCHIVE}"
  rm -f "${ARCHIVE}"
  ARCHIVE="${ARCHIVE}.gpg"
fi

echo "Brišem lokalne backupe starije od ${RETENTION_DAYS} dana..."
find "${BACKUP_ROOT}" -maxdepth 1 -type f \( -name 'zap-*.tar.gz' -o -name 'zap-*.tar.gz.gpg' \) -mtime "+${RETENTION_DAYS}" -delete

if [[ -n "${BACKUP_RCLONE_REMOTE:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    echo "Šaljem backup na ${BACKUP_RCLONE_REMOTE}..."
    rclone copy "${ARCHIVE}" "${BACKUP_RCLONE_REMOTE}"
  else
    echo "rclone nije instaliran; off-site sync je preskočen." >&2
  fi
fi

echo "Backup spreman: ${ARCHIVE}"
