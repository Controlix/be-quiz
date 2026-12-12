# Multi-stage Dockerfile for BE-Quiz Next.js Standalone
FROM node:24-alpine AS base
RUN apk add --no-cache libc6-compat openssl

# 1. Install dependencies
FROM base AS deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN HUSKY=0 npm ci --ignore-scripts && node node_modules/@prisma/engines/scripts/postinstall.js

# 2. Build the app
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma Client & build Next.js standalone bundle without a live DB
ENV DATABASE_URL="postgresql://dummy:dummy@localhost:5432/dummy"
RUN ./node_modules/.bin/prisma generate && ./node_modules/.bin/next build

# 3. Database migrator (offline pinned Prisma CLI 6.x)
FROM base AS migrator
WORKDIR /app
ENV PRISMA_HIDE_UPDATE_MESSAGE=1
ENV CHECKPOINT_DISABLE=1

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY prisma ./prisma

CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

# 4. Production runner (minimal standalone server)
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

# Pre-create folders with correct ownership for prerender cache and local uploads
RUN mkdir -p .next /app/public/uploads
RUN chown -R nextjs:nodejs .next /app/public/uploads

# Automatically leverage output traces to reduce image size
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]
