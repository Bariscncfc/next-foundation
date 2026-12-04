# Multi-stage production image for this Next.js app (`output: "standalone"`).
# Extractable as the future `docker` module (P16): keep paths relative to the app root.
#
# Never pass secrets through ARG/ENV here. Public `NEXT_PUBLIC_*` values may be supplied as build
# args because they are inlined into client bundles at build time. Runtime secrets belong in the
# orchestrator (Compose `env_file`, Kubernetes secrets, platform env)—not in the image.

ARG NODE_VERSION=24.15.0

# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

# -----------------------------------------------------------------------------
FROM base AS deps
ARG PNPM_VERSION=12.23.0
ENV HUSKY=0 \
    NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare "pnpm@${PNPM_VERSION}" --activate
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml* ./
# Prefer a frozen lockfile when present; allow a fresh install for template smoke builds.
# Ignore lifecycle scripts here: `prepare` needs ./scripts, which is copied only in the builder.
RUN if [ -f pnpm-lock.yaml ]; then \
      pnpm install --frozen-lockfile --ignore-scripts; \
    else \
      pnpm install --ignore-scripts; \
    fi

# -----------------------------------------------------------------------------
FROM base AS builder
ARG PNPM_VERSION=12.23.0
ARG NEXT_PUBLIC_APP_URL=
ARG NEXT_PUBLIC_API_BASE_URL=
ARG NEXT_PUBLIC_WEB_VITALS=
ARG NEXT_PUBLIC_WEB_VITALS_ENDPOINT=
ENV HUSKY=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    SKIP_ENV_VALIDATION=true \
    NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL} \
    NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL} \
    NEXT_PUBLIC_WEB_VITALS=${NEXT_PUBLIC_WEB_VITALS} \
    NEXT_PUBLIC_WEB_VITALS_ENDPOINT=${NEXT_PUBLIC_WEB_VITALS_ENDPOINT}
RUN corepack enable && corepack prepare "pnpm@${PNPM_VERSION}" --activate
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm run build

# -----------------------------------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
STOPSIGNAL SIGTERM

# Node 24 includes fetch; avoid depending on wget/curl in the runtime image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
