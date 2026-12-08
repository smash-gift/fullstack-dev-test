# syntax=docker/dockerfile:1
# Build context: repository root.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json contracts/
COPY web/package.json web/
RUN npm ci -w @gift/contracts -w web --include-workspace-root

FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY contracts/ contracts/
COPY web/ web/
RUN npm run build -w @gift/contracts && npm run build -w web

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  HOSTNAME=0.0.0.0 \
  PORT=3000
WORKDIR /app
# Standalone output keeps the monorepo layout: the server lives in web/server.js.
COPY --from=build --chown=node:node /app/web/.next/standalone ./
COPY --from=build --chown=node:node /app/web/.next/static ./web/.next/static
COPY --from=build --chown=node:node /app/web/public ./web/public
USER node
EXPOSE 3000
CMD ["node", "web/server.js"]
