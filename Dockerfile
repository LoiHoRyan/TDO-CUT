# ============================================================================
# TDO-CUT Studio — Production Multi-Stage Dockerfile (App + FFmpeg + Non-Root)
# ============================================================================
FROM node:22-bookworm-slim AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --ignore-scripts \
  && npm cache clean --force

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    ca-certificates \
    curl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --system --gid 10001 tdocut \
  && useradd --system --uid 10001 --gid tdocut --home-dir /app --shell /usr/sbin/nologin tdocut

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src/server ./src/server
COPY --from=builder /app/src/db ./src/db
COPY --from=builder /app/db ./db
COPY --from=builder /app/api ./api
COPY --from=builder /app/python_src ./python_src

RUN mkdir -p /app/projects \
  && chown -R tdocut:tdocut /app

USER tdocut

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=6s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["./node_modules/.bin/tsx", "server.ts"]
