#!/usr/bin/env bash
# Jednosmjerna migracija podataka sa Supabasea na lokalni PostgreSQL 17.
# Supabase se samo čita (pg_dump). Tajne se unose skriveno i nikad se ne ispisuju.
# Upotreba iz korijena repozitorija:
#   sudo bash deploy/ubuntu/migrate-from-supabase.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${ROOT_DIR}/docker-compose.ubuntu.yml"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env}"
POOLER_HOST="${SUPABASE_POOLER_HOST:-aws-1-eu-west-1.pooler.supabase.com}"
DUMP_FILE=""
FILTERED_FILE=""
IMPORT_FILE=""

# Prisma v2 tablice. Legacy v1 lowercase tablice se ne uvoze.
V2_TABLES=(
  Company
  Location
  User
  Membership
  MembershipLocation
  Session
  LoginAttempt
  EmploymentEvent
  AuditLog
  Shift
  ShiftSwap
  TimeEntry
  Task
  Document
  DocumentEvent
  Notice
  Supplier
  InventoryItem
  StockMovement
  Stocktake
  FinanceEntry
  WoltBrand
  WoltEntry
  StocktakeLine
  GoodsReceipt
  GoodsReceiptItem
  RetailReceipt
)

cleanup() {
  if [[ -n "${DUMP_FILE}" && -f "${DUMP_FILE}" ]]; then
    rm -f "${DUMP_FILE}"
  fi
  if [[ -n "${FILTERED_FILE}" && -f "${FILTERED_FILE}" ]]; then
    rm -f "${FILTERED_FILE}"
  fi
  if [[ -n "${IMPORT_FILE}" && -f "${IMPORT_FILE}" ]]; then
    rm -f "${IMPORT_FILE}"
  fi
}
trap cleanup EXIT

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "${ENV_FILE}"
  set +a
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker nije instaliran. Prvo pokrenite deploy/ubuntu/setup-ubuntu.sh." >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 je potreban za sigurnu obradu URL-a." >&2
  exit 1
fi

SOURCE_URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [[ -z "${SOURCE_URL}" ]]; then
  echo "Unesite Supabase DIRECT_URL ili DATABASE_URL. Unos je skriven i neće se ispisati."
  read -r -s SOURCE_URL
  echo
fi

if [[ -z "${SOURCE_URL}" ]]; then
  echo "URL baze nije unesen." >&2
  exit 1
fi

# Prepiši IPv6 direct host i transaction pooler na IPv4 session pooler :5432.
# Ispisuje samo host/port/user, nikad lozinku ni cijeli URL.
REWRITE_OUTPUT="$(
  SOURCE_URL="${SOURCE_URL}" POOLER_HOST="${POOLER_HOST}" python3 - <<'PY'
import os
from urllib.parse import parse_qsl, quote, urlencode, urlparse, urlunparse

raw = os.environ["SOURCE_URL"].strip()
pooler_host = os.environ["POOLER_HOST"].strip()
parsed = urlparse(raw)
if parsed.scheme not in {"postgresql", "postgres"}:
    raise SystemExit("URL mora počinjati s postgresql://")

hostname = parsed.hostname or ""
port = parsed.port or 5432
username = parsed.username or ""
password = parsed.password or ""
database = (parsed.path or "/postgres").lstrip("/") or "postgres"
query = dict(parse_qsl(parsed.query, keep_blank_values=True))
changed = []

if hostname.startswith("db.") and hostname.endswith(".supabase.co"):
    ref = hostname[len("db.") : -len(".supabase.co")]
    hostname = pooler_host
    port = 5432
    if username in {"", "postgres"}:
        username = f"postgres.{ref}"
    changed.append("direct IPv6 host -> session pooler")

if port == 6543:
    port = 5432
    changed.append("transaction pooler 6543 -> session pooler 5432")

if query.get("pgbouncer") == "true":
    query.pop("pgbouncer", None)
    changed.append("uklonjen pgbouncer=true")

query.pop("connection_limit", None)
if "sslmode" not in query:
    query["sslmode"] = "require"

userinfo = quote(username, safe="")
if password:
    userinfo += ":" + quote(password, safe="")
netloc = f"{userinfo}@{hostname}:{port}"
rewritten = urlunparse(("postgresql", netloc, "/" + database, "", urlencode(query), ""))

print(rewritten)
print(f"host={hostname} port={port} user={username} db={database}")
print("izmjene: " + (", ".join(changed) if changed else "nema"))
PY
)"

SOURCE_URL="$(printf '%s\n' "${REWRITE_OUTPUT}" | sed -n '1p')"
SAFE_TARGET="$(printf '%s\n' "${REWRITE_OUTPUT}" | sed -n '2p')"
REWRITE_NOTE="$(printf '%s\n' "${REWRITE_OUTPUT}" | sed -n '3p')"
unset REWRITE_OUTPUT

echo "Izvor (samo čitanje): ${SAFE_TARGET}"
echo "Prilagodba URL-a: ${REWRITE_NOTE}"

