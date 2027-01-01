# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
ENV CI=1 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /src
# First only what says which packages are needed, so that a change in the code does not fetch them again.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/business-central/package.json packages/business-central/
COPY packages/reading/package.json packages/reading/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm -r build && pnpm --filter @apex/api --prod deploy --legacy /out/api

# ------------------------------------------------ the API, the worker, and the backup
FROM node:24-bookworm-slim AS api
# pg_dump and pg_restore have to be as new as the database.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates postgresql-common tini \
  && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
  && apt-get install -y --no-install-recommends postgresql-client-18 \
  && apt-get purge -y postgresql-common && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4630 FILES_DIR=/data/files
WORKDIR /app
COPY --from=build --chown=root:root /out/api ./
RUN mkdir -p /data/files /backups && chown -R node:node /data /backups
USER node
EXPOSE 4630
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/main.js"]

# ------------------------------------------------ the website
FROM node:24-bookworm-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=4620
WORKDIR /app
COPY --from=build --chown=root:root /src/apps/web/.next/standalone ./
COPY --from=build --chown=root:root /src/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 4620
ENTRYPOINT ["tini", "--"]
CMD ["node", "apps/web/server.js"]
