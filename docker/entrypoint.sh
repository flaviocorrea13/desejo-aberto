#!/bin/sh
set -eu

echo "[entrypoint] aplicando migrations do Prisma..."
npx prisma migrate deploy

echo "[entrypoint] migrando acordos legados para conteúdo cifrado..."
npx tsx scripts/migrate-agreements.ts

if [ "${RUN_SEED_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] importando o catálogo de cartas (RUN_SEED_ON_START=true)..."
  npx tsx prisma/seed.ts
else
  echo "[entrypoint] seed ignorado (RUN_SEED_ON_START=false)."
fi

echo "[entrypoint] iniciando o servidor..."
exec npx next start -p "${PORT:-3000}" -H "${HOSTNAME:-0.0.0.0}"