echo "Pokrećem lokalni stack da Prisma primijeni v2 shemu..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d --build db app

echo "Čekam da baza i aplikacija budu spremne..."
ready=0
for _ in $(seq 1 60); do
  if docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
    pg_isready -U "${POSTGRES_USER:-zap}" -d "${POSTGRES_DB:-zap}" >/dev/null 2>&1 \
    && docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
      psql -U "${POSTGRES_USER:-zap}" -d "${POSTGRES_DB:-zap}" -tAc "SELECT to_regclass('public.\"Document\"') IS NOT NULL" | grep -q t; then
    ready=1
    break
  fi
  sleep 3
done
if [[ "${ready}" -ne 1 ]]; then
  echo "Lokalna baza nije dobila Prisma v2 shemu. Provjerite logove: docker compose -f docker-compose.ubuntu.yml logs app" >&2
  exit 1
fi

echo "Zaustavljam aplikaciju prije uvoza..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" stop app

DUMP_FILE="$(mktemp /tmp/zap-supabase-dump.XXXXXX.sql)"
FILTERED_FILE="$(mktemp /tmp/zap-supabase-filtered.XXXXXX.sql)"
IMPORT_FILE="$(mktemp /tmp/zap-supabase-import.XXXXXX.sql)"
chmod 600 "${DUMP_FILE}" "${FILTERED_FILE}" "${IMPORT_FILE}"

echo "Radim pg_dump 17 sheme public (samo podaci, bez _prisma_migrations)..."
# URL ide kroz okolinu containera, ne kroz argv host procesa koliko je moguće.
# I dalje se ne ispisuje.
docker run --rm --network host \
  -e SOURCE_URL="${SOURCE_URL}" \
  postgres:17-alpine \
  sh -c 'pg_dump --dbname="$SOURCE_URL" --data-only --schema=public --exclude-table=public._prisma_migrations --no-owner --no-privileges --format=plain' \
  > "${DUMP_FILE}"

unset SOURCE_URL

python3 - "${DUMP_FILE}" "${FILTERED_FILE}" "${V2_TABLES[@]}" <<'PY'
import re
import sys

src, dst, *allowed = sys.argv[1:]
allowed_set = set(allowed)
copy_re = re.compile(r'^COPY\s+public\.(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s', re.IGNORECASE)

kept = 0
skipped = []
skipping = False

with open(src, "r", encoding="utf-8", errors="replace") as inn, open(dst, "w", encoding="utf-8") as out:
    for line in inn:
        if not skipping:
            match = copy_re.match(line)
            if match:
                table = match.group(1) or match.group(2) or ""
                quoted = match.group(1) is not None
                legacy_lower = (not quoted) and table == table.lower()
                if table not in allowed_set or legacy_lower:
                    skipping = True
                    skipped.append(table)
                    continue
                kept += 1
            out.write(line)
            continue
        if line.startswith("\\."):
            skipping = False

print(f"Zadržani COPY blokovi: {kept}")
if skipped:
    print("Preskočene legacy ili nepoznate tablice: " + ", ".join(skipped))
else:
    print("Nema legacy v1 lowercase tablica za preskok.")
PY

{
  echo "BEGIN;"
  echo "SET session_replication_role = 'replica';"
  printf 'TRUNCATE TABLE '
  first=1
  for table in "${V2_TABLES[@]}"; do
    if [[ "${first}" -eq 1 ]]; then
      first=0
    else
      printf ', '
    fi
    printf '"%s"' "${table}"
  done
  echo " CASCADE;"
  cat "${FILTERED_FILE}"
  echo "SET session_replication_role = 'origin';"
  echo "COMMIT;"
} > "${IMPORT_FILE}"

echo "Uvozim podatke u zap-db-1 u jednoj transakciji..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
  psql -U "${POSTGRES_USER:-zap}" -d "${POSTGRES_DB:-zap}" -v ON_ERROR_STOP=1 \
  < "${IMPORT_FILE}"

rm -f "${DUMP_FILE}" "${FILTERED_FILE}" "${IMPORT_FILE}"
DUMP_FILE=""
FILTERED_FILE=""
IMPORT_FILE=""

echo "Pokrećem aplikaciju..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d app

echo
echo "Broj redaka nakon migracije:"
COUNT_SQL=""
for table in "${V2_TABLES[@]}"; do
  COUNT_SQL+="SELECT '${table}' AS table_name, COUNT(*)::bigint AS rows FROM \"${table}\" UNION ALL "
done
COUNT_SQL+="SELECT 'Document (kontrola)', COUNT(*)::bigint FROM \"Document\";"

docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
  psql -U "${POSTGRES_USER:-zap}" -d "${POSTGRES_DB:-zap}" -v ON_ERROR_STOP=1 \
  -c "${COUNT_SQL}"

echo
echo "Migracija baze je završena. Datoteke iz Supabase Storage bucketa documents"
echo "kopirajte u /srv/zap/documents uz iste putanje {companyId}/{documentId}/{fileName}."
echo "Privremeni dump je obrisan. Supabase nije mijenjan."
