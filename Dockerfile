# DareXAI — production image (Next.js standalone, per Fly.io Next.js guide)
FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

# --- deps ---
FROM base AS deps
# Prisma's postinstall runs `prisma generate`, which needs the schema present
# and a (dummy) DATABASE_URL — generation does not connect to any database.
ENV DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder"
COPY package.json package-lock.json ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN npm ci

# --- build ---
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* are build-time values; demo login stays off unless explicitly enabled at build.
ARG NEXT_PUBLIC_DEMO_LOGIN=""
ENV NEXT_PUBLIC_DEMO_LOGIN=$NEXT_PUBLIC_DEMO_LOGIN
ENV NEXT_TELEMETRY_DISABLED=1
# prisma generate runs via postinstall; ensure client exists for the builder.
RUN npx prisma generate && npm run build

# --- runner ---
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Non-root runtime user
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

# Prisma CLI (for `prisma migrate deploy` release command) + engines
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/.bin/prisma ./node_modules/.bin/prisma
# Re-create the prisma CLI shim so `npx prisma migrate deploy` (Fly release
# command) resolves reliably inside the slim runner image.
RUN ln -sf ../prisma/build/index.js node_modules/.bin/prisma && chmod +x node_modules/prisma/build/index.js || true
COPY --from=builder /app/prisma ./prisma

# Next standalone server + static assets + public
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
