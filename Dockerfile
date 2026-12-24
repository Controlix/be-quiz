# Multi-stage Dockerfile for BE-Quiz Next.js Standalone
FROM node:24-alpine AS base
RUN apk add --no-cache libc6-compat openssl

# 1. Install full dependencies for build
FROM base AS deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    HUSKY=0 npm ci --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js

# 2. Build the app
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma Client, build Next.js standalone bundle, and prune unused Prisma WASM engines
# (Turbopack's instrumentation.js.nft.json trace bypasses outputFileTracingExcludes)
ENV DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"
RUN --mount=type=cache,target=/app/.next/cache \
    ./node_modules/.bin/prisma generate \
    && ./node_modules/.bin/next build \
    && rm -f .next/standalone/node_modules/@prisma/client/runtime/query_*_bg.*.wasm-base64.* \
             .next/standalone/node_modules/.prisma/client/query_engine_bg.wasm

# 3. Install isolated Prisma CLI dependencies for offline migrator
FROM base AS migrator-deps
WORKDIR /app

COPY package-lock.json /tmp/package-lock.json
RUN --mount=type=cache,target=/root/.npm \
    PRISMA_VER="$(node -p "require('/tmp/package-lock.json').packages['node_modules/prisma'].version")" \
    && npm install --no-save --ignore-scripts "prisma@${PRISMA_VER}" \
    && node node_modules/@prisma/engines/scripts/postinstall.js \
    && rm -f /tmp/package-lock.json node_modules/@prisma/engines/libquery_engine-* node_modules/prisma/libquery_engine-*

# 4. Database migrator (offline pinned Prisma CLI 6.x)
FROM base AS migrator
WORKDIR /app
ENV PRISMA_HIDE_UPDATE_MESSAGE=1
ENV CHECKPOINT_DISABLE=1

COPY --from=migrator-deps /app/node_modules ./node_modules
COPY package.json ./
COPY prisma ./prisma

CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

# 5. Production runner (minimal standalone server)
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

# Pre-create folders with correct ownership for prerender cache and local uploads
RUN mkdir -p .next /app/public/uploads \
    && chown -R nextjs:nodejs .next /app/public/uploads

# Automatically leverage output traces to reduce image size
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]
