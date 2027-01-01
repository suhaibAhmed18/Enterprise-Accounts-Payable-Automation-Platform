# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS packages
ENV CI=1 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app
# First only what says which packages are needed, so that a change in the code does not fetch them again.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/business-central/package.json packages/business-central/
COPY packages/reading/package.json packages/reading/
COPY packages/shared/package.json packages/shared/

FROM packages AS build
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm -r build

# Only what the API needs to run, in exactly the versions that were tested.
FROM packages AS needed
# PDF.js brings four fonts under the GPL. Nothing opens them, so they stay out.
RUN pnpm install --frozen-lockfile --prod --filter "@apex/api..." \
  && find node_modules -path '*pdfjs-dist/standard_fonts/*Liberation*' -delete

# ------------------------------------------------ the API, the worker, and the backup
FROM node:24-bookworm-slim AS api
# pg_dump and pg_restore have to be as new as the database.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates postgresql-common tini \
  && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
  && apt-get install -y --no-install-recommends postgresql-client-18 \
  && apt-get purge -y postgresql-common && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4630 FILES_DIR=/data/files
COPY --from=needed /app /app
COPY --from=build /app/packages/shared/dist /app/packages/shared/dist
COPY --from=build /app/packages/business-central/dist /app/packages/business-central/dist
COPY --from=build /app/packages/reading/dist /app/packages/reading/dist
COPY --from=build /app/apps/api/dist /app/apps/api/dist
COPY apps/api/migrations /app/apps/api/migrations
WORKDIR /app/apps/api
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
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public/icons ./apps/web/public/icons
# The licences of what is packed into the website, which ask to come along.
COPY --from=build /app/docs/third-party-licenses.txt ./
USER node
EXPOSE 4620
ENTRYPOINT ["tini", "--"]
CMD ["node", "apps/web/server.js"]
