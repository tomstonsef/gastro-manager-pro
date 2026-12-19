#!/bin/sh
set -eu

STORAGE_DIR="${LOCAL_STORAGE_DIR:-/data/documents}"

if ! mkdir -p "${STORAGE_DIR}"; then
  echo "Ne mogu stvoriti ${STORAGE_DIR}. Provjerite volume /srv/zap/documents." >&2
  exit 1
fi

PROBE="${STORAGE_DIR}/.zap-write-test"
if ! touch "${PROBE}" 2>/dev/null; then
  echo "${STORAGE_DIR} nije dostupan za pisanje korisniku nextjs (UID 1001)." >&2
  echo "Na hostu: sudo chown -R 1001:1001 /srv/zap/documents && sudo chmod 750 /srv/zap/documents" >&2
  exit 1
fi
rm -f "${PROBE}"

if [ ! -x ./node_modules/.bin/prisma ]; then
  echo "Prisma CLI nije u Docker imageu. Ponovno izgradite image." >&2
  exit 1
fi

echo "Čekam PostgreSQL..."
i=0
until node -e "
const net = require('net');
const url = new URL(process.env.DATABASE_URL || '');
const socket = net.connect({ host: url.hostname, port: Number(url.port || 5432) }, () => {
  socket.end();
  process.exit(0);
});
socket.setTimeout(2000, () => { socket.destroy(); process.exit(1); });
socket.on('error', () => process.exit(1));
"; do
  i=$((i + 1))
  if [ "$i" -ge 30 ]; then
    echo "PostgreSQL nije dostupan na DATABASE_URL hostu nakon 60 sekundi." >&2
    exit 1
  fi
  sleep 2
done

echo "Primjenjujem Prisma migracije..."
./node_modules/.bin/prisma migrate deploy

echo "Pokrećem ZAP Manager..."
exec node server.js
