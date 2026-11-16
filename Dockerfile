# syntax=docker/dockerfile:1

# ---- build: bundles the web app and the server with esbuild ----
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Manifests first so the dependency layer is cached until they change.
COPY package.json ./
COPY packages/engine/package.json packages/engine/package.json
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
# The weekly rebuild changes this number so that the dependency layers are installed again instead of taken from the cache.
ARG DEPS_CACHE_BUST=0
RUN echo "dependencies: ${DEPS_CACHE_BUST}" && npm install --no-audit --no-fund

COPY . .
RUN node scripts/build.mjs

# ---- runtime: node + the single runtime dependency (nodemailer) ----
FROM node:22-bookworm-slim AS runtime

ARG APP_VERSION=dev
LABEL org.opencontainers.image.title="Erpegownik" \
      org.opencontainers.image.description="Self-hosted tabletop RPG manager: sessions, campaigns, a calendar, statistics and character sheets" \
      org.opencontainers.image.source="https://github.com/RadzuPL/chronomancer" \
      org.opencontainers.image.version="${APP_VERSION}"

ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION} \
    PORT=3000 \
    DATA_DIR=/data \
    WEB_DIR=/app/dist/web \
    TEMPLATES_DIR=/app/templates \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning

ARG DEPS_CACHE_BUST=0
WORKDIR /app
RUN echo "dependencies: ${DEPS_CACHE_BUST}" \
 && printf '{"name":"chronomancer-runtime","private":true,"type":"module"}\n' > package.json \
 && npm install --omit=dev --no-audit --no-fund nodemailer@^7.0.0 \
 && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/templates ./templates

# Starts as root only to hand /data over to PUID:PGID (default 99:100, Unraid's nobody:users), then drops privileges.
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server.mjs"]
