# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Desejo Aberto — imagem de produção (Next.js + Prisma)
# ---------------------------------------------------------------------------

FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# O build do Next não acessa o banco; valores falsos só satisfazem o schema.
ENV DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build"
ENV FIELD_ENCRYPTION_KEY="MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="

RUN npx prisma generate
RUN npm run build
RUN npm prune --omit=dev

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN groupadd --system nodeapp && useradd --system --gid nodeapp --home /app nodeapp

COPY --from=builder --chown=nodeapp:nodeapp /app/package.json ./package.json
COPY --from=builder --chown=nodeapp:nodeapp /app/node_modules ./node_modules
COPY --from=builder --chown=nodeapp:nodeapp /app/.next ./.next
COPY --from=builder --chown=nodeapp:nodeapp /app/public ./public
COPY --from=builder --chown=nodeapp:nodeapp /app/prisma ./prisma
COPY --from=builder --chown=nodeapp:nodeapp /app/seed ./seed
COPY --from=builder --chown=nodeapp:nodeapp /app/scripts ./scripts
# O seed e a migração de acordos rodam via tsx e importam módulos de src/.
COPY --from=builder --chown=nodeapp:nodeapp /app/src ./src
COPY --from=builder --chown=nodeapp:nodeapp /app/tsconfig.json ./tsconfig.json

COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

USER nodeapp
EXPOSE 3000

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
