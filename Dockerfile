# syntax=docker/dockerfile:1.7
# Build: docker build -t ghcr.io/ismou-workspace/core .
ARG NODE_VERSION=26.14.0

FROM node:${NODE_VERSION}-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN npm install --global pnpm@11.16.0
WORKDIR /repo

FROM base AS build
# Toolchain for native modules (better-sqlite3, when no prebuilt binary matches).
RUN apk add --no-cache python3 make g++
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter "@ismou-workspace/core-api..." --filter "@ismou-workspace/core-web..."
RUN pnpm --filter @ismou-workspace/core-web build && pnpm --filter @ismou-workspace/core-api build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @ismou-workspace/core-api deploy --prod --legacy /prod
# The version of the core this image holds, read by the launcher and the core.
RUN node -p "JSON.stringify({ version: require('./package.json').version })" > /prod/version.json

FROM node:${NODE_VERSION}-alpine AS runtime
# PUBLIC_URL is required at runtime: the public origin of Ismou. At an IP address, the apps take
# the ports of APP_PORTS (8100-8149): publish them under the same numbers. The apps installed from the
# marketplace live in /data/apps, and run on the native modules this image holds (node_modules).
# The launcher runs the latest version of the core: this image's (/app), or one its updates
# downloaded into /data/core (each laid out like /app, on this image's native modules).
ENV NODE_ENV=production \
    PORT=8080 \
    DATABASE_PATH=/data/core.db \
    APPS_FOLDER=/data/apps \
    CORE_HOME=/data/core \
    WEB_ROOT=/app/web \
    MIGRATIONS_FOLDER=/app/drizzle
WORKDIR /app
COPY --from=build /prod/node_modules ./node_modules
COPY --from=build /repo/api/dist ./dist
COPY --from=build /repo/api/drizzle ./drizzle
COPY --from=build /repo/web/dist ./web
COPY --from=build /prod/version.json ./version.json
# Backups may go to a volume of their own (`BACKUP_FOLDER`).
RUN mkdir /data /backups && chown node:node /data /backups
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/oidc/.well-known/openid-configuration').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "dist/launcher.mjs"]
