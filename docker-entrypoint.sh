#!/bin/sh
set -eu

mkdir -p "${LOCAL_STORAGE_DIR:-/data/documents}"

echo "Primjenjujem Prisma migracije..."
npx prisma migrate deploy

echo "Pokrećem ZAP Manager..."
exec node server.js
